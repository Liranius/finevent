// Install the report examples in the existing local phone preview.
package main

import (
	"database/sql"
	"flag"
	"fmt"
	"log"
	"time"

	"finevent/internal/probe"
)

const source = "演示编辑部"
const lendingBody = "本期演示从三条线索梳理同一份材料：银行的信贷安排、房贷合同的重定价时间，以及芯片企业的设备更新计划。\n\n样例企业按验收台数统计设备更新：本期验收 12 台，上期验收 8 台。"

func main() {
	origin := flag.String("origin", "http://127.0.0.1:4194", "origin of the phone preview")
	calendarOnly := flag.Bool("calendar-only", false, "install only the month-view examples")
	updateDemo := flag.Bool("calendar-update-demo", false, "serve the calendar update controls on the preview computer")
	sourceDemo := flag.Bool("calendar-sources-demo", false, "install calendar source and versioned download examples")
	reportPages := flag.Bool("important-pages", false, "add two pages of important reports to the phone preview")
	flag.Parse()
	// Run from apps/server. mode=rw requires an existing preview database.
	db, err := sql.Open("sqlite", "file:../../.validation/varlet-reader/data/finevent.db?mode=rw&_pragma=busy_timeout(5000)&_pragma=foreign_keys(ON)")
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()

	if *reportPages {
		store := probe.Store{DB: db}
		topics := []string{"CPI 价格样本", "GDP 统计口径", "非农就业样本", "降准观察"}
		start := time.Date(2026, 11, 18, 8, 0, 0, 0, time.FixedZone("UTC+8", 8*60*60))
		var items []probe.Item
		for i := 1; i <= 40; i++ {
			seen := start.Add(-time.Duration(i) * time.Hour).Unix()
			items = append(items, probe.Item{
				Source: source, SourceID: fmt.Sprintf("important-page-%02d", i),
				Title:     fmt.Sprintf("续读样本 %02d · %s", i, topics[(i-1)%len(topics)]),
				Content:   "此条为报道分页演示。可记下标题编号和屏幕位置，再从财经日历切回报道核对。",
				FirstSeen: seen, PublishedAt: seen, Baseline: true,
			})
		}
		added, changed, err := store.SaveItems(items, start.Unix())
		if err != nil {
			log.Fatal(err)
		}
		fmt.Printf("important report samples: %d added, %d updated\n", added, changed)
		return
	}
	if *updateDemo {
		log.Fatal(serveCalendarUpdateDemo(db, *origin))
	}
	if *sourceDemo {
		if err := installCalendarSources(db); err != nil {
			log.Fatal(err)
		}
		return
	}
	if err := installMonthExamples(db, *origin); err != nil {
		log.Fatal(err)
	}
	if *calendarOnly {
		return
	}

	const pending = "briefing-notes"
	samples := []struct {
		key     string
		minutes int
		title   string
		body    string
	}{
		{"lending", 0, "降准观察：银行、房贷与设备更新", lendingBody},
		{"wind", 7, "一家风电设备厂的半年财报", "样例将新机组交付和旧机组维修分开列示，方便阅读两项业务的变化。"},
		{"reading-room", 18, "周末资料室延长开放时间", "本周六下午仍可查阅往期手稿，来访者可在前台领取索引。"},
		{pending, 28, "会后问答速记", "记录员已交回文字稿，编辑正在核对发言顺序和引文。"},
		{"prices", 46, "CPI 观察：原油运价如何传导到零售价格", "沿着一张样例账单，从产地运到港口，再看零售门店何时调整价签。"},
		{"supply", 24*60 + 16, "出口管制追踪：芯片供货与航运排期", "样例企业将供应链的变化拆成订货、装船和验收三个环节，并逐项核对交付日期。"},
		{"workshop", 24*60 + 53, "设备更新清单涵盖储能与汽车", "两份样例清单分别记录了电池产线和整车车间的设备更换安排。"},
	}
	snapshot := time.Date(2026, 11, 21, 10, 0, 0, 0, time.FixedZone("UTC+8", 8*60*60))
	items := make([]probe.Item, 0, len(samples))
	for _, sample := range samples {
		seen := snapshot.Add(-time.Duration(sample.minutes) * time.Minute).Unix()
		items = append(items, probe.Item{
			Source: source, SourceID: sample.key, Title: sample.title, Content: sample.body,
			FirstSeen: seen, PublishedAt: seen, Baseline: true,
		})
	}
	store := probe.Store{DB: db}
	added, changed, err := store.SaveItems(items, snapshot.Unix())
	if err != nil {
		log.Fatal(err)
	}

	// Two observations of one demo feed item exercise upstream time, related
	// content and revision history. SaveItems ignores the older one on replay.
	observed := snapshot.Add(-90 * time.Minute).Unix()
	received := snapshot.Add(-75 * time.Minute).Unix()
	digest := probe.Item{
		Source: "trendradar:演示资料室", SourceID: "lending-digest",
		Title: "资料摘录：银行与房贷", Content: "样例初稿摘录了银行的信贷安排，房贷重定价的说明待补。",
		FirstSeen: observed, SourceObservedAt: observed,
	}
	firstAdded, _, err := store.SaveItems([]probe.Item{digest}, received)
	if err != nil {
		log.Fatal(err)
	}
	digest.Title = "资料摘录：银行、房贷与设备更新"
	digest.Content = lendingBody
	digest.SourceObservedAt = snapshot.Unix()
	_, revised, err := store.SaveItems([]probe.Item{digest}, snapshot.Add(5*time.Minute).Unix())
	if err != nil {
		log.Fatal(err)
	}
	if err := installReadingExample(&store, *origin, snapshot); err != nil {
		log.Fatal(err)
	}

	// Capture this example before its classification exists. Restarting the API
	// backfills missing classifications; rerun the fixture to replay that state.
	_, err = db.Exec(`DELETE FROM news_features WHERE news_id =
		(SELECT id FROM news WHERE source = ? AND source_id = ?)`, source, pending)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("%d preview examples, %d added, %d updated\n", len(items)+1, added+firstAdded, changed+revised)
}
