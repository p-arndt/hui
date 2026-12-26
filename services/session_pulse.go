package services

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"

	"github.com/p-arndt/hop/pkg/sshx"
)

// Pulse is how a server is doing right now. Sizes are in bytes.
type Pulse struct {
	// Supported is false on a host that cannot tell (no /proc, no exec); it is not worth asking again
	// on this connection.
	Supported bool `json:"supported"`
	// CPU is the busy share since the last reading in percent, or -1 when there is none to compare with.
	CPU       float64 `json:"cpu"`
	Cores     int     `json:"cores"`
	Load1     float64 `json:"load1"`
	Load5     float64 `json:"load5"`
	Load15    float64 `json:"load15"`
	MemUsed   int64   `json:"memUsed"`
	MemTotal  int64   `json:"memTotal"`
	DiskUsed  int64   `json:"diskUsed"`
	DiskTotal int64   `json:"diskTotal"` // 0 when df did not say
	// DiskPercent is df's own figure, which counts the blocks reserved for root as used.
	DiskPercent int   `json:"diskPercent"`
	Uptime      int64 `json:"uptime"` // seconds
}

// pulseCommand only reads. It is plain enough for any login shell (fish and csh too), and ends in true
// because one missing file or option must not cost the rest of the output.
const pulseCommand = "cat /proc/loadavg /proc/uptime /proc/meminfo; grep '^cpu' /proc/stat; df -kP /; true"

const (
	// pulseTimeout is shorter than Client.Output's own, which does not cover opening the channel.
	pulseTimeout = 8 * time.Second
	// pulseMaxAge: an older CPU reading would give an average over the time nobody looked.
	pulseMaxAge = 30 * time.Second
	// pulseTries is how many timeouts it takes to give up on a host that never answered.
	pulseTries = 2
	// pulseHangUps is how many connections in a row must end over the first reading before the host is
	// left alone: one can be a coincidence, right after a reconnect on a bad line even a likely one.
	pulseHangUps = 2
)

// cpuTicks are the counters of /proc/stat's first line.
type cpuTicks struct{ busy, total uint64 }

// pulseState is what one connection remembers between readings; guarded by SessionService.mu.
type pulseState struct {
	busy     bool // a command is running
	off      bool // the host cannot tell
	worked   bool
	timeouts int
	cpu      cpuTicks
	at       time.Time
}

// Pulse reads alias's CPU, load, memory, disk and uptime with one command on its connection. An error
// means "not now"; Supported false means "not on this connection".
func (s *SessionService) Pulse(alias string) (Pulse, error) {
	s.mu.Lock()
	c := s.conns[alias]
	if c == nil || c.status != StatusConnected {
		s.mu.Unlock()
		return Pulse{}, fmt.Errorf("not connected to %q", alias)
	}
	if c.pulse.off || s.hangUps[alias] >= pulseHangUps {
		s.mu.Unlock()
		return Pulse{}, nil
	}
	if c.pulse.busy {
		s.mu.Unlock()
		return Pulse{}, fmt.Errorf("%q has not answered the last reading yet", alias)
	}
	c.pulse.busy = true
	first := !c.pulse.worked
	client := c.client
	s.mu.Unlock()

	type outcome struct {
		out string
		err error
	}
	done := make(chan outcome, 1)
	go func() {
		out, err := client.Output(pulseCommand)
		s.mu.Lock()
		// Only now, not at the timeout: a hung server must not collect commands.
		c.pulse.busy = false
		s.mu.Unlock()
		done <- outcome{out, err}
	}()

	timeout := time.NewTimer(pulseTimeout)
	defer timeout.Stop()
	select {
	case o := <-done:
		if o.err != nil {
			hungUp := first && hungUpOn(client, o.err)
			s.mu.Lock()
			defer s.mu.Unlock()
			if hungUp {
				s.hangUps[alias]++
			}
			if first {
				c.pulse.off = true
				return Pulse{}, nil
			}
			return Pulse{}, o.err
		}
		return s.takePulse(alias, c, o.out)
	case <-timeout.C:
		s.mu.Lock()
		defer s.mu.Unlock()
		c.pulse.timeouts++
		if first && c.pulse.timeouts >= pulseTries {
			c.pulse.off = true
			return Pulse{}, nil
		}
		return Pulse{}, fmt.Errorf("%q did not answer within %s", alias, pulseTimeout)
	}
}

// takePulse turns the command's output into a reading and keeps its CPU counters for the next one.
func (s *SessionService) takePulse(alias string, c *conn, out string) (Pulse, error) {
	p, cpu, ok := parsePulse(out)
	s.mu.Lock()
	defer s.mu.Unlock()
	if !ok {
		if !c.pulse.worked {
			c.pulse.off = true
			return Pulse{}, nil
		}
		return Pulse{}, errors.New("unexpected answer to the reading")
	}
	now := time.Now()
	if c.pulse.worked && now.Sub(c.pulse.at) <= pulseMaxAge {
		p.CPU = cpuPercent(c.pulse.cpu, cpu)
	}
	c.pulse.worked = true
	delete(s.hangUps, alias)
	c.pulse.cpu, c.pulse.at = cpu, now
	return p, nil
}

// hungUpOn reports whether running the command cost the whole connection. Some network gear ends it
// when a second channel opens; asking again after each reconnect would drop it over and over.
func hungUpOn(client *sshx.Client, err error) bool {
	var exit *ssh.ExitError
	if errors.As(err, &exit) {
		return false
	}
	select {
	case <-client.Lost():
		return true
	case <-time.After(cutGrace):
		return false
	}
}

// forgiveHangUp gives a host that is left alone one more try, for when the user disconnects and so
// starts over. Caller holds s.mu.
func (s *SessionService) forgiveHangUp(alias string) {
	if s.hangUps[alias] >= pulseHangUps {
		s.hangUps[alias] = pulseHangUps - 1
	}
}

// parsePulse reads pulseCommand's output. Lines are told apart by their shape, not their place, so a
// login script that prints something does no harm. ok is false without CPU and memory.
func parsePulse(out string) (p Pulse, cpu cpuTicks, ok bool) {
	p.CPU = -1
	mem := map[string]int64{}
	hasCPU := false
	for line := range strings.Lines(out) {
		f := strings.Fields(line)
		if len(f) < 2 {
			continue
		}
		switch {
		case f[0] == "cpu":
			cpu, hasCPU = parseTicks(f[1:])
		case strings.HasPrefix(f[0], "cpu"):
			if _, err := strconv.Atoi(f[0][3:]); err == nil {
				p.Cores++
			}
		case strings.HasSuffix(f[0], ":"):
			// Older kernels leave the unit out for some lines, but not for the ones used here.
			if kb, err := strconv.ParseInt(f[1], 10, 64); err == nil && kb >= 0 && len(f) == 3 && f[2] == "kB" {
				mem[strings.TrimSuffix(f[0], ":")] = kb * 1024
			}
		case len(f) == 5 && strings.Contains(f[3], "/"):
			if l := parseFloats(f[:3]); l != nil {
				p.Load1, p.Load5, p.Load15 = l[0], l[1], l[2]
			}
		case f[len(f)-1] == "/" && len(f) >= 5:
			parseDisk(&p, f)
		case len(f) == 2:
			if u := parseFloats(f); u != nil {
				p.Uptime = int64(u[0])
			}
		}
	}

	p.MemTotal = mem["MemTotal"]
	free, known := mem["MemAvailable"]
	if !known {
		// Kernels before 3.14.
		free = mem["MemFree"] + mem["Buffers"] + mem["Cached"]
	}
	p.MemUsed = min(max(p.MemTotal-free, 0), p.MemTotal)
	p.Supported = hasCPU && p.MemTotal > 0
	return p, cpu, p.Supported
}

// parseDisk reads df's row for /. From the end, since a long device name can sit on a line of its own.
func parseDisk(p *Pulse, f []string) {
	n := len(f)
	percent, isPercent := strings.CutSuffix(f[n-2], "%")
	pc, err1 := strconv.Atoi(percent)
	used, err2 := strconv.ParseInt(f[n-4], 10, 64)
	total, err3 := strconv.ParseInt(f[n-5], 10, 64)
	if !isPercent || errors.Join(err1, err2, err3) != nil || pc < 0 || used < 0 || total <= 0 {
		return
	}
	p.DiskPercent, p.DiskUsed, p.DiskTotal = min(pc, 100), used*1024, total*1024
}

func parseFloats(f []string) []float64 {
	out := make([]float64, len(f))
	for i, v := range f {
		n, err := strconv.ParseFloat(v, 64)
		if err != nil || !(n >= 0 && n < 1e12) {
			return nil
		}
		out[i] = n
	}
	return out
}

// parseTicks reads user, nice, system, idle, iowait, irq, softirq and steal. The guest times after
// them are already part of user and nice.
func parseTicks(f []string) (cpuTicks, bool) {
	if len(f) < 4 {
		return cpuTicks{}, false
	}
	var t cpuTicks
	for i, v := range f[:min(len(f), 8)] {
		n, err := strconv.ParseUint(v, 10, 64)
		if err != nil {
			return cpuTicks{}, false
		}
		t.total += n
		if i != 3 && i != 4 {
			t.busy += n
		}
	}
	return t, true
}

// cpuPercent is the busy share between two readings, -1 when they cannot be compared: the counters
// did not move, or went back.
func cpuPercent(from, to cpuTicks) float64 {
	if to.total <= from.total || to.busy < from.busy {
		return -1
	}
	return min(100, 100*float64(to.busy-from.busy)/float64(to.total-from.total))
}
