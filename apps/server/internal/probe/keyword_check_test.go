package probe

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestKeywordCheck(t *testing.T) {
	const path = "news/trendradar-settings/check"
	const input = `{"words":"[WORD_GROUPS]\n+芯片\n出口"}`
	const good = `{"meaning":"标题需同时包含芯片和出口。","issues":[]}`
	for _, tc := range []struct {
		name, content string
		status        int
		usage         bool
	}{
		{"valid", good, 200, true},
		{"invalid", `{"meaning":"缺少建议数组"}`, 502, true},
		{"unknown usage", good, 502, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a, _ := analysisFixture(t)
			var usage any
			if tc.usage {
				usage = map[string]int64{"prompt_tokens": 100, "completion_tokens": 30}
			}
			a.AIClient = &http.Client{Transport: probeTransport(func(r *http.Request) (*http.Response, error) {
				var body struct {
					Messages []struct{ Role, Content string }
				}
				if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Messages) != 2 || body.Messages[1].Role != "user" || body.Messages[1].Content != "[WORD_GROUPS]\n+芯片\n出口" {
					t.Fatal(body, err)
				}
				return analysisClient(tc.content, "stop", usage, 200).Transport.RoundTrip(r)
			})}
			w := perform(a, authed(t, a, "POST", path, input))
			if w.Code != tc.status || (w.Code == 200 && strings.TrimSpace(w.Body.String()) != good) {
				t.Fatal(w.Code, w.Body)
			}
			var known bool
			var jobs int
			var pricing string
			if err := a.Store.DB.QueryRow("SELECT cost_upper_nano IS NOT NULL,(SELECT count(*) FROM ai_jobs),pricing FROM ai_calls WHERE job_id LIKE 'keyword-check:%' AND reserved_nano>0").Scan(&known, &jobs, &pricing); err != nil || known != tc.usage || jobs != 0 || strings.Contains(pricing, "芯片") || strings.Contains(pricing, a.AIConfig.Key) {
				t.Fatal(err, known, jobs)
			}
		})
	}
}

func TestKeywordCheckGates(t *testing.T) {
	a, _ := analysisFixture(t)
	a.AIClient = &http.Client{Transport: probeTransport(func(*http.Request) (*http.Response, error) { t.Fatal("unexpected model call"); return nil, nil })}
	check := func(body string, status int) {
		t.Helper()
		w := perform(a, authed(t, a, "POST", "news/trendradar-settings/check", body))
		if w.Code != status {
			t.Fatal(w.Code, w.Body)
		}
	}
	const input = `{"words":"利率"}`
	check(`{"words":" "}`, 400)
	check(`{"words":"`+strings.Repeat("银", 6000)+`"}`, 400)
	a.aiProbeMu.Lock()
	check(input, 429)
	a.aiProbeMu.Unlock()
	now := time.Now()
	if err := a.Store.SaveAISettings(t.Context(), AISettings{}, now.Unix()); err != nil {
		t.Fatal(err)
	}
	check(input, 409)
	if err := a.Store.SaveAISettings(t.Context(), AISettings{Enabled: true}, now.Unix()); err != nil {
		t.Fatal(err)
	}
	zone, _ := time.LoadLocation("Asia/Shanghai")
	if _, err := a.Store.DB.Exec("INSERT INTO ai_calls(job_id,month,started,status,reserved_nano,pricing) VALUES('previous',?,?,'uncertain',?,'{}')", now.In(zone).Format("2006-01"), now.Unix(), monthlyBudgetNano); err != nil {
		t.Fatal(err)
	}
	check(input, 409)
}
