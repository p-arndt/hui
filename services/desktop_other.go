//go:build !darwin

package services

// startedAtLogin: elsewhere the login entry passes --hidden.
func startedAtLogin() bool { return false }

// showInDock: elsewhere the taskbar follows the window by itself.
func showInDock(bool) {}
