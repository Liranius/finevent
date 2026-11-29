package main

import (
	"database/sql"
	"fmt"
	"os"
	"time"

	"finevent/internal/calendar"
)

func installCalendarSources(db *sql.DB) error {
	store := calendar.Store{DB: db}
	files := os.DirFS("internal/calendar/testdata")
	if err := store.ImportCalendarPackage(files, time.Now().Unix()); err != nil {
		return err
	}
	body, err := os.ReadFile("internal/calendar/testdata/nyfed-nov2026.html")
	if err != nil {
		return err
	}
	events, err := calendar.Parse("nyfed", "https://www.newyorkfed.org/research/calendars/i-nov26.html", string(body), 2026)
	if err != nil {
		return err
	}
	for _, event := range events {
		if event.SourceID == "2026-11:jolts" {
			if _, err := store.Save(event, -1); err != nil {
				return err
			}
			return installVersionedICS(&store)
		}
	}
	return fmt.Errorf("November fixture has no JOLTS release")
}

func installVersionedICS(store *calendar.Store) error {
	for index, clock := range []string{"083000", "093000"} {
		imported := time.Date(2026, 11, 26+index, 12, 0, 0, 0, time.UTC)
		body := []byte(fmt.Sprintf("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Finevent//Preview//EN\r\nBEGIN:VEVENT\r\nUID:varlet-preview-source-history\r\nSEQUENCE:%d\r\nDTSTAMP:%s\r\nDTSTART;TZID=America/New_York:20261129T%s\r\nSUMMARY:日程来源演示：发布会\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n", index+1, imported.Format("20060102T150405Z"), clock))
		preview, err := store.ImportBLSFile(body, "", imported.Unix())
		if err != nil {
			return err
		}
		if !preview.AlreadyImported {
			if _, err := store.ImportBLSFile(body, preview.Token, imported.Unix()); err != nil {
				return err
			}
		}
	}
	return nil
}
