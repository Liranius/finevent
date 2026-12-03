package probe

import (
	"net/http"
	"path/filepath"
	"reflect"
	"time"
)

// Each reservation and its final charge use the same immutable snapshot.
func (a *App) aiConfig() AIConfig {
	a.aiConfigMu.RLock()
	defer a.aiConfigMu.RUnlock()
	return a.AIConfig
}

type priceReview struct {
	Version string `json:"version"`
	Input   int64  `json:"input_nano_per_token"`
	Cached  *int64 `json:"cached_nano_per_token"`
	Output  int64  `json:"output_nano_per_token"`
	Half    *bool  `json:"off_peak_half"`
	Until   string `json:"prices_valid_until"`
}

func (c AIConfig) priceState(now time.Time) string {
	if !c.wellFormed() {
		return "unavailable"
	}
	until := c.deadline()
	if !now.Before(until) {
		return "expired"
	}
	if !now.Before(until.AddDate(0, 0, -7)) {
		return "due"
	}
	return "current"
}

func (c AIConfig) unavailableMessage() string {
	if c.priceState(time.Now()) == "expired" {
		return "价格复核已到期，请在「AI 设置与预算」中复核价格。"
	}
	return "服务端 AI 配置未就绪，请在服务器终端核对密钥和价格。"
}

// Only public price fields travel to the browser. The server owns the model, key and version.
func (c AIConfig) priceView(now time.Time) map[string]any {
	state := c.priceState(now)
	if state == "unavailable" {
		return nil
	}
	start := c.deadline()
	if now.After(start) {
		start = now.In(start.Location())
	}
	return map[string]any{"state": state, "peak": c.Pricing, "off_peak_half": c.OffPeakHalf, "prices_valid_until": c.ValidUntil, "suggested_until": start.AddDate(0, 0, 30).Format(time.DateOnly)}
}

func (a *App) priceStatus(w http.ResponseWriter, r *http.Request) {
	devices, err := queryMaps(a.Store.DB, `SELECT s.id,s.label,EXISTS(SELECT 1 FROM ai_price_reminders p WHERE p.subscription_id=s.id) AS selected FROM subscriptions s WHERE s.active=1 ORDER BY s.id`)
	if err != nil {
		a.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"pricing": a.aiConfig().priceView(time.Now()), "devices": devices})
}

func (a *App) reviewPrices(w http.ResponseWriter, r *http.Request) {
	var in priceReview
	if decode(w, r, &in) != nil || in.Cached == nil || in.Half == nil || in.Version == "" {
		fail(w, 400, "请填写完整的高峰单价、闲时规则和复核截止日期。")
		return
	}
	a.aiConfigMu.Lock()
	defer a.aiConfigMu.Unlock()
	c := a.AIConfig
	if a.AIConfigDir == "" || !c.wellFormed() {
		fail(w, 409, "请先在服务器终端配置有效的模型和密钥。")
		return
	}
	disk, err := LoadAIConfig(a.AIConfigDir)
	if err != nil || !reflect.DeepEqual(c, disk) || in.Version != c.Pricing.Version {
		fail(w, 409, "服务端配置已变化，请刷新后重新核对。")
		return
	}
	now := time.Now()
	next := c
	next.Pricing = ProbePricing{
		Version: "deepseek-" + now.In(c.deadline().Location()).Format(time.DateOnly) + "-" + token()[:8],
		Input:   in.Input, Cached: *in.Cached, Output: in.Output,
	}
	next.OffPeakHalf = *in.Half
	next.ValidUntil = in.Until
	if !next.valid(now) {
		fail(w, 400, "请检查价格范围、缓存命中价和截止日期。截止日须晚于北京时间今天。")
		return
	}
	if err = saveAIConfig(filepath.Join(a.AIConfigDir, "ai-config.json"), next); err != nil {
		fail(w, 500, "价格未保存，原配置未更改。请检查服务器配置文件权限后重试。")
		return
	}
	a.AIConfig = next
	a.wakeAnalysis()
	writeJSON(w, 200, next.priceView(now))
}
