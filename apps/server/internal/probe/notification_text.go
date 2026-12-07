package probe

import (
	"fmt"
	"strings"
	"time"

	"finevent/internal/calendar"
)

// Keep the same source labels as sourceName in apps/web/src/news.ts.
var notificationSources = map[string]string{
	"wallstreetcn": "华尔街见闻快讯", "wallstreetcn-quick": "华尔街见闻快讯",
	"cls-depth": "财联社深度", "cls-hot": "财联社热门", "cls-telegraph": "财联社电报",
	"cankaoxiaoxi": "参考消息", "ifeng": "凤凰网", "juejin": "掘金", "v2ex": "V2EX", "zaobao": "联合早报",
}

// History uses a full date. Only a live notification can omit today's date.
func (n newsPushItem) sourceLine(now int64) string {
	source, trend := strings.CutPrefix(n.source, "trendradar:")
	if name := notificationSources[source]; name != "" {
		source = name
	}
	if trend {
		source += " · TrendRadar"
	}
	stamp := "发布时间未知"
	if n.published > 0 {
		loc, _ := time.LoadLocation("Asia/Shanghai")
		published, sent := time.Unix(n.published, 0).In(loc), time.Unix(now, 0).In(loc)
		layout := "2006-01-02 15:04"
		if now != 0 && published.Year() == sent.Year() {
			layout = "1月2日 15:04"
			if published.YearDay() == sent.YearDay() {
				layout = "15:04"
			}
		}
		stamp = published.Format(layout)
	}
	return source + " · " + stamp
}

func notificationClip(s string, limit int) string {
	r := []rune(s)
	if len(r) <= limit {
		return s
	}
	end := limit - 1
	// Avoid showing part of a decimal or other long figure as a different value.
	const number = "0123456789.,+-％%"
	if strings.ContainsRune(number, r[end]) {
		for end > 0 && strings.ContainsRune(number, r[end-1]) {
			end--
		}
	}
	return strings.TrimSpace(string(r[:end])) + "…"
}

func (n newsPushItem) notification(revision bool, now int64) (string, string) {
	title, excerpt := newsDisplayText(n.title, n.content)
	title = strings.Join(strings.Fields(title), " ")
	// Strip a repeated headline only at a boundary, never inside a number or word.
	const boundary = " 。！？!?：:"
	if rest, ok := strings.CutPrefix(excerpt, title); ok {
		trimmed := strings.TrimLeft(rest, boundary)
		if rest == "" || trimmed != rest || strings.TrimRight(title, boundary) != title {
			excerpt = trimmed
		}
	}
	if revision {
		title = "【修订】" + title
	}
	body := n.sourceLine(now)
	if excerpt != "" {
		body = notificationClip(excerpt, 80) + "\n" + body
	}
	return notificationClip(title, 120), body
}

func notificationDate(target, sent time.Time) string {
	if target.Year() != sent.Year() {
		return target.Format(time.DateOnly)
	}
	return target.Format("1月2日")
}

func (s reminderSlot) notification(e calendar.Event, now int64) (string, string) {
	target := s.Target
	sent := time.Unix(now, 0).In(target.Location())
	day := notificationDate(target, sent)
	dated := day + " 周" + []string{"日", "一", "二", "三", "四", "五", "六"}[target.Weekday()]
	relative := day
	today := target.Format(time.DateOnly) == sent.Format(time.DateOnly)
	tomorrow := target.Format(time.DateOnly) == sent.AddDate(0, 0, 1).Format(time.DateOnly)
	if today {
		relative = "今天"
	} else if tomorrow {
		relative = "明天"
	}
	if e.Precision == "minute" {
		clock := target.Format("15:04")
		minutes := (target.Unix() - now + 59) / 60
		if today || minutes <= 60 {
			return countdown(minutes) + "｜" + e.Title, relative + " " + clock + " · 北京时间"
		}
		return relative + " " + clock + "｜" + e.Title, dated + " · 北京时间"
	}
	if e.Kind != "fund" {
		return relative + "｜" + e.Title, dated + " · 具体时间未知"
	}
	if e.Start != e.End && target.Format(time.DateOnly) == e.End {
		if tomorrow {
			return "明天是开放最后一天｜" + e.Title, "开放期截至" + day + "，具体受理时间见公告。"
		}
		return "开放最后一天｜" + e.Title, "今日" + day + "，具体受理截止时间见公告。"
	}
	if e.Start == e.End {
		return relative + "仅开放一天｜" + e.Title, day + "，具体受理时间见公告。"
	}
	end, _ := time.ParseInLocation(time.DateOnly, e.End, target.Location())
	until := notificationDate(end, sent)
	if tomorrow {
		days := int(end.Sub(target).Hours()/24) + 1
		return "明天开放｜" + e.Title, fmt.Sprintf("开放期 %s至%s，共%d天。", day, until, days)
	}
	return "今日开放｜" + e.Title, "开放至" + until + "，具体受理时间见公告。"
}

func countdown(minutes int64) string {
	if minutes < 60 {
		return fmt.Sprintf("%d分钟后", minutes)
	}
	if minutes%60 == 0 {
		return fmt.Sprintf("%d小时后", minutes/60)
	}
	return fmt.Sprintf("%d小时%d分钟后", minutes/60, minutes%60)
}
