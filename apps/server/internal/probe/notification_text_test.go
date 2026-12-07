package probe

import (
	"strings"
	"testing"
	"time"

	"finevent/internal/calendar"
)

func TestNewsNotificationText(t *testing.T) {
	now := time.Date(2026, 12, 7, 16, 5, 0, 0, time.UTC).Unix()
	for _, tc := range []struct {
		name, source, title, content string
		published                    int64
		wantTitle, wantBody          string
	}{
		{"flash", "wallstreetcn", "涨幅1.5%。第二句。", "涨幅1.5%。第二句。", now - 60,
			"涨幅1.5%。", "第二句。\n华尔街见闻快讯 · 00:04"},
		{"across midnight", "wallstreetcn", "标题", "标题。\n更多信息。", now - 600,
			"标题", "更多信息。\n华尔街见闻快讯 · 12月7日 23:55"},
		{"headline only", "trendradar:cls-telegraph", "只有标题", "", 0,
			"只有标题", "财联社电报 · TrendRadar · 发布时间未知"},
		{"single sentence", "other", "只有一句。", "只有一句。", now,
			"只有一句。", "other · 00:05"},
		{"number is not a repeated headline", "wallstreetcn", "增长2", "增长2.3%。", now,
			"增长2", "增长2.3%。\n华尔街见闻快讯 · 00:05"},
		{"length", "ifeng", strings.Repeat("题", 121), strings.Repeat("文", 77) + "12.34个百分点", now,
			strings.Repeat("题", 119) + "…", strings.Repeat("文", 77) + "…\n凤凰网 · 00:05"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			n := newsPushItem{title: tc.title, content: tc.content, source: tc.source, published: tc.published}
			title, body := n.notification(false, now)
			if title != tc.wantTitle || body != tc.wantBody {
				t.Fatalf("got %q / %q", title, body)
			}
		})
	}
}

func TestTimedNotificationText(t *testing.T) {
	for _, tc := range []struct {
		start        string
		offset       int
		prefix, body string
	}{
		{"2026-12-08T13:30:00Z", 1440, "明天 21:30", "12月8日 周二 · 北京时间"},
		{"2026-12-08T13:30:00Z", 60, "1小时后", "今天 21:30 · 北京时间"},
		{"2026-12-08T13:30:00Z", 90, "1小时30分钟后", "今天 21:30 · 北京时间"},
		{"2026-12-08T00:05:00+08:00", 15, "15分钟后", "明天 00:05 · 北京时间"},
		{"2027-01-01T09:00:00+08:00", 2880, "2027-01-01 09:00", "2027-01-01 周五 · 北京时间"},
	} {
		e := calendar.Event{Precision: "minute", Title: "数据发布", Start: tc.start}
		p := ReminderSettings{LateMinutes: tc.offset}
		if tc.offset > 1440 {
			p = ReminderSettings{EarlyHours: tc.offset / 60}
		}
		slot := reminderSlots(e, p)[0]
		title, body := slot.notification(e, slot.Due)
		if title != tc.prefix+"｜数据发布" || body != tc.body {
			t.Errorf("%s - %d: %q / %q", tc.start, tc.offset, title, body)
		}
	}
}

func TestDateNotificationText(t *testing.T) {
	for _, tc := range []struct {
		kind, end    string
		index        int
		prefix, body string
	}{
		{"other", "2026-12-08", 0, "明天", "12月8日 周二 · 具体时间未知"},
		{"macro", "2026-12-08", 1, "今天", "12月8日 周二 · 具体时间未知"},
		{"fund", "2026-12-11", 0, "明天开放", "开放期 12月8日至12月11日，共4天。"},
		{"fund", "2026-12-11", 1, "今日开放", "开放至12月11日，具体受理时间见公告。"},
		{"fund", "2026-12-11", 2, "明天是开放最后一天", "开放期截至12月11日，具体受理时间见公告。"},
		{"fund", "2026-12-11", 3, "开放最后一天", "今日12月11日，具体受理截止时间见公告。"},
		{"fund", "2026-12-08", 1, "今天仅开放一天", "12月8日，具体受理时间见公告。"},
	} {
		e := calendar.Event{Title: "测试", Precision: "date", Kind: tc.kind, Start: "2026-12-08", End: tc.end}
		slot := reminderSlots(e, defaultReminders())[tc.index]
		title, body := slot.notification(e, slot.Due)
		if title != tc.prefix+"｜测试" || body != tc.body {
			t.Errorf("%s slot %d: %q / %q", tc.kind, tc.index, title, body)
		}
	}
}
