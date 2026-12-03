package probe

import (
	"database/sql"
	"net/http"
	"strconv"
	"time"
)

func (a *App) setPriceReminder(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var input struct {
		Selected *bool `json:"selected"`
	}
	if err != nil || id <= 0 || decode(w, r, &input) != nil || input.Selected == nil {
		fail(w, 400, "请选择接收价格复核提醒的设备。")
		return
	}
	tx, err := a.Store.DB.BeginTx(r.Context(), nil)
	if err != nil {
		a.internal(w, err)
		return
	}
	defer tx.Rollback()
	if *input.Selected {
		var active bool
		err = tx.QueryRow("SELECT active FROM subscriptions WHERE id=?", id).Scan(&active)
		if err == sql.ErrNoRows || (err == nil && !active) {
			fail(w, 409, "设备已停用，请刷新后重选。")
			return
		}
		if err == nil {
			_, err = tx.Exec("INSERT OR IGNORE INTO ai_price_reminders(subscription_id) VALUES(?)", id)
		}
	} else {
		_, err = tx.Exec("DELETE FROM ai_price_reminders WHERE subscription_id=?", id)
		if err == nil {
			_, err = tx.Exec(`UPDATE deliveries SET status='cancelled',receipt_token='' WHERE scenario='ai-pricing' AND subscription_id=? AND status='queued'`, id)
		}
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		a.internal(w, err)
		return
	}
	writeJSON(w, 200, input)
}

// A deadline identifies one reminder per opted-in device, including across restarts.
func (a *App) planPriceReminders(now time.Time) error {
	c := a.aiConfig()
	if c.priceState(now) != "due" {
		return nil
	}
	until := c.deadline().Unix()
	tx, err := a.Store.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	rows, err := tx.Query(`SELECT s.id FROM subscriptions s JOIN ai_price_reminders p ON p.subscription_id=s.id
 WHERE s.active=1 AND NOT EXISTS(SELECT 1 FROM deliveries d WHERE d.subscription_id=s.id AND d.scenario='ai-pricing' AND d.expires=?)`, until)
	if err != nil {
		return err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err = rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		ids = append(ids, id)
	}
	rows.Close()
	if err = rows.Err(); err != nil {
		return err
	}
	for _, id := range ids {
		t := token()
		if _, err = tx.Exec(`INSERT INTO deliveries(subscription_id,scenario,status,due,expires,receipt_hash,receipt_token) VALUES(?,'ai-pricing','queued',?,?,?,?)`, id, now.Unix(), until, digest(t), t); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (a *App) validPriceReminder(tx *sql.Tx, d *claimedDelivery, now int64) (bool, error) {
	c := a.aiConfig()
	if c.priceState(time.Unix(now, 0)) != "due" || c.deadline().Unix() != d.Expires {
		return false, nil
	}
	var selected bool
	err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM ai_price_reminders WHERE subscription_id=?)", d.SubscriptionID).Scan(&selected)
	d.Body = "请在 " + c.ValidUntil + " 北京时间零点前复核模型价格，到期后将暂停 AI 调用。"
	return selected, err
}
