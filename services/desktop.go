package services

import (
	"errors"
	"fmt"
	"io"
	"os"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// Flags hui passes to itself; the user-facing ones are in the README.
const (
	flagHidden       = "--hidden"
	flagAfterRestart = "--after-restart"
	flagFiles        = "--files"
)

// OpenRequest sends the main window somewhere: to an open tab, or to a host.
type OpenRequest struct {
	Alias string `json:"alias"`
	// Tab is an open tab's id; "" goes by Alias and Mode.
	Tab string `json:"tab"`
	// Mode is "shell" for a new shell, "files" for the files, "" for the host's last used tab or,
	// without one, whatever the host is set to open with.
	Mode string `json:"mode"`
}

// Launch is what hui's command line asks for.
type Launch struct {
	// Hidden starts without showing the window (start at login).
	Hidden bool
	// AfterRestart waits for the instance that started this one to end.
	AfterRestart bool
	// Predecessor is that instance's process id, 0 when it holds this one's stdin instead.
	Predecessor int
	// Open is the host named on the command line, nil for none.
	Open *OpenRequest
}

// LaunchState is what the frontend asks for once it can act on it.
type LaunchState struct {
	// Hidden is true while the window has not been shown since a start at login.
	Hidden bool         `json:"hidden"`
	Open   *OpenRequest `json:"open"`
}

// ParseLaunch reads the arguments after the program name: `hui [--files] <host>`. Unknown flags
// are ignored: macOS and GTK add their own.
func ParseLaunch(args []string) Launch {
	var l Launch
	mode := ""
	for _, a := range args {
		switch {
		case a == flagHidden:
			l.Hidden = true
		case a == flagAfterRestart:
			l.AfterRestart = true
		case strings.HasPrefix(a, flagAfterRestart+"="):
			l.AfterRestart = true
			l.Predecessor, _ = strconv.Atoi(strings.TrimPrefix(a, flagAfterRestart+"="))
		case a == flagFiles:
			mode = "files"
		case a != "" && !strings.HasPrefix(a, "-") && l.Open == nil:
			l.Open = &OpenRequest{Alias: a}
		}
	}
	if l.Open != nil {
		l.Open.Mode = mode
	}
	return l
}

// WaitForPredecessor blocks until the instance that restarted into this one has ended. Before that,
// the single instance lock would still be taken. pid is its process id, or 0 when it holds the
// other end of stdin.
func WaitForPredecessor(pid int) {
	if pid <= 0 {
		_, _ = io.Copy(io.Discard, os.Stdin)
		return
	}
	for {
		p, err := os.FindProcess(pid)
		if err != nil || p.Signal(syscall.Signal(0)) != nil {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// DesktopService is hui outside its window: the system-wide shortcut and its picker, the tray
// icon, start at login, and hosts named on the command line.
type DesktopService struct {
	app    *application.App
	window *application.WebviewWindow
	icon   []byte
	emit   func(name string, data any)

	// Read by window hooks on the main thread, so they are atomics: the mutexes below are held
	// across calls that wait for that thread.
	background atomic.Bool
	quitting   atomic.Bool
	hidden     atomic.Bool
	picking    atomic.Bool
	// The window was closed while hui kept running. Not IsVisible: that is false on macOS for a
	// window another app covers, too.
	inTray atomic.Bool

	openMu sync.Mutex
	ready  bool
	open   *OpenRequest

	pickerMu sync.Mutex
	picker   *application.WebviewWindow

	shortcutMu sync.Mutex
	shortcuts  []string

	trayMu sync.Mutex
	tray   *application.SystemTray
}

func NewDesktopService(l Launch) *DesktopService {
	s := &DesktopService{emit: defaultEmit, open: l.Open}
	s.hidden.Store(l.Hidden)
	return s
}

// AttachDesktop gives the service the app, its main window and the tray icon (a PNG). A function,
// not a method, for the same reason as AttachWindow.
func AttachDesktop(s *DesktopService, app *application.App, w *application.WebviewWindow, icon []byte) {
	s.app, s.window, s.icon = app, w, icon

	app.OnShutdown(func() { s.quitting.Store(true) })
	// Closing hides the window while hui keeps running in the background. Otherwise it quits: the
	// hidden picker is a window too, so the app would not end by itself.
	w.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if s.quitting.Load() {
			return
		}
		e.Cancel()
		if s.background.Load() {
			s.inTray.Store(true)
			w.Hide()
			showInDock(false)
			return
		}
		go app.Quit()
	})
	// macOS says that it started hui at login only once the app runs, so there the window is
	// created hidden and shown here.
	if runtime.GOOS == "darwin" {
		app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
			if startedAtLogin() {
				s.hidden.Store(true)
			}
			if s.hidden.Load() {
				showInDock(false)
			} else {
				s.show()
			}
		})
		// Opened again from Finder or Spotlight: Wails shows the window itself, but not the rest.
		app.Event.OnApplicationEvent(events.Mac.ApplicationShouldHandleReopen, func(*application.ApplicationEvent) {
			go s.show()
		})
	}
}

// SecondInstance handles hui being started again while it runs: the window comes to the front and
// goes to the host that was named, if any. args includes the program name.
func SecondInstance(s *DesktopService, args []string) {
	l := ParseLaunch(args[min(1, len(args)):])
	if l.Hidden {
		return
	}
	if l.Open == nil {
		s.show()
		return
	}
	s.Open(*l.Open)
}

// Ready returns what the start asked for. From here on requests arrive as events.
func (s *DesktopService) Ready() LaunchState {
	s.openMu.Lock()
	defer s.openMu.Unlock()
	st := LaunchState{Hidden: s.hidden.Load(), Open: s.open}
	s.ready, s.open = true, nil
	return st
}

// Open brings the main window to the front and sends it to r.
func (s *DesktopService) Open(r OpenRequest) {
	s.HidePicker()
	s.show()
	s.openMu.Lock()
	ready := s.ready
	if !ready {
		s.open = &r
	}
	s.openMu.Unlock()
	if ready {
		s.emit(EventDesktopOpen, r)
	}
}

func (s *DesktopService) show() {
	if s.window == nil {
		return
	}
	s.inTray.Store(false)
	showInDock(true)
	s.window.Show()
	if s.window.IsMinimised() {
		s.window.UnMinimise()
	}
	s.window.Focus()
	if s.hidden.CompareAndSwap(true, false) {
		s.emit(EventDesktopShown, true)
	}
}

// ---------- picker ----------

// TogglePicker shows or hides the small window that picks a host from anywhere.
func (s *DesktopService) TogglePicker() {
	w := s.pickerWindow()
	if w == nil {
		return
	}
	if w.IsVisible() {
		s.HidePicker()
		return
	}
	s.picking.Store(true)
	// Before Show: the page clears its field on this, which must not take the first letters typed.
	s.emit(EventPickerShown, true)
	// shortcut: centres on the screen it was last on, use the pointer's once Wails exposes it.
	w.Center()
	w.Show()
	w.Focus()
}

// HidePicker puts the picker away; the app that was in front before keeps the keyboard.
func (s *DesktopService) HidePicker() {
	s.pickerMu.Lock()
	w := s.picker
	s.pickerMu.Unlock()
	s.picking.Store(false)
	if w != nil {
		w.Hide()
	}
}

// pickerWindow creates the picker on first use.
func (s *DesktopService) pickerWindow() *application.WebviewWindow {
	s.pickerMu.Lock()
	defer s.pickerMu.Unlock()
	if s.picker != nil || s.app == nil {
		return s.picker
	}
	w := s.app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:             "picker",
		Title:            "hui",
		URL:              "/?picker",
		Width:            620,
		Height:           420,
		Hidden:           true,
		Frameless:        true,
		DisableResize:    true,
		AlwaysOnTop:      true,
		HideOnFocusLost:  true,
		BackgroundColour: application.NewRGB(17, 19, 23),
		Mac: application.MacWindow{
			// A non-activating panel takes the keyboard but leaves the app in front active, so
			// closing it lands right back there.
			WindowClass:      application.MacWindowClassPanel,
			PanelPreferences: application.MacPanelPreferences{FloatingPanel: true, NonActivating: true},
			CollectionBehavior: application.MacWindowCollectionBehaviorMoveToActiveSpace |
				application.MacWindowCollectionBehaviorFullScreenAuxiliary,
		},
		Windows: application.WindowsWindow{HiddenOnTaskbar: true},
	})
	w.OnWindowEvent(events.Common.WindowLostFocus, func(*application.WindowEvent) { s.picking.Store(false) })
	// A click on the Dock icon shows every hidden window; the picker is not meant.
	w.OnWindowEvent(events.Mac.WindowShow, func(*application.WindowEvent) {
		if !s.picking.Load() {
			w.Hide()
		}
	})
	s.picker = w
	return w
}

// ---------- system-wide shortcut ----------

// SetShortcuts makes combos (as keybindings.json spells them) open the picker from any app, and
// lets go of the ones set before. One that cannot be taken is reported, the others still work.
func (s *DesktopService) SetShortcuts(combos []string) error {
	if s.app == nil {
		return nil
	}
	s.shortcutMu.Lock()
	defer s.shortcutMu.Unlock()
	var errs []error
	for _, c := range s.shortcuts {
		if !slices.Contains(combos, c) {
			errs = append(errs, s.app.GlobalShortcut.Unregister(accelerator(c)))
		}
	}
	var held []string
	for _, c := range combos {
		if !slices.Contains(s.shortcuts, c) {
			if err := s.app.GlobalShortcut.Register(accelerator(c), s.TogglePicker); err != nil {
				errs = append(errs, err)
				continue
			}
		}
		held = append(held, c)
	}
	s.shortcuts = held
	if len(held) > 0 {
		// Created ahead, so the first press does not wait for a web view.
		s.pickerWindow()
	}
	return errors.Join(errs...)
}

// acceleratorKeys are the names in frontend/src/lib/combo.ts that Wails spells differently.
var acceleratorKeys = map[string]string{
	"meta": "super", "pageup": "page up", "pagedown": "page down",
	"backslash": "\\", "comma": ",", "period": ".", "slash": "/", "semicolon": ";", "quote": "'",
	"backquote": "`", "bracketleft": "[", "bracketright": "]", "minus": "-", "equal": "=",
}

// accelerator turns a stored combo ("ctrl+alt+comma") into Wails' spelling ("ctrl+alt+,").
func accelerator(combo string) string {
	parts := strings.Split(combo, "+")
	for i, p := range parts {
		if k, ok := acceleratorKeys[p]; ok {
			parts[i] = k
		}
	}
	return strings.Join(parts, "+")
}

// ---------- background ----------

// SetBackground keeps hui running behind a tray icon when its window is closed, or stops that.
func (s *DesktopService) SetBackground(on bool) {
	if s.app == nil {
		return
	}
	s.trayMu.Lock()
	defer s.trayMu.Unlock()
	s.background.Store(on)
	if on && s.tray == nil {
		menu := s.app.NewMenu()
		menu.Add("Open hui").OnClick(func(*application.Context) { go s.show() })
		menu.Add("Pick a host…").OnClick(func(*application.Context) { go s.TogglePicker() })
		menu.AddSeparator()
		menu.Add("Quit").OnClick(func(*application.Context) { go s.app.Quit() })
		s.tray = s.app.SystemTray.New()
		s.tray.SetIcon(s.icon)
		s.tray.SetTooltip("hui")
		s.tray.SetMenu(menu)
		// A click on a menu bar icon opens its menu on macOS; elsewhere it opens the app.
		if runtime.GOOS != "darwin" {
			s.tray.OnClick(func() { go s.show() })
		}
	}
	if !on {
		if s.tray != nil {
			s.tray.Destroy()
			s.tray = nil
		}
		// Without the icon a hidden window could not be reached.
		if s.hidden.Load() || s.inTray.Load() {
			s.show()
		}
	}
}

// StartsAtLogin reports whether hui is registered to start at login. The system owns this, not
// settings.json: it can be switched off there too.
func (s *DesktopService) StartsAtLogin() (bool, error) {
	if s.app == nil {
		return false, nil
	}
	return s.app.Autostart.IsEnabled()
}

// SetStartAtLogin registers hui to start hidden at login, or removes that.
func (s *DesktopService) SetStartAtLogin(on bool) error {
	if s.app == nil {
		return nil
	}
	if !on {
		return s.app.Autostart.Disable()
	}
	if err := s.app.Autostart.EnableWithOptions(application.AutostartOptions{Arguments: []string{flagHidden}}); err != nil {
		return fmt.Errorf("start at login: %w", err)
	}
	return nil
}

// ---------- single instance ----------

// SingleInstance hands a second start over to the running hui. dev keeps a source build apart from
// an installed one. nil on Linux without a session bus: Wails would refuse to start there.
func SingleInstance(s *DesktopService, dev bool) *application.SingleInstanceOptions {
	if runtime.GOOS == "linux" && os.Getenv("DBUS_SESSION_BUS_ADDRESS") == "" {
		if _, err := os.Stat(fmt.Sprintf("/run/user/%d/bus", os.Getuid())); err != nil {
			return nil
		}
	}
	id := "de.parndt.hui"
	if dev {
		id += ".dev"
	}
	return &application.SingleInstanceOptions{
		UniqueID:               id,
		OnSecondInstanceLaunch: func(d application.SecondInstanceData) { SecondInstance(s, d.Args) },
	}
}
