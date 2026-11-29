package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"strings"
	"time"

	"finevent/internal/calendar"
	"finevent/internal/probe"
)

// The preview serves a labelled, frozen example through the same APIs as real
// reports. Seeding does not enable AI, create a model call or touch its ledger.
func installReadingExample(store *probe.Store, origin string, at time.Time) error {
	ctx := context.Background()
	sources := make([]probe.AIEvidence, 0, 2)
	for _, key := range []struct{ ref, source, key string }{
		{"e1", source, "lending"},
		{"e2", "trendradar:演示资料室", "lending-digest"},
	} {
		e := probe.AIEvidence{ID: key.ref}
		if err := store.DB.QueryRow(`SELECT id,version,source,title,content,url,published_at FROM news WHERE source=? AND source_id=?`, key.source, key.key).
			Scan(&e.NewsID, &e.Version, &e.Source, &e.Title, &e.Text, &e.URL, &e.Published); err != nil {
			return err
		}
		sources = append(sources, e)
	}
	result := probe.AIResult{
		Facts: []probe.AIFact{
			{Text: "材料提到银行的信贷安排和房贷合同重定价。", Evidence: "e1", Quote: "银行的信贷安排、房贷合同的重定价时间"},
			{Text: "演示资料室的摘录也提到了设备更新计划。", Evidence: "e2", Quote: "芯片企业的设备更新计划"},
		},
		Categories: []string{"monetary"},
		Impacts: []probe.AIImpact{{
			Target: "存量房贷借款人", Market: "信贷市场", Industry: "金融", Direction: "uncertain",
			Path: "重定价日期影响借款人何时看到利率变化。", Horizon: "下次重定价时",
			Conditions: []string{"合同包含重定价条款"}, Counterfactors: []string{"材料未披露具体条款"},
			Evidence: []string{"e1"},
		}},
		Metrics: []probe.AIMetric{{
			Name:     "设备更新数量（按验收台数）",
			Actual:   &probe.AIValue{Value: "12 台", Evidence: "e1", Quote: "本期验收 12 台"},
			Previous: &probe.AIValue{Value: "8 台", Evidence: "e2", Quote: "上期验收 8 台"},
		}},
		Uncertainty: "这份材料没有给出调整幅度或具体日期。",
	}
	input, err := json.Marshal(sources)
	if err != nil {
		return err
	}
	output, err := json.Marshal(result)
	if err != nil {
		return err
	}
	tx, err := store.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	const job = "varlet-preview-lending-v2"
	if _, err = tx.Exec(`INSERT INTO ai_jobs(id,model,prompt_version,evidence,status,created,completed,expires,result)
		VALUES(?,?,?,?,'succeeded',?,?,?,?) ON CONFLICT(id) DO NOTHING`,
		job, "演示样例（未调用模型）", "preview-v1", string(input), at.Unix(), at.Unix(), at.AddDate(1, 0, 0).Unix(), string(output)); err != nil {
		return err
	}
	if _, err = tx.Exec(`INSERT INTO ai_links(news_id,version,job_id) VALUES(?,?,?) ON CONFLICT(news_id,version) DO NOTHING`, sources[0].NewsID, sources[0].Version, job); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}

	cal := calendar.Store{DB: store.DB}
	for i, entry := range []struct{ key, day, title, evidence string }{
		{"lending-review", "2026-11-23", "演示事件：信贷资料核对", "资料室核对银行信贷安排、房贷重定价和设备更新的资料。"},
		{"equipment-review", "2026-11-24", "演示事件：设备清单复核", "编辑部复核设备清单。"},
	} {
		event := calendar.Event{
			Source: "manual", SourceID: "varlet-preview-" + entry.key, Title: entry.title, Kind: "other",
			Start: entry.day, End: entry.day, Timezone: "Asia/Shanghai", Precision: "date", Status: "scheduled", Importance: 1,
			URL: strings.TrimRight(origin, "/") + "/finevent/demo-calendar.txt", Evidence: entry.evidence, Conditions: "本事件仅用于演示。",
		}
		event, err = cal.Save(event, -1)
		if err != nil {
			return err
		}
		if i == 0 {
			var revision int64
			err = store.DB.QueryRow(`SELECT id FROM news_calendar_links WHERE news_id=? AND event_id=?`, sources[0].NewsID, event.ID).Scan(&revision)
			if err == sql.ErrNoRows {
				err = store.SaveCalendarLink(ctx, sources[0].NewsID, event.ID, probe.CalendarLinkInput{NewsVersion: sources[0].Version, EventVersion: event.Version, Note: "演示核对：报道中的信贷安排与资料室核对清单对应。"}, false)
			}
			if err != nil {
				return err
			}
		}
	}
	return nil
}
