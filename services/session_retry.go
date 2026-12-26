package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"

	"github.com/p-arndt/hop/pkg/sshx"
)

// RetryKind says how an automatic reconnect attempt ended. After "unreachable" and "dropped" another
// attempt makes sense; every other failure needs the user.
type RetryKind string

const (
	RetryOK RetryKind = "ok"
	// RetryGone: there was no lost connection to bring back, or someone else took over meanwhile.
	RetryGone RetryKind = "gone"
	// RetryUnreachable: the attempt never got as far as the SSH server.
	RetryUnreachable RetryKind = "unreachable"
	// RetryDropped: something answered and hung up during the login. A booting server does that, and so
	// does one that has had enough of this client, so these attempts must be spaced out.
	RetryDropped RetryKind = "dropped"
	// RetryNeedsAnswer: a password, code or passphrase would have been asked for.
	RetryNeedsAnswer RetryKind = "answer"
	// RetryHostKey: the host key is unknown or has changed.
	RetryHostKey RetryKind = "hostkey"
	// RetryDenied: the server refused the login.
	RetryDenied RetryKind = "denied"
	RetryFailed RetryKind = "failed"
)

// RetryResult is what Retry returns.
type RetryResult struct {
	Kind  RetryKind `json:"kind"`
	Error string    `json:"error"`
}

// retryTimeout ends an attempt whose server took the connection and then went silent. As long as sshd's
// own login limit: a key agent may be waiting for the user's confirmation, and a new attempt asks again.
const retryTimeout = 2 * time.Minute

var errNoAnswer = errors.New("the server stopped answering during the login")

// Retry makes one attempt to bring back alias's lost connection and its tunnels without ever asking
// the user anything. The host counts as lost until it succeeds, so Connect, Reconnect and Disconnect
// work as usual meanwhile and win over the attempt.
func (s *SessionService) Retry(alias string) (RetryResult, error) {
	h, ok, err := s.st.HostByAlias(alias)
	if err != nil {
		return RetryResult{}, err
	}
	if !ok {
		return RetryResult{}, fmt.Errorf("unknown host %q", alias)
	}

	s.mu.Lock()
	lost := s.conns[alias]
	if lost == nil || lost.status != StatusLost || lost.retrying {
		s.mu.Unlock()
		return RetryResult{Kind: RetryGone}, nil
	}
	entry := newConn(StatusLost)
	entry.retrying = true
	entry.tunnelErr = lost.tunnelErr
	s.conns[alias] = entry
	s.mu.Unlock()

	var asked atomic.Bool
	prompter := sshx.PrompterFunc(func(sshx.Challenge) ([]string, error) {
		asked.Store(true)
		return nil, sshx.ErrAuthCanceled
	})
	type outcome struct {
		client *sshx.Client
		err    error
	}
	done := make(chan outcome, 1)
	go func() {
		client, err := sshx.Connect(h, prompter)
		done <- outcome{client, err}
	}()
	// A dial cannot be stopped from here; one nobody waits for any more is closed when it ends.
	abandon := func() {
		if o := <-done; o.client != nil {
			o.client.Close()
		}
	}

	var o outcome
	timeout := time.NewTimer(retryTimeout)
	defer timeout.Stop()
	select {
	case o = <-done:
	case <-entry.abort:
		go abandon()
		return RetryResult{Kind: RetryGone}, nil
	case <-timeout.C:
		go abandon()
		o.err = errNoAnswer
	}

	s.mu.Lock()
	if s.conns[alias] != entry {
		s.mu.Unlock()
		if o.client != nil {
			o.client.Close()
		}
		return RetryResult{Kind: RetryGone}, nil
	}
	entry.retrying = false
	if o.err != nil {
		s.mu.Unlock()
		kind := retryKind(o.err)
		if asked.Load() {
			kind = RetryNeedsAnswer
		}
		return RetryResult{Kind: kind, Error: o.err.Error()}, nil
	}
	entry.client = o.client
	entry.status = StatusConnected
	entry.want(s.lastRunning[alias])
	s.mu.Unlock()

	s.send(EventConn, ConnEvent{Alias: alias, Status: StatusConnected})
	go s.watch(alias, entry, o.client)
	s.restartTunnels(alias)
	return RetryResult{Kind: RetryOK}, nil
}

// CancelRetry drops a running Retry; the host stays lost.
func (s *SessionService) CancelRetry(alias string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c := s.conns[alias]
	if c == nil || !c.retrying {
		return
	}
	lost := newConn(StatusLost)
	lost.tunnelErr = c.tunnelErr
	s.conns[alias] = lost
	c.cancel()
}

// retryKind sorts a failed dial. What it does not know counts as failed, which ends the retries:
// repeating an error nobody understands is how an account gets locked.
func retryKind(err error) RetryKind {
	var unknown *sshx.UnknownHostKeyError
	var key *knownhosts.KeyError
	if errors.As(err, &unknown) || errors.As(err, &key) {
		return RetryHostKey
	}
	// x/crypto has no type for either.
	if msg := err.Error(); strings.Contains(msg, "unable to authenticate") || strings.Contains(msg, "ssh: disconnect, reason") {
		return RetryDenied
	}
	var op *net.OpError
	if errors.As(err, &op) {
		if op.Op == "dial" {
			return RetryUnreachable
		}
		return RetryDropped
	}
	// A jump host that cannot reach the target.
	var refused *ssh.OpenChannelError
	if errors.As(err, &refused) && refused.Reason == ssh.ConnectionFailed {
		return RetryUnreachable
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return RetryUnreachable
	}
	if errors.Is(err, errNoAnswer) {
		return RetryDropped
	}
	// A ProxyCommand's own login may be what failed, so it is treated as carefully as a hang-up.
	if msg := err.Error(); strings.Contains(msg, "sshx: proxy ") && (strings.Contains(msg, " exited: ") || strings.Contains(msg, " sent nothing within ")) {
		return RetryDropped
	}
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, net.ErrClosed) {
		return RetryDropped
	}
	return RetryFailed
}

// AttachWake tells the frontend when the machine wakes from sleep. A function, not a method: Wails
// binds every exported method of a service to the frontend.
func AttachWake(app *application.App) {
	app.Event.OnApplicationEvent(events.Common.SystemDidWake, func(*application.ApplicationEvent) {
		app.Event.Emit(EventWake, true)
	})
}
