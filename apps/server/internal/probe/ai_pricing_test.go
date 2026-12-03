package probe

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

func priceFixture(t *testing.T) (*App, int64, string) {
	t.Helper()
	a, id := analysisFixture(t)
	a.AIConfigDir = t.TempDir()
	a.AIConfig.ValidUntil = "2020-01-01"
	a.AIConfig.Holidays = []string{"2026-10-01"}
	a.AIConfig.HolidayYear = 2026
	if err := saveAIConfig(filepath.Join(a.AIConfigDir, "ai-config.json"), a.AIConfig); err != nil {
		t.Fatal(err)
	}
	loaded, err := LoadAIConfig(a.AIConfigDir)
	if err != nil || !reflect.DeepEqual(loaded, a.AIConfig) {
		t.Fatal("expired configuration not retained", err)
	}
	a.AIConfig = loaded
	until := time.Now().AddDate(0, 1, 0).Format(time.DateOnly)
	body := fmt.Sprintf(`{"version":%q,"input_nano_per_token":3500,"cached_nano_per_token":0,"output_nano_per_token":9000,"off_peak_half":false,"prices_valid_until":%q}`, loaded.Pricing.Version, until)
	return a, id, body
}

func TestPriceExpiryReviewAndReload(t *testing.T) {
	a, id, body := priceFixture(t)
	old := a.aiConfig()
	w := perform(a, authed(t, a, "GET", "ai", ""))
	var data struct {
		Configured bool   `json:"configured"`
		Model      string `json:"model"`
		Version    string `json:"price_version"`
		Until      string `json:"prices_valid_until"`
		Pricing    struct {
			State string `json:"state"`
		} `json:"pricing"`
	}
	if json.Unmarshal(w.Body.Bytes(), &data) != nil || data.Configured || data.Model != old.Model || data.Version != old.Pricing.Version || data.Until != old.ValidUntil || data.Pricing.State != "expired" || strings.Contains(w.Body.String(), old.Key) {
		t.Fatal("unsafe or incomplete expired overview")
	}
	for path, payload := range map[string]string{fmt.Sprintf("news/%d/analysis", id): `{"retry":false}`, "news/trendradar-settings/check": `{"words":"test"}`} {
		w = perform(a, authed(t, a, "POST", path, payload))
		if w.Code != 409 || !strings.Contains(w.Body.String(), "复核已到期") {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	w = perform(a, authed(t, a, "PUT", "ai/pricing", body))
	if w.Code != 200 || strings.Contains(w.Body.String(), old.Key) || strings.Contains(w.Body.String(), "api_key") {
		t.Fatal("invalid review reply", w.Code)
	}
	got, err := LoadAIConfig(a.AIConfigDir)
	if err != nil || !got.valid(time.Now()) || got.Pricing.Version == old.Pricing.Version || got.Pricing.Input != 3500 || got.OffPeakHalf || got.Key != old.Key || got.HolidayYear != old.HolidayYear || !reflect.DeepEqual(got.Holidays, old.Holidays) || !reflect.DeepEqual(got, a.aiConfig()) {
		t.Fatal("new config was not loaded and persisted", err)
	}
	if w = perform(a, authed(t, a, "PUT", "ai/pricing", body)); w.Code != 409 {
		t.Fatal("stale review applied", w.Code)
	}
	key := queueFixture(t, a, id)
	a.AIClient = analysisClient(goodAnalysis, "stop", map[string]int64{"prompt_tokens": 100, "prompt_cache_hit_tokens": 20, "completion_tokens": 200}, 200)
	if err = a.ProcessAnalysis(context.Background()); err != nil {
		t.Fatal(err)
	}
	job, err := a.Store.Analysis(context.Background(), key)
	if err != nil || job.Status != "succeeded" || len(job.Calls) != 1 || job.Calls[0].PriceVersion != got.Pricing.Version || job.Calls[0].Estimated == nil || *job.Calls[0].Estimated != 80*3500+200*9000 {
		t.Fatal("next call did not use reviewed rates", err)
	}
}

func TestPriceReviewRejectsBadChanges(t *testing.T) {
	a, _, body := priceFixture(t)
	original := a.aiConfig()
	if w := perform(a, httptest.NewRequest("PUT", prefix+"ai/pricing", strings.NewReader(body))); w.Code != 401 {
		t.Fatal(w.Code)
	}
	for _, invalid := range []string{
		strings.Replace(body, "3500", "0", 1), strings.Replace(body, "9000", "100001", 1), strings.Replace(body, `"cached_nano_per_token":0`, `"cached_nano_per_token":3501`, 1),
		strings.Replace(body, `"cached_nano_per_token":0,`, "", 1), strings.Replace(body, `"off_peak_half":false,`, "", 1),
		strings.Replace(body, "{", `{"api_key":"unused",`, 1), strings.Replace(body, "{", `{"model":"unused",`, 1),
		strings.Replace(body, time.Now().AddDate(0, 1, 0).Format(time.DateOnly), "2020-02-30", 1),
		strings.Replace(body, time.Now().AddDate(0, 1, 0).Format(time.DateOnly), "2020-02-01", 1),
	} {
		if w := perform(a, authed(t, a, "PUT", "ai/pricing", invalid)); w.Code != 400 {
			t.Fatal(w.Code, invalid)
		}
	}
	path := filepath.Join(a.AIConfigDir, "ai-config.json")
	if err := os.WriteFile(path+".tmp", []byte("busy"), 0600); err != nil {
		t.Fatal(err)
	}
	if w := perform(a, authed(t, a, "PUT", "ai/pricing", body)); w.Code != 500 {
		t.Fatal(w.Code)
	}
	got, err := LoadAIConfig(a.AIConfigDir)
	if err != nil || !reflect.DeepEqual(original, a.aiConfig()) || !reflect.DeepEqual(original, got) {
		t.Fatal("failed write changed config")
	}
	if err = os.Remove(path + ".tmp"); err != nil {
		t.Fatal(err)
	}
	got.Key = "changed-in-terminal"
	if err = saveAIConfig(path, got); err != nil {
		t.Fatal(err)
	}
	if w := perform(a, authed(t, a, "PUT", "ai/pricing", body)); w.Code != 409 {
		t.Fatal(w.Code)
	}
}

func TestPriceReminderWindowAndDevices(t *testing.T) {
	a, _ := analysisFixture(t)
	a.AIConfig.ValidUntil = "2027-01-04"
	end := a.AIConfig.deadline()
	start := end.AddDate(0, 0, -7)
	if start.UTC().Format(time.RFC3339) != "2026-12-27T16:00:00Z" || a.AIConfig.priceState(start.Add(-time.Second)) != "current" || a.AIConfig.priceState(start) != "due" || a.AIConfig.priceState(end) != "expired" {
		t.Fatal("Beijing review window")
	}
	if _, err := a.Store.DB.Exec(`INSERT INTO subscriptions(id,label,endpoint,payload,created,active) VALUES(1,'phone','a','{}',1,1),(2,'pc','b','{}',1,1),(3,'off','c','{}',1,0)`); err != nil {
		t.Fatal(err)
	}
	for _, id := range []int{1, 3} {
		w := perform(a, authed(t, a, "PUT", fmt.Sprintf("ai/price-reminders/%d", id), `{"selected":true}`))
		if id == 1 && w.Code != 200 || id == 3 && w.Code != 409 {
			t.Fatal(w.Code)
		}
	}
	for _, now := range []time.Time{start.Add(-time.Second), start, start.Add(time.Hour)} {
		if err := a.planPriceReminders(now); err != nil {
			t.Fatal(err)
		}
		var count int
		if err := a.Store.DB.QueryRow("SELECT COUNT(*) FROM deliveries").Scan(&count); err != nil || now.Before(start) && count != 0 || !now.Before(start) && count != 1 {
			t.Fatal("wrong reminder count", count, err)
		}
	}
	d, err := a.claimDelivery(start.Unix())
	if err != nil || d == nil || d.SubscriptionID != 1 || notificationURL(d) != "/finevent/ai" || !strings.Contains(d.Body, "2027-01-04") {
		t.Fatal("wrong reminder", err)
	}
	if _, err = a.Store.DB.Exec("UPDATE deliveries SET status='queued'"); err != nil {
		t.Fatal(err)
	}
	a.AIConfig.ValidUntil = "2027-02-04"
	if d, err = a.claimDelivery(start.Unix()); err != nil || d != nil {
		t.Fatal("sent after extension", err)
	}
	if w := perform(a, authed(t, a, "PUT", "ai/price-reminders/1", `{"selected":false}`)); w.Code != 200 {
		t.Fatal(w.Code)
	}
	if err = a.planPriceReminders(a.AIConfig.deadline().Add(-time.Hour)); err != nil {
		t.Fatal(err)
	}
	var count int
	if err = a.Store.DB.QueryRow("SELECT COUNT(*) FROM deliveries WHERE status='queued'").Scan(&count); err != nil || count != 0 {
		t.Fatal("unsubscribed device queued", err)
	}
}
