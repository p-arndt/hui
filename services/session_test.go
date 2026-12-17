package services

import (
	"bytes"
	"encoding/base64"
	"io"
	"strings"
	"sync"
	"testing"
)

func newTestSession() (*SessionService, *sync.Mutex, *[]string) {
	var mu sync.Mutex
	var names []string
	s := newSessionService(nil, func(name string, data any) {
		mu.Lock()
		names = append(names, name)
		mu.Unlock()
	})
	return s, &mu, &names
}

func TestSessionStreamOutputRoundTrip(t *testing.T) {
	pr, pw := io.Pipe()
	input := bytes.Repeat([]byte("abcdefghij\x1b[31mé\x00"), 30000) // ~330 KB, crosses maxBatch several times
	go func() {
		for off := 0; off < len(input); {
			n := 777
			if off+n > len(input) {
				n = len(input) - off
			}
			if _, err := pw.Write(input[off : off+n]); err != nil {
				return
			}
			off += n
		}
		pw.Close()
	}()

	var got bytes.Buffer
	calls := 0
	streamOutput(pr, func(b64 string) {
		calls++
		raw, err := base64.StdEncoding.DecodeString(b64)
		if err != nil {
			t.Errorf("chunk is not base64: %v", err)
		}
		got.Write(raw)
	})
	if !bytes.Equal(got.Bytes(), input) {
		t.Fatalf("decoded output differs from input: got %d bytes, want %d", got.Len(), len(input))
	}
	if calls == 0 {
		t.Fatal("no chunks emitted")
	}
}

func TestSessionStreamOutputFlushesAtEOF(t *testing.T) {
	pr, pw := io.Pipe()
	go func() {
		_, _ = pw.Write([]byte("hello"))
		_ = pw.Close()
	}()
	var chunks []string
	streamOutput(pr, func(b64 string) { chunks = append(chunks, b64) })
	if len(chunks) != 1 {
		t.Fatalf("want exactly one flush at EOF, got %d", len(chunks))
	}
	raw, _ := base64.StdEncoding.DecodeString(chunks[0])
	if string(raw) != "hello" {
		t.Fatalf("got %q, want %q", raw, "hello")
	}
}

func TestSessionStreamOutputEmptyStream(t *testing.T) {
	pr, pw := io.Pipe()
	pw.Close()
	streamOutput(pr, func(string) { t.Error("emit called for empty stream") })
}

func TestSessionAnswerPromptUnknownID(t *testing.T) {
	s, _, _ := newTestSession()
	if err := s.AnswerPrompt("nope", []string{"x"}, false); err == nil {
		t.Fatal("want error for unknown prompt id")
	}
}

func TestSessionWriteUnknownShell(t *testing.T) {
	s, _, _ := newTestSession()
	if err := s.Write("nope", "ls\r"); err == nil {
		t.Fatal("want error writing to unknown shell")
	}
	if err := s.Resize("nope", 80, 24); err == nil {
		t.Fatal("want error resizing unknown shell")
	}
	if err := s.CloseShell("nope"); err == nil {
		t.Fatal("want error closing unknown shell")
	}
}

func TestSessionStatusNonNil(t *testing.T) {
	s, _, _ := newTestSession()
	st := s.Status()
	if st == nil {
		t.Fatal("Status returned nil map")
	}
	if len(st) != 0 {
		t.Fatalf("want empty status, got %v", st)
	}
}

func TestSessionDisconnectUnknownIsNoop(t *testing.T) {
	s, _, names := newTestSession()
	if err := s.Disconnect("nobody"); err != nil {
		t.Fatalf("Disconnect of unknown alias: %v", err)
	}
	if len(*names) != 0 {
		t.Fatalf("unexpected events: %s", strings.Join(*names, ","))
	}
}
