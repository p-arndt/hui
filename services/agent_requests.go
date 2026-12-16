package services

import (
	"context"
	"errors"
	"time"
)

// maxOpenRequests per client; further requests are declined at once (APPR-06).
const maxOpenRequests = 5

// pendingRequest is one open request. done gets exactly one answer, from settle.
type pendingRequest struct {
	req    AgentRequest
	client *agentClient
	done   chan requestAnswer
}

// requestAnswer is how a request ended, and the user's note on a decline.
type requestAnswer struct {
	outcome string
	note    string
}

// ask opens a request for c and blocks until the user answers, the approval timeout passes or
// ctx ends (client gone, kill switch). The caller fills Kind and the fields that describe the action.
func (a *AgentService) ask(ctx context.Context, c *agentClient, req AgentRequest) requestAnswer {
	timeout := a.approvalTimeout()
	now := time.Now()
	req.ID = newID()
	req.ClientID = c.id
	req.CreatedAt = now.UnixMilli()
	req.ExpiresAt = now.Add(timeout).UnixMilli()
	p := &pendingRequest{req: req, client: c, done: make(chan requestAnswer, 1)}

	a.mu.Lock()
	if req.ClientName == "" {
		req.ClientName = c.name
		p.req.ClientName = c.name
	}
	if a.openRequestsLocked(c) >= maxOpenRequests {
		a.mu.Unlock()
		return requestAnswer{outcome: OutcomeDeclined, note: "too many open requests; wait for the user to answer them"}
	}
	a.pending[req.ID] = p
	a.mu.Unlock()

	a.send(EventAgentRequest, p.req)
	a.emitState()
	if n := a.notify; n != nil {
		go n.newRequest(p.req)
	}

	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case ans := <-p.done:
		return ans
	case <-timer.C:
		a.settle(req.ID, OutcomeTimeout, "")
	case <-ctx.Done():
		a.settle(req.ID, OutcomeRemoved, "")
	}
	// Whoever settled first (maybe Answer, just now) has put the answer in done.
	return <-p.done
}

// openRequestsLocked counts c's open requests. Caller holds a.mu.
func (a *AgentService) openRequestsLocked(c *agentClient) int {
	n := 0
	for _, p := range a.pending {
		if p.client == c {
			n++
		}
	}
	return n
}

// settle ends request id with outcome. Only the first call for an id does anything; it reports
// whether this call was it.
func (a *AgentService) settle(id, outcome, note string) bool {
	a.mu.Lock()
	p, ok := a.pending[id]
	delete(a.pending, id)
	a.mu.Unlock()
	if !ok {
		return false
	}
	p.done <- requestAnswer{outcome: outcome, note: note} // buffered, and only one settle gets here
	a.send(EventAgentRequestDone, AgentRequestDone{ID: id, Outcome: outcome})
	if n := a.notify; n != nil {
		go n.settled(id)
	}
	a.emitState()
	return true
}

// answerErr is what the agent learns about a request that was not allowed (APPR table).
func answerErr(ans requestAnswer) error {
	switch ans.outcome {
	case OutcomeAllowed:
		return nil
	case OutcomeDeclined:
		if ans.note != "" {
			return errors.New("declined by user: " + ans.note)
		}
		return errors.New("declined by user")
	case OutcomeTimeout:
		return errors.New("approval timed out")
	default:
		return errors.New("request removed: the client was disconnected or the agent interface was turned off")
	}
}
