package services

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestPlanToastAllowOnlyWhenShownInFull(t *testing.T) {
	ok := planToast(AgentRequest{Kind: RequestCommand, ClientName: "claude-code #1", Alias: "web-1", Command: "uptime"})
	if !ok.CanAllow || !strings.Contains(ok.Body, "uptime") || ok.Nonce == "" {
		t.Fatalf("plain command: %+v", ok)
	}
	for name, cmd := range map[string]string{
		"too long":  strings.Repeat("a", toastMaxShown+1),
		"newline":   "ls\nrm -rf /",
		"bidi":      "echo ‮fdp.exe",
		"invisible": "rm​ -rf",
		"non-ascii": "echo é",
	} {
		p := planToast(AgentRequest{Kind: RequestCommand, ClientName: "c #1", Alias: "h", Command: cmd})
		if p.CanAllow {
			t.Errorf("%s: may allow from the notification", name)
		}
		if strings.Contains(p.Body, cmd) {
			t.Errorf("%s: body shows a partial or misleading action: %q", name, p.Body)
		}
	}
	if planToast(AgentRequest{Kind: RequestCommand, ClientName: "c‮ #1", Alias: "h", Command: "ls"}).CanAllow {
		t.Error("odd client name: may allow")
	}
}

func TestAnswerFromNotificationNeedsOpenRequestAndNonce(t *testing.T) {
	a, _ := newTestAgent(t)
	var plans = make(chan ToastPlan, 4)
	var ids = make(chan string, 4)
	SetAgentNotifier(a, func(r AgentRequest, p ToastPlan) { ids <- r.ID; plans <- p }, func(string) {})
	c := &agentClient{id: "c1", name: "c #1", ctx: context.Background()}

	ask := func(cmd string) (chan requestAnswer, string, ToastPlan) {
		res := make(chan requestAnswer, 1)
		go func() {
			res <- a.ask(context.Background(), c, AgentRequest{Kind: RequestCommand, Alias: "h", Command: cmd})
		}()
		return res, <-ids, <-plans
	}

	res, id, p := ask("uptime")
	if err := AnswerFromNotification(a, id, "wrong", true); err == nil {
		t.Fatal("wrong nonce accepted")
	}
	if err := AnswerFromNotification(a, id, p.Nonce, true); err != nil {
		t.Fatal(err)
	}
	if got := (<-res).outcome; got != OutcomeAllowed {
		t.Fatalf("outcome = %s", got)
	}
	if err := AnswerFromNotification(a, id, p.Nonce, true); err == nil {
		t.Fatal("nonce reused")
	}

	res, id, p = ask("ls\nrm -rf /")
	if err := AnswerFromNotification(a, id, p.Nonce, true); err == nil {
		t.Fatal("allowed a command the notification could not show")
	}
	_ = a.Answer(id, false, "")
	<-res

	res, id, p = ask("uptime")
	if err := AnswerFromNotification(a, id, p.Nonce, false); err != nil {
		t.Fatal(err)
	}
	select {
	case ans := <-res:
		if ans.outcome != OutcomeDeclined {
			t.Fatalf("outcome = %s", ans.outcome)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("decline did not settle")
	}
}
