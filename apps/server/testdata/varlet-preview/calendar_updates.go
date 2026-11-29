package main

import (
	"database/sql"
	"errors"
	"html/template"
	"net/http"
	"strings"

	"finevent/internal/calendar"
)

const controlAddress = "127.0.0.1:4196"

var controlPage = template.Must(template.New("calendar").Parse(`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>事件更新验收</title><style>body{font:1rem/1.6 system-ui;max-width:36rem;margin:3rem auto;padding:0 1rem;color-scheme:light dark}button{font:inherit;padding:.4rem .8rem;margin:.25rem}</style>
<h1>{{.Title}}</h1><p>{{.Start}} · {{index .Labels .Status}} · 第 {{.Version}} 版</p>
<form method="post"><button name="stage" value="initial">恢复 28 日 09:30</button>
<button name="stage" value="move">改到 29 日 14:00</button>
<button name="stage" value="cancel">取消事件</button></form></html>`))

// This controller only edits one stable event in the existing phone preview database.
func serveCalendarUpdateDemo(db *sql.DB, origin string) error {
	store := calendar.Store{DB: db}
	initial := calendar.Event{
		Source: "manual", SourceID: "varlet-preview-calendar-updates", Kind: "other",
		Title: "事件更新演示：资料发布会", Timezone: "Asia/Shanghai", Precision: "minute",
		Start: "2026-11-28T09:30:00+08:00", End: "2026-11-28T09:30:00+08:00",
		Status: "confirmed", Importance: 1, Evidence: "编辑部演示事件，以本页显示的最新日期与状态为准。",
		URL: strings.TrimRight(origin, "/") + "/finevent/demo-calendar.txt",
	}
	id := calendar.Key(initial.Source + ":" + initial.SourceID)
	if _, err := store.Get(id); errors.Is(err, sql.ErrNoRows) {
		if _, err = store.Save(initial, 0); err != nil {
			return err
		}
	} else if err != nil {
		return err
	}
	labels := map[string]string{"confirmed": "已确认", "rescheduled": "已改期", "cancelled": "已取消"}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		event, err := store.Get(id)
		if err != nil {
			http.Error(w, "读取演示事件失败", 500)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_ = controlPage.Execute(w, struct {
			calendar.Event
			Labels map[string]string
		}{event, labels})
	})
	mux.HandleFunc("POST /{$}", func(w http.ResponseWriter, r *http.Request) {
		if r.Host != controlAddress || r.Header.Get("Origin") != "http://"+controlAddress {
			http.Error(w, "请从本机验收页操作", 403)
			return
		}
		event, err := store.Get(id)
		if err != nil {
			http.Error(w, "读取演示事件失败", 500)
			return
		}
		stage := r.PostFormValue("stage")
		switch stage {
		case "initial":
			event.Start, event.End, event.Status = initial.Start, initial.End, initial.Status
		case "move":
			event.Start = "2026-11-29T14:00:00+08:00"
			event.End, event.Status = event.Start, "rescheduled"
		case "cancel":
			event.Status = "cancelled"
		default:
			http.Error(w, "未知演示操作", 400)
			return
		}
		next, err := store.Save(event, event.Version)
		if err == nil && stage == "initial" && next.Status != initial.Status {
			// Moving back records a reschedule first, then confirm the restored schedule.
			next.Status = initial.Status
			_, err = store.Save(next, next.Version)
		}
		if err != nil {
			http.Error(w, "更新演示事件失败，请返回重试", 409)
			return
		}
		http.Redirect(w, r, "/", http.StatusSeeOther)
	})
	return http.ListenAndServe(controlAddress, mux)
}
