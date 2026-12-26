//go:build darwin

package services

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Foundation -framework CoreText
#import <Foundation/Foundation.h>
#import <CoreText/CoreText.h>
#include <stdlib.h>
#include <string.h>

// One family per line; the caller frees it.
static char *fontFamilies(void) {
	@autoreleasepool {
		NSArray *names = [(NSArray *)CTFontManagerCopyAvailableFontFamilyNames() autorelease];
		return strdup([[names componentsJoinedByString:@"\n"] UTF8String] ?: "");
	}
}
*/
import "C"

import (
	"strings"
	"unsafe"
)

func fontFamilies() ([]string, error) {
	names := C.fontFamilies()
	defer C.free(unsafe.Pointer(names))
	return strings.Split(C.GoString(names), "\n"), nil
}
