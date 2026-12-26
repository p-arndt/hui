package services

import (
	"io"
	"math"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

const pulseDebian = `0.42 0.31 0.18 5/361 14
201240.56 2999248.39
MemTotal:        8123808 kB
MemFree:          254340 kB
MemAvailable:    6152676 kB
Buffers:         1406716 kB
Cached:          3373660 kB
SwapCached:        12404 kB
Active(anon):     920192 kB
HugePages_Total:       0
Hugepagesize:       2048 kB
cpu  1000 10 500 8000 200 0 90 200 50 0
cpu0 500 5 250 4000 100 0 45 100 25 0
cpu1 500 5 250 4000 100 0 45 100 25 0
Filesystem     1024-blocks     Used Available Capacity Mounted on
/dev/vda1         82043328 32817332  45012960      43% /
`

// busybox 1.36 on Alpine, with a device name that takes a line of its own as older ones print it.
const pulseBusybox = `0.03 0.04 0.00 3/362 25
61.64 59.59
MemTotal:         253952 kB
MemFree:          101376 kB
Buffers:           20480 kB
Cached:            51200 kB
cpu  10 0 5 100
cpu0 10 0 5 100
Filesystem           1024-blocks    Used Available Capacity Mounted on
/dev/mapper/vg0-a-rather-long-volume-name
                       1000000    250000    700000  27% /
`

const kib = int64(1024)

func TestParsePulse(t *testing.T) {
	tests := []struct {
		name string
		out  string
		want Pulse
		cpu  cpuTicks
		ok   bool
	}{
		{
			name: "debian", out: pulseDebian, ok: true,
			want: Pulse{
				Supported: true, CPU: -1, Cores: 2, Load1: 0.42, Load5: 0.31, Load15: 0.18,
				MemUsed: (8123808 - 6152676) * kib, MemTotal: 8123808 * kib,
				DiskUsed: 32817332 * kib, DiskTotal: 82043328 * kib, DiskPercent: 43, Uptime: 201240,
			},
			cpu: cpuTicks{busy: 1800, total: 10000},
		},
		{
			name: "busybox, old kernel, wrapped df", out: pulseBusybox, ok: true,
			want: Pulse{
				Supported: true, CPU: -1, Cores: 1, Load1: 0.03, Load5: 0.04,
				MemUsed: (253952 - 101376 - 20480 - 51200) * kib, MemTotal: 253952 * kib,
				DiskUsed: 250000 * kib, DiskTotal: 1000000 * kib, DiskPercent: 27, Uptime: 61,
			},
			cpu: cpuTicks{busy: 15, total: 115},
		},
		{
			name: "a talkative login script and no df",
			out:  "Welcome to prod!\n* 12 updates: 3 security /\nNOTE: 5\n" + strings.Split(pulseDebian, "Filesystem")[0] + "sh: df: not found\n",
			ok:   true,
			want: Pulse{
				Supported: true, CPU: -1, Cores: 2, Load1: 0.42, Load5: 0.31, Load15: 0.18,
				MemUsed: (8123808 - 6152676) * kib, MemTotal: 8123808 * kib, Uptime: 201240,
			},
			cpu: cpuTicks{busy: 1800, total: 10000},
		},
		{name: "macOS has no /proc", out: "Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk3s1s1 971298980 13437812 337842548 4% /\n"},
		{name: "empty"},
		{name: "network gear", out: "% Invalid input detected at '^' marker.\n\nrouter# "},
		{name: "memory without cpu", out: "MemTotal: 8123808 kB\nMemAvailable: 6152676 kB\n"},
		{name: "cpu without memory", out: "cpu  1 2 3 4\n"},
		{name: "broken numbers", out: "NaN Inf -1 1/2 3\ncpu  a b c d\nMemTotal: many kB\ncpu\nMemTotal:\n/dev/x -5 9 9 x% /\n"},
		{name: "binary", out: "\x00\xff\xfe cpu\x00 / / / /\n\x1b[2J%%%% / %\n"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			p, cpu, ok := parsePulse(tc.out)
			if ok != tc.ok {
				t.Fatalf("ok = %v, want %v (%+v)", ok, tc.ok, p)
			}
			if ok && (p != tc.want || cpu != tc.cpu) {
				t.Errorf("got  %+v %+v\nwant %+v %+v", p, cpu, tc.want, tc.cpu)
			}
		})
	}
}

func TestCPUPercent(t *testing.T) {
	tests := []struct {
		name     string
		from, to cpuTicks
		want     float64
	}{
		{"a quarter", cpuTicks{100, 1000}, cpuTicks{150, 1200}, 25},
		{"idle", cpuTicks{100, 1000}, cpuTicks{100, 1200}, 0},
		{"flat out", cpuTicks{100, 1000}, cpuTicks{300, 1200}, 100},
		{"no time passed", cpuTicks{100, 1000}, cpuTicks{100, 1000}, -1},
		{"rebooted", cpuTicks{100, 1000}, cpuTicks{5, 50}, -1},
		{"idle time went back", cpuTicks{100, 1000}, cpuTicks{130, 1010}, 100},
	}
	for _, tc := range tests {
		if got := cpuPercent(tc.from, tc.to); math.Abs(got-tc.want) > 0.001 {
			t.Errorf("%s: %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestLivePulse(t *testing.T) {
	srv := newTestSSH(t, "pulse")
	var n atomic.Int32
	srv.Exec = func(_ string, _ io.Reader, stdout, _ io.Writer) uint32 {
		out := pulseDebian
		if n.Add(1) > 1 {
			// 100 more ticks, 30 of them busy.
			out = strings.Replace(out, "cpu  1000 10 500 8000", "cpu  1030 10 500 8070", 1)
		}
		_, _ = io.WriteString(stdout, out)
		return 0
	}
	s, _, _ := connectTestSession(t, srv)
	p, err := s.Pulse("pulse")
	if err != nil || !p.Supported || p.CPU != -1 || p.Cores != 2 {
		t.Fatalf("first Pulse = %+v, %v; want supported without a CPU share", p, err)
	}
	p, err = s.Pulse("pulse")
	if err != nil || p.CPU != 30 {
		t.Fatalf("second Pulse = %+v, %v; want 30%% CPU", p, err)
	}
	if err := s.Disconnect("pulse"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Pulse("pulse"); err == nil {
		t.Error("Pulse on a disconnected host succeeded")
	}
}

func TestLivePulseAsksAnUnsupportedHostOnce(t *testing.T) {
	for name, exec := range map[string]func(string, io.Reader, io.Writer, io.Writer) uint32{
		"no exec":  nil,
		"no /proc": func(_ string, _ io.Reader, _, _ io.Writer) uint32 { return 0 },
	} {
		t.Run(name, func(t *testing.T) {
			srv := newTestSSH(t, "pulse-no")
			srv.Exec = exec
			s, _, _ := connectTestSession(t, srv)
			for range 3 {
				if p, err := s.Pulse("pulse-no"); err != nil || p.Supported {
					t.Fatalf("Pulse = %+v, %v; want unsupported and no error", p, err)
				}
			}
			if got := len(srv.Commands()); got != 1 {
				t.Errorf("%d commands ran, want 1", got)
			}
			// A new connection may be another machine or an upgraded one.
			_ = s.Disconnect("pulse-no")
			if _, err := s.Connect("pulse-no"); err != nil {
				t.Fatal(err)
			}
			_, _ = s.Pulse("pulse-no")
			if got := len(srv.Commands()); got != 2 {
				t.Errorf("%d commands ran after a reconnect, want 2", got)
			}
		})
	}
}

func TestLivePulseNeverRunsTwoAtOnce(t *testing.T) {
	srv := newTestSSH(t, "pulse-slow")
	hold := make(chan struct{})
	srv.Exec = func(_ string, _ io.Reader, stdout, _ io.Writer) uint32 {
		<-hold
		_, _ = io.WriteString(stdout, pulseDebian)
		return 0
	}
	s, _, _ := connectTestSession(t, srv)
	got := make(chan Pulse, 1)
	go func() { p, _ := s.Pulse("pulse-slow"); got <- p }()
	waitFor(t, "the first command", func() bool { return len(srv.Commands()) == 1 })
	if _, err := s.Pulse("pulse-slow"); err == nil {
		t.Error("a second reading started beside a running one")
	}
	close(hold)
	if p := <-got; !p.Supported {
		t.Errorf("the slow reading = %+v, want it to count", p)
	}
	if n := len(srv.Commands()); n != 1 {
		t.Errorf("%d commands ran, want 1", n)
	}
}

// dropOnPulse asks for the pulse of a host whose connection ends over it, and brings the host back.
func dropOnPulse(t *testing.T, s *SessionService, alias string) {
	t.Helper()
	if p, err := s.Pulse(alias); err != nil || p.Supported {
		t.Fatalf("Pulse = %+v, %v; want unsupported", p, err)
	}
	waitFor(t, "lost status", func() bool { return s.Status()[alias] == StatusLost })
	wantRetry(t, s, alias, RetryOK)
}

// Gear that drops the connection over the command must not be asked again and again.
func TestLivePulseLeavesAHostAloneThatHangsUp(t *testing.T) {
	srv := newTestSSH(t, "pulse-drop")
	srv.Exec = func(string, io.Reader, io.Writer, io.Writer) uint32 {
		srv.DropConnections()
		return 0
	}
	s, _, _ := connectTestSession(t, srv)
	for range pulseHangUps {
		dropOnPulse(t, s, "pulse-drop")
	}
	if _, err := s.Pulse("pulse-drop"); err != nil {
		t.Fatal(err)
	}
	time.Sleep(50 * time.Millisecond)
	if n := len(srv.Commands()); n != pulseHangUps || s.Status()["pulse-drop"] != StatusConnected {
		t.Errorf("%d commands, status %q; want the host left alone", n, s.Status()["pulse-drop"])
	}

	// The user starting over is worth one more try.
	_ = s.Disconnect("pulse-drop")
	if _, err := s.Connect("pulse-drop"); err != nil {
		t.Fatal(err)
	}
	dropOnPulse(t, s, "pulse-drop")
	_, _ = s.Pulse("pulse-drop")
	if n := len(srv.Commands()); n != pulseHangUps+1 {
		t.Errorf("%d commands after starting over, want %d", n, pulseHangUps+1)
	}
}

// A connection that happens to end over the first reading says nothing about the host.
func TestLivePulseSurvivesADropByChance(t *testing.T) {
	srv := newTestSSH(t, "pulse-chance")
	var n atomic.Int32
	srv.Exec = func(_ string, _ io.Reader, stdout, _ io.Writer) uint32 {
		if n.Add(1)%2 == 1 {
			srv.DropConnections()
			return 0
		}
		_, _ = io.WriteString(stdout, pulseDebian)
		return 0
	}
	s, _, _ := connectTestSession(t, srv)
	// Twice, but not in a row: the reading in between clears the first.
	for range 2 {
		dropOnPulse(t, s, "pulse-chance")
		if p, err := s.Pulse("pulse-chance"); err != nil || !p.Supported {
			t.Fatalf("Pulse after the reconnect = %+v, %v; want a reading", p, err)
		}
		_ = s.Disconnect("pulse-chance")
		if _, err := s.Connect("pulse-chance"); err != nil {
			t.Fatal(err)
		}
	}
}
