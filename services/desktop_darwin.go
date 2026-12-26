//go:build darwin

package services

/*
#cgo CFLAGS: -x objective-c
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>
#include <stdatomic.h>

static atomic_bool atLogin;

// A login item registered through SMAppService gets no arguments, so --hidden never arrives. The
// Apple event that launched the app says it instead, but only while the launch notification runs.
__attribute__((constructor)) static void watchLaunch(void) {
	@autoreleasepool {
		[[NSNotificationCenter defaultCenter]
			addObserverForName:NSApplicationDidFinishLaunchingNotification
			object:nil
			queue:nil
			usingBlock:^(NSNotification *note) {
				NSAppleEventDescriptor *e = [[NSAppleEventManager sharedAppleEventManager] currentAppleEvent];
				atomic_store(&atLogin, e != nil && [e eventID] == kAEOpenApplication &&
					[[e paramDescriptorForKeyword:keyAEPropData] enumCodeValue] == keyAELaunchedAsLogInItem);
			}];
	}
}

static bool startedAtLogin(void) { return atomic_load(&atLogin); }

// Asynchronous, so that it may be called on the main thread too.
static void showInDock(bool on) {
	dispatch_async(dispatch_get_main_queue(), ^{
		[NSApp setActivationPolicy:on ? NSApplicationActivationPolicyRegular : NSApplicationActivationPolicyAccessory];
	});
}
*/
import "C"

// startedAtLogin reports whether macOS started hui as a login item. Valid once the app runs.
func startedAtLogin() bool { return bool(C.startedAtLogin()) }

// showInDock puts hui in the Dock and the app switcher, or takes it out.
func showInDock(on bool) { C.showInDock(C.bool(on)) }
