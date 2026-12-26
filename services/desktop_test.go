package services

import (
	"reflect"
	"testing"
)

func TestParseLaunch(t *testing.T) {
	tests := []struct {
		name string
		args []string
		want Launch
	}{
		{"nothing", nil, Launch{}},
		{"a host", []string{"prod-web-1"}, Launch{Open: &OpenRequest{Alias: "prod-web-1"}}},
		{"its files, flag first", []string{"--files", "prod"}, Launch{Open: &OpenRequest{Alias: "prod", Mode: "files"}}},
		{"its files, flag last", []string{"prod", "--files"}, Launch{Open: &OpenRequest{Alias: "prod", Mode: "files"}}},
		{"files of no host", []string{"--files"}, Launch{}},
		{"only the first host", []string{"a", "b"}, Launch{Open: &OpenRequest{Alias: "a"}}},
		{"flags of the system", []string{"-psn_0_1", "--gapplication-service", ""}, Launch{}},
		{"hui's own flags", []string{"--hidden", "--after-restart"}, Launch{Hidden: true, AfterRestart: true}},
		{"a restart naming its predecessor", []string{"--after-restart=42"}, Launch{AfterRestart: true, Predecessor: 42}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := ParseLaunch(tt.args); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("ParseLaunch(%q) = %+v, want %+v", tt.args, got, tt.want)
			}
		})
	}
}

func TestAccelerator(t *testing.T) {
	for combo, want := range map[string]string{
		"ctrl+alt+space":    "ctrl+alt+space",
		"alt+meta+h":        "alt+super+h",
		"ctrl+shift+comma":  "ctrl+shift+,",
		"ctrl+alt+pagedown": "ctrl+alt+page down",
		"ctrl+backslash":    "ctrl+\\",
		"f13":               "f13",
	} {
		if got := accelerator(combo); got != want {
			t.Errorf("accelerator(%q) = %q, want %q", combo, got, want)
		}
	}
}

// A host named before the frontend is up waits for it; afterwards requests arrive as events.
func TestOpenBeforeAndAfterReady(t *testing.T) {
	var sent []OpenRequest
	s := NewDesktopService(Launch{})
	s.emit = func(name string, data any) {
		if name == EventDesktopOpen {
			sent = append(sent, data.(OpenRequest))
		}
	}

	SecondInstance(s, []string{"hui", "early"})
	if len(sent) != 0 {
		t.Fatalf("sent %v before the frontend was ready", sent)
	}
	if st := s.Ready(); st.Open == nil || st.Open.Alias != "early" {
		t.Fatalf("Ready() = %+v, want the early host", st)
	}
	if st := s.Ready(); st.Open != nil {
		t.Errorf("a second Ready() returned %+v again", st.Open)
	}

	SecondInstance(s, []string{"hui", "late", "--files"})
	SecondInstance(s, []string{"hui"})
	SecondInstance(s, nil)
	if want := []OpenRequest{{Alias: "late", Mode: "files"}}; !reflect.DeepEqual(sent, want) {
		t.Errorf("sent %v, want %v", sent, want)
	}
}
