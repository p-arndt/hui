package services

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
)

// Activity log: the last maxActivity records in memory, all of them in a JSONL file that
// starts over beyond activityRotate bytes, keeping only the previous file (AUD-04, AUD-05).
const (
	activityFile   = "agent-activity.jsonl"
	maxActivity    = 500
	activityRotate = 10 << 20
)

func (a *AgentService) activityPath() string {
	return filepath.Join(a.dir, activityFile)
}

// record keeps one finished tool call, emits it and appends it to the log file.
func (a *AgentService) record(e AgentActivity) {
	a.mu.Lock()
	a.activity = append(a.activity, e)
	if over := len(a.activity) - maxActivity; over > 0 {
		a.activity = append([]AgentActivity(nil), a.activity[over:]...)
	}
	a.mu.Unlock()
	a.send(EventAgentActivity, e)
	if err := a.appendActivity(e); err != nil {
		log.Printf("agent: activity log: %v", err)
	}
}

// appendActivity writes e as one line, rotating the file first if it would grow past the limit.
func (a *AgentService) appendActivity(e AgentActivity) error {
	e.Summary = "" // output stays out of the file (AUD-03)
	line, err := json.Marshal(e)
	if err != nil {
		return err
	}
	line = append(line, '\n')

	a.logMu.Lock()
	defer a.logMu.Unlock()
	p := a.activityPath()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	if fi, err := os.Stat(p); err == nil && fi.Size()+int64(len(line)) > activityRotate {
		// The file is closed between writes, so the rename also works on Windows.
		if err := os.Rename(p, p+".1"); err != nil {
			return err
		}
	}
	f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(line)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}
