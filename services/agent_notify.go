package services

import (
	"crypto/subtle"
	"errors"
	"sync"
)

// agentNotifier tells the user about a new request while hui is not in front (APPR-08):
// request is called for every new request, done once it is settled.
//
// SPIKE: requests can also be answered from the OS notification. Two guards keep that from
// becoming a blind "yes":
//   - "Allow" is only offered when the notification shows the whole action: short, printable
//     ASCII only (no control, bidi or invisible characters). Otherwise only "Decline" and "Open".
//   - Every notification carries a one-time nonce. An answer counts only with the nonce of a
//     request that is still open, so a stale toast (after a restart, or for a request that has
//     already been answered) or a forged activation cannot settle anything.
type agentNotifier struct {
	request func(req AgentRequest, t ToastPlan)
	done    func(id string)

	mu     sync.Mutex
	toasts map[string]ToastPlan // request id -> its notification's plan, while the request is open
}

// ToastPlan is how the notification for one request looks and may be answered.
type ToastPlan struct {
	Title    string
	Body     string
	CanAllow bool   // the body shows the whole action, so allowing from the notification is fine
	Nonce    string // must come back with the answer
}

// toastMaxShown is the longest action text a notification shows in full on Windows.
const toastMaxShown = 120

// SetAgentNotifier installs the callbacks for new and settled requests. A function, not a
// method: Wails binds every exported method of a service to the frontend. Call it before Run.
func SetAgentNotifier(a *AgentService, request func(AgentRequest, ToastPlan), done func(id string)) {
	a.notify = &agentNotifier{request: request, done: done, toasts: make(map[string]ToastPlan)}
}

// newRequest plans the notification for req, remembers it and hands it to the callback.
func (n *agentNotifier) newRequest(req AgentRequest) {
	t := planToast(req)
	n.mu.Lock()
	n.toasts[req.ID] = t
	n.mu.Unlock()
	n.request(req, t)
}

// settled forgets the request's nonce: a late click on its notification does nothing.
func (n *agentNotifier) settled(id string) {
	n.mu.Lock()
	delete(n.toasts, id)
	n.mu.Unlock()
	n.done(id)
}

// AnswerFromNotification settles request id from a click on its notification. It only works
// with the notification's own nonce, for a request that is still open, and allowing only where
// the notification showed the whole action.
func AnswerFromNotification(a *AgentService, id, nonce string, allow bool) error {
	n := a.notify
	if n == nil {
		return errors.New("agent: notifications are off")
	}
	n.mu.Lock()
	t, ok := n.toasts[id]
	if ok && subtle.ConstantTimeCompare([]byte(t.Nonce), []byte(nonce)) == 1 {
		delete(n.toasts, id) // one answer per notification
	} else {
		ok = false
	}
	n.mu.Unlock()
	if !ok {
		return errors.New("agent: notification is stale or not ours")
	}
	if allow && !t.CanAllow {
		return errors.New("agent: this request can only be allowed in hui")
	}
	note := ""
	if !allow {
		note = "declined from the notification"
	}
	return a.Answer(id, allow, note)
}

// planToast builds the notification text for req and decides whether it may offer "Allow".
func planToast(req AgentRequest) ToastPlan {
	var t ToastPlan
	var action string // the part that must be shown in full to allow from the notification
	switch req.Kind {
	case RequestClient:
		t.Title = "hui: new agent client"
		action = req.ClientName
		t.Body = action + " wants to connect"
	case RequestConnect:
		t.Title = "hui: " + req.ClientName
		action = req.Alias
		t.Body = "wants to connect to " + action
	case RequestSensitive:
		t.Title = "hui: " + req.ClientName + " on " + req.Alias
		action = req.Path
		t.Body = "wants to read a sensitive file:\n" + action
	default:
		t.Title = "hui: " + req.ClientName + " on " + req.Alias
		action = req.Command
		t.Body = "wants to run:\n" + action
	}
	t.CanAllow = shownInFull(action) && shownInFull(req.ClientName) && shownInFull(req.Alias)
	if !shownInFull(action) {
		t.Body = "wants to do something that only hui can show in full. Open hui to see it."
	}
	t.Nonce = newID()
	return t
}

// shownInFull: printable ASCII only and short enough for a notification to show all of it.
func shownInFull(s string) bool {
	if len(s) > toastMaxShown {
		return false
	}
	for i := 0; i < len(s); i++ {
		if c := s[i]; c < 0x20 || c > 0x7e {
			return false
		}
	}
	return true
}
