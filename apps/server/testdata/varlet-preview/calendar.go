package main

import (
	"database/sql"
	"strings"

	"finevent/internal/calendar"
)

func installMonthExamples(db *sql.DB, origin string) error {
	store := calendar.Store{DB: db}
	for _, sample := range []struct{ id, title, kind, start, end, precision, status, fundCode string }{
		{"fund-window", "基金申购窗口（演示）", "fund", "2026-11-25", "2026-11-27", "date", "confirmed", "000000"},
		{"macro-release", "宏观数据简报（演示）", "macro", "2026-11-26T09:30:00+08:00", "2026-11-26T09:30:00+08:00", "minute", "scheduled", ""},
		{"policy-call", "政策说明会（演示）", "monetary", "2026-11-26T15:00:00+08:00", "2026-11-26T15:00:00+08:00", "minute", "cancelled", ""},
	} {
		_, err := store.Save(calendar.Event{
			Source: "manual", SourceID: "varlet-preview-month-" + sample.id, Title: sample.title, Kind: sample.kind,
			Start: sample.start, End: sample.end, Timezone: "Asia/Shanghai", Precision: sample.precision,
			Status: sample.status, FundCode: sample.fundCode, Importance: 1, Evidence: "此事件用于月历预览。",
			URL: strings.TrimRight(origin, "/") + "/finevent/demo-calendar.txt",
		}, -1)
		if err != nil {
			return err
		}
	}
	return nil
}
