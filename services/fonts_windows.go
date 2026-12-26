//go:build windows

package services

import (
	"fmt"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// DirectWrite is what WebView2 looks fonts up in. GDI and the registry spell some families
// differently, and those names would not work in CSS.
var (
	dwriteCreateFactory = windows.NewLazySystemDLL("dwrite.dll").NewProc("DWriteCreateFactory")

	iidDWriteFactory = windows.GUID{
		Data1: 0xb859ee5a, Data2: 0xd838, Data3: 0x4b5b,
		Data4: [8]byte{0xa2, 0xe8, 0x1a, 0xdc, 0x7d, 0x93, 0xdb, 0x48},
	}
)

// Places in the method tables of dwrite.h, counted from IUnknown's QueryInterface.
const (
	comRelease = 2

	factoryGetSystemFontCollection = 3

	collectionGetFontFamilyCount = 3
	collectionGetFontFamily      = 4

	familyGetFamilyNames = 6

	stringsFindLocaleName  = 4
	stringsGetStringLength = 7
	stringsGetString       = 8
)

// comObject is a COM interface pointer's target: its first word is the method table.
type comObject struct {
	methods *[16]uintptr
}

//go:uintptrescapes
func (o *comObject) call(method int, args ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.methods[method], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return r
}

func (o *comObject) release() { o.call(comRelease) }

func hresult(what string, r uintptr) error {
	if int32(r) < 0 {
		return fmt.Errorf("%s: HRESULT 0x%08x", what, uint32(r))
	}
	return nil
}

func fontFamilies() ([]string, error) {
	if err := dwriteCreateFactory.Find(); err != nil {
		return nil, fmt.Errorf("list fonts: %w", err)
	}
	var factory, collection *comObject
	// 0 is DWRITE_FACTORY_TYPE_SHARED.
	r, _, _ := dwriteCreateFactory.Call(0, uintptr(unsafe.Pointer(&iidDWriteFactory)), uintptr(unsafe.Pointer(&factory)))
	if err := hresult("DWriteCreateFactory", r); err != nil {
		return nil, err
	}
	defer factory.release()
	// 1: look for fonts installed since the last call.
	r = factory.call(factoryGetSystemFontCollection, uintptr(unsafe.Pointer(&collection)), 1)
	if err := hresult("GetSystemFontCollection", r); err != nil {
		return nil, err
	}
	defer collection.release()

	count := uint32(collection.call(collectionGetFontFamilyCount))
	names := make([]string, 0, count)
	for i := range count {
		// One broken font must not hide the others.
		if name, err := fontFamilyName(collection, i); err == nil {
			names = append(names, name)
		}
	}
	return names, nil
}

// fontFamilyName is the English name of the i-th family, or its first one without an English name.
func fontFamilyName(collection *comObject, i uint32) (string, error) {
	var family, names *comObject
	r := collection.call(collectionGetFontFamily, uintptr(i), uintptr(unsafe.Pointer(&family)))
	if err := hresult("GetFontFamily", r); err != nil {
		return "", err
	}
	defer family.release()
	r = family.call(familyGetFamilyNames, uintptr(unsafe.Pointer(&names)))
	if err := hresult("GetFamilyNames", r); err != nil {
		return "", err
	}
	defer names.release()

	locale, err := windows.UTF16PtrFromString("en-us")
	if err != nil {
		return "", err
	}
	var index, length uint32
	var exists int32
	r = names.call(stringsFindLocaleName, uintptr(unsafe.Pointer(locale)), uintptr(unsafe.Pointer(&index)), uintptr(unsafe.Pointer(&exists)))
	if int32(r) < 0 || exists == 0 {
		index = 0
	}
	r = names.call(stringsGetStringLength, uintptr(index), uintptr(unsafe.Pointer(&length)))
	if err := hresult("GetStringLength", r); err != nil {
		return "", err
	}
	buf := make([]uint16, length+1)
	r = names.call(stringsGetString, uintptr(index), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if err := hresult("GetString", r); err != nil {
		return "", err
	}
	return windows.UTF16ToString(buf), nil
}
