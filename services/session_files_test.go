package services

import (
	"bytes"
	"errors"
	"io"
	"strings"
	"testing"
	"time"
)

// slowReader hands out one chunk per call, sleeping before each.
type slowReader struct {
	chunks [][]byte
	delay  time.Duration
}

func (r *slowReader) Read(p []byte) (int, error) {
	if len(r.chunks) == 0 {
		return 0, io.EOF
	}
	time.Sleep(r.delay)
	n := copy(p, r.chunks[0])
	r.chunks = r.chunks[1:]
	return n, nil
}

// blockReader is a remote file on a server that sends at most block bytes per request. Like the
// SFTP client's parallel reads, it reports a short answer as the end of the file.
type blockReader struct {
	data  []byte
	block int
	reads int
}

func (r *blockReader) Read(p []byte) (int, error) {
	r.reads++
	n := copy(p[:min(len(p), r.block)], r.data)
	r.data = r.data[n:]
	if n < len(p) {
		return n, io.EOF
	}
	return n, nil
}

func TestReadRemote(t *testing.T) {
	const limit = 100_000
	content := bytes.Repeat([]byte("0123456789"), 20_000)
	for _, tc := range []struct {
		name        string
		actual      int
		size        int64
		want, reads int
	}{
		{"a small file in one read", 3000, 3000, 3000, 1},
		{"a large file in one read", 90_000, 90_000, 90_000, 1},
		{"no size reported", 3000, 0, 3000, 2},
		{"grown since it was opened", 60_000, 40_000, 60_000, 0},
		{"shrunk since it was opened", 2000, 3000, 2000, 2},
		{"over the limit", 200_000, limit - 1, limit, 1},
		{"empty", 0, 0, 0, 2},
	} {
		src := &blockReader{data: content[:tc.actual], block: len(content)}
		got, err := readRemote(src, tc.size, limit)
		if err != nil || !bytes.Equal(got, content[:tc.want]) {
			t.Errorf("%s: read %d bytes, %v; want %d", tc.name, len(got), err, tc.want)
		}
		if tc.reads > 0 && src.reads > tc.reads {
			t.Errorf("%s: %d reads, want at most %d", tc.name, src.reads, tc.reads)
		}
	}
}

func TestProgressCopyReportsMonotonicAndFinalTotal(t *testing.T) {
	const size = 5000
	src := bytes.NewReader(bytes.Repeat([]byte("x"), size))
	var dst bytes.Buffer

	var reports []int64
	n, err := copyWithProgress(&dst, &oneByteReader{r: src}, size, func(done int64) {
		reports = append(reports, done)
	})
	if err != nil {
		t.Fatalf("copy: %v", err)
	}
	if n != size || int64(dst.Len()) != size {
		t.Fatalf("copied %d (dst %d), want %d", n, dst.Len(), size)
	}
	if len(reports) == 0 {
		t.Fatal("no progress reports")
	}
	for i := 1; i < len(reports); i++ {
		if reports[i] < reports[i-1] {
			t.Fatalf("progress went backwards at %d: %v", i, reports[i-1:i+1])
		}
	}
	if last := reports[len(reports)-1]; last != size {
		t.Fatalf("final report = %d, want %d", last, size)
	}
	// 5000 single-byte reads within one throttle window must not produce 5000 reports.
	if len(reports) >= size {
		t.Fatalf("throttle did not limit reports: %d", len(reports))
	}
}

// oneByteReader forces io.Copy through many small reads.
type oneByteReader struct{ r io.Reader }

func (o *oneByteReader) Read(p []byte) (int, error) {
	if len(p) > 1 {
		p = p[:1]
	}
	return o.r.Read(p)
}

func TestProgressCopyThrottleKeepsFinalReport(t *testing.T) {
	// Each chunk takes longer than the throttle interval, so every read reports.
	src := &slowReader{chunks: [][]byte{[]byte("abc"), []byte("def")}, delay: progressInterval + 20*time.Millisecond}
	var reports []int64
	n, err := copyWithProgress(io.Discard, src, 6, func(done int64) {
		reports = append(reports, done)
	})
	if err != nil || n != 6 {
		t.Fatalf("copy = %d, %v", n, err)
	}
	if len(reports) < 2 {
		t.Fatalf("expected several reports for slow reads, got %v", reports)
	}
	if reports[len(reports)-1] != 6 {
		t.Fatalf("final report = %v, want last 6", reports)
	}
}

func TestProgressCopyFastSourceStillReportsFinal(t *testing.T) {
	// Everything arrives inside one throttle window: only the final report may fire, and it must be the total.
	var reports []int64
	n, err := copyWithProgress(io.Discard, strings.NewReader("hello world"), 0, func(done int64) {
		reports = append(reports, done)
	})
	if err != nil || n != 11 {
		t.Fatalf("copy = %d, %v", n, err)
	}
	if len(reports) == 0 || reports[len(reports)-1] != 11 {
		t.Fatalf("reports = %v, want final 11", reports)
	}
}

func TestProgressCopyPropagatesWriteError(t *testing.T) {
	boom := errors.New("boom")
	_, err := copyWithProgress(failWriter{boom}, strings.NewReader("data"), 4, func(int64) {})
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v, want boom", err)
	}
}

type failWriter struct{ err error }

func (f failWriter) Write([]byte) (int, error) { return 0, f.err }

func TestReadTextBinaryDetection(t *testing.T) {
	cases := []struct {
		name   string
		data   []byte
		binary bool
	}{
		{"ascii", []byte("hello\nworld\n"), false},
		{"utf8", []byte("grüße 日本語"), false},
		{"nul", []byte("abc\x00def"), true},
		{"invalid utf8", []byte{0xff, 0xfe, 0x41}, true},
		{"empty", nil, false},
	}
	for _, c := range cases {
		if got := isBinary(c.data); got != c.binary {
			t.Errorf("%s: isBinary = %v, want %v", c.name, got, c.binary)
		}
	}
	// A NUL after the first 8 KiB is outside the sniff window; the UTF-8 check still runs on all bytes.
	late := append(bytes.Repeat([]byte("a"), 9000), 0)
	if isBinary(late) {
		t.Error("NUL beyond the 8 KiB window should not be sniffed as binary")
	}
}

func TestFilesUnconnectedAliasErrors(t *testing.T) {
	s, _, _ := newTestSession()

	if err := s.Mkdir("nope", "/tmp/x"); err == nil {
		t.Error("Mkdir on unconnected alias succeeded")
	}
	if err := s.Rename("nope", "/a", "/b"); err == nil {
		t.Error("Rename on unconnected alias succeeded")
	}
	if err := s.Remove("nope", "/a", true); err == nil {
		t.Error("Remove on unconnected alias succeeded")
	}
	if _, err := s.Download("nope", "/a"); err == nil {
		t.Error("Download on unconnected alias succeeded")
	}
	if n, err := s.UploadPaths("nope", "/dst", []string{"x"}); err == nil || n != 0 {
		t.Errorf("UploadPaths on unconnected alias = %d, %v", n, err)
	}
	if _, err := s.ReadText("nope", "/a.txt"); err == nil {
		t.Error("ReadText on unconnected alias succeeded")
	}
	if _, err := s.ReadTail("nope", "/a.log"); err == nil {
		t.Error("ReadTail on unconnected alias succeeded")
	}
}

func TestTailText(t *testing.T) {
	cases := []struct {
		name string
		data string
		cut  bool
		want string
	}{
		{"whole file kept", "first\nsecond\n", false, "first\nsecond\n"},
		{"cut drops the partial first line", "rst\nsecond\nthird\n", true, "second\nthird\n"},
		{"cut with only a trailing newline keeps the line", "partial line\n", true, "partial line\n"},
		{"cut with no newline keeps everything", "no newline", true, "no newline"},
		{"cut mid-character drops the stray bytes", "\x9f\x98\x80 smile", true, " smile"},
	}
	for _, c := range cases {
		got, err := tailText([]byte(c.data), c.cut)
		if err != nil {
			t.Errorf("%s: %v", c.name, err)
			continue
		}
		if got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
	if _, err := tailText([]byte("log\nabc\x00def\n"), true); !errors.Is(err, errBinary) {
		t.Errorf("binary tail: err = %v, want errBinary", err)
	}
}

func TestFilesDialogsNeedApplication(t *testing.T) {
	// Tests run without a Wails application, so the dialogs must fail cleanly instead of panicking.
	if _, err := askSavePath("a.txt"); !errors.Is(err, errNoApplication) {
		t.Errorf("askSavePath = %v", err)
	}
	if _, err := askOpenPaths("/dst"); !errors.Is(err, errNoApplication) {
		t.Errorf("askOpenPaths = %v", err)
	}
}

func TestFilesUploadPathsEmptyListIsZero(t *testing.T) {
	s, _, _ := newTestSession()
	// No connection, so the guard fires first; the empty list alone must not yield a count.
	if n, err := s.UploadPaths("nope", "/dst", nil); n != 0 || err == nil {
		t.Errorf("UploadPaths(nil) = %d, %v", n, err)
	}
}

func TestFilesRemoteJoin(t *testing.T) {
	if got := remoteJoin("/home/u/", "a b.txt"); got != "/home/u/a b.txt" {
		t.Errorf("remoteJoin = %q", got)
	}
}
