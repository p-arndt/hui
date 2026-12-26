//go:build !darwin

package services

import "unsafe"

func setAppearance(unsafe.Pointer, bool) {}
