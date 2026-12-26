package services

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>

static void huiSetAppearance(void *window, bool dark) {
	[(NSWindow *)window setAppearance:[NSAppearance appearanceNamed:dark ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua]];
}
*/
import "C"

import "unsafe"

func setAppearance(window unsafe.Pointer, dark bool) {
	C.huiSetAppearance(window, C.bool(dark))
}
