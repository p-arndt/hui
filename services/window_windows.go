//go:build windows

package services

import (
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/w32"
)

// setBackdrop: Acrylic is the DWM system backdrop. Blur and Clear turn that off and use the
// older accent policy instead, which blurs (or not) without Acrylic's grey tint and noise.
func setBackdrop(hwnd uintptr, mode string) {
	backdrop := application.None
	accent := w32.ACCENT_DISABLED
	switch mode {
	case BackdropAcrylic:
		backdrop = application.Acrylic
		// Before Windows 11 22H2 there are no system backdrops; Wails blurs behind instead.
		if !w32.SupportsBackdropTypes() {
			accent = w32.ACCENT_ENABLE_BLURBEHIND
		}
	case BackdropBlur:
		accent = w32.ACCENT_ENABLE_BLURBEHIND
	}
	policy := w32.ACCENT_POLICY{AccentState: accent}
	data := w32.WINDOWCOMPOSITIONATTRIBDATA{
		Attrib: w32.WCA_ACCENT_POLICY,
		PvData: w32.PVOID(&policy),
		CbData: unsafe.Sizeof(policy),
	}
	w32.SetWindowCompositionAttribute(w32.HWND(hwnd), &data)
	if w32.SupportsBackdropTypes() {
		w32.EnableTranslucency(hwnd, uint32(backdrop))
	}
}
