package probe

import (
	"database/sql"
	"net/http"
	"time"

	"finevent/internal/calendar"
)

// Keep revisions and sent reminder evidence. A reporting link must be explicitly
// released with its own version check before the event can leave the calendar.
func (a *App) deleteCalendarEvent(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Version int `json:"version"`
	}
	if decodeLimit(w, r, &input, 1024) != nil || input.Version < 1 {
		fail(w, 400, "请提供当前事件版本")
		return
	}
	tx, err := a.Store.DB.BeginTx(r.Context(), nil)
	if err != nil {
		a.internal(w, err)
		return
	}
	defer tx.Rollback()
	id := r.PathValue("id")
	var source, kind string
	var version int
	var linked bool
	err = tx.QueryRow(`SELECT source,json_extract(payload,'$.kind'),json_extract(payload,'$.version'),
		EXISTS(SELECT 1 FROM news_calendar_links WHERE event_id=e.id)
		FROM active_calendar_events e WHERE id=?`, id).Scan(&source, &kind, &version, &linked)
	switch {
	case err == sql.ErrNoRows:
		fail(w, 404, "事件不存在或已删除")
		return
	case err != nil:
		a.internal(w, err)
		return
	case source != "manual" || kind != "other":
		fail(w, 403, "只能删除手工补录的事件")
		return
	case version != input.Version:
		fail(w, 409, calendar.ErrConflict.Error())
		return
	case linked:
		fail(w, 409, "请先在相关报道中解除与该事件的关联")
		return
	}
	_, err = tx.Exec(`INSERT INTO calendar_deletions(event_id,deleted_at) VALUES(?,?)`, id, time.Now().Unix())
	if err == nil {
		_, err = tx.Exec(`DELETE FROM calendar_reminder_watches WHERE event_id=?`, id)
	}
	if err == nil {
		_, err = tx.Exec(`UPDATE deliveries SET status='cancelled',error='事件已删除',receipt_token=''
			WHERE status='queued' AND id IN (SELECT delivery_id FROM calendar_reminder_jobs WHERE event_id=?)`, id)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		a.internal(w, err)
		return
	}
	writeJSON(w, 200, map[string]bool{"deleted": true})
}
