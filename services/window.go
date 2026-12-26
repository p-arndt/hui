package services

import "github.com/wailsapp/wails/v3/pkg/application"

// Backdrop modes for the see-through window. Only Windows switches them; elsewhere the OS
// effect (vibrancy on macOS) stays as the window was created.
const (
	// BackdropAcrylic is Windows' own Acrylic: blurred, with a neutral grey tint and noise.
	BackdropAcrylic = "acrylic"
	// BackdropBlur blurs the desktop without a tint, so its colours stay.
	BackdropBlur = "blur"
	// BackdropClear shows the desktop as it is, sharp.
	BackdropClear = "clear"
)

// WindowService changes how the main window draws what lies behind it.
type WindowService struct {
	window *application.WebviewWindow
}

func NewWindowService() *WindowService { return &WindowService{} }

// AttachWindow gives the service the window it acts on; call it once the window exists. A
// function, not a method: Wails binds every exported method of a service to the frontend.
func AttachWindow(s *WindowService, w *application.WebviewWindow) { s.window = w }

// SetBackdrop switches the window's backdrop: "acrylic", "blur" or "clear". Unknown modes
// fall back to acrylic. A no-op off Windows and before the window exists.
func (s *WindowService) SetBackdrop(mode string) {
	if s.window == nil {
		return
	}
	switch mode {
	case BackdropBlur, BackdropClear:
	default:
		mode = BackdropAcrylic
	}
	w := s.window
	application.InvokeSync(func() {
		if hwnd := w.NativeWindow(); hwnd != nil {
			setBackdrop(uintptr(hwnd), mode)
		}
	})
}

// SetDark tells macOS which theme the app shows. The blur behind a see-through window follows the
// window's appearance, and that is the system's unless set: a light hui on a dark Mac would sit on
// dark glass and turn grey. A no-op elsewhere and before the window exists.
func (s *WindowService) SetDark(dark bool) {
	if s.window == nil {
		return
	}
	w := s.window
	application.InvokeSync(func() {
		if native := w.NativeWindow(); native != nil {
			setAppearance(native, dark)
		}
	})
}
