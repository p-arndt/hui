package services

import (
	"bytes"
	"errors"
	"image"
	"image/png"
	"testing"
)

func pngBytes(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 3, 2))); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestImageType(t *testing.T) {
	bmp := append([]byte("BM\x46\x00\x00\x00\x00\x00\x00\x00\x36\x00\x00\x00"), 40, 0, 0, 0)
	cases := []struct {
		name, data, want string
	}{
		{"png", string(pngBytes(t)), "image/png"},
		{"jpeg", "\xff\xd8\xff\xe0\x00\x10JFIF\x00", "image/jpeg"},
		{"gif", "GIF89a\x01\x00\x01\x00", "image/gif"},
		{"webp", "RIFF\x24\x00\x00\x00WEBPVP8 ", "image/webp"},
		{"bmp", string(bmp), "image/bmp"},
		{"text starting with BM", "BMW, Audi and a few other makers", ""},
		{"ico", "\x00\x00\x01\x00\x01\x00\x10\x10", "image/x-icon"},
		{"avif", "\x00\x00\x00\x1cftypavif\x00\x00\x00\x00avifmif1", "image/avif"},
		{"avif as compatible brand", "\x00\x00\x00\x1cftypmif1\x00\x00\x00\x00mif1avif", "image/avif"},
		{"mp4", "\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isommp42", ""},
		{"svg", "<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml"},
		{"svg cut off inside", "<svg viewBox='0 0 1 1'><path d='M0 0", "image/svg+xml"},
		{"svg with prolog", "\xef\xbb\xbf<?xml version='1.0' encoding='ISO-8859-1'?>\n<!-- a > b -->\n<!DOCTYPE svg PUBLIC 'x' 'y' [ <!ENTITY ns 'http://a'> ]>\n<svg:svg>", "image/svg+xml"},
		{"html with an svg inside", "<html><svg/></html>", ""},
		{"text that mentions svg", "use <svg> here", ""},
		{"pdf", "%PDF-1.7", ""},
		{"empty", "", ""},
	}
	for _, c := range cases {
		if got := imageType([]byte(c.data)); got != c.want {
			t.Errorf("%s: imageType = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestFilesLiveReadImage(t *testing.T) {
	s, _ := filesLiveSetup(t)
	small := pngBytes(t)
	large := append(pngBytes(t), bytes.Repeat([]byte("x"), 100_000)...)
	for name, want := range map[string][]byte{"/small.txt": small, "/large.png": large} {
		filesLiveWrite(t, s, name, string(want))
		got, err := s.ReadImage(filesLiveAlias, name)
		if err != nil {
			t.Fatalf("ReadImage(%s): %v", name, err)
		}
		if got.Mime != "image/png" || !bytes.Equal(got.Data, want) {
			t.Errorf("ReadImage(%s) = %s, %d bytes; want image/png, %d bytes", name, got.Mime, len(got.Data), len(want))
		}
	}

	filesLiveWrite(t, s, "/notes.png", "just text")
	if got, err := s.ReadImage(filesLiveAlias, "/notes.png"); err != nil || got.Mime != "" || got.Data != nil {
		t.Errorf("ReadImage(text) = %+v, %v; want nothing and no error", got, err)
	}
	if _, err := s.ReadImage(filesLiveAlias, "/missing.png"); err == nil {
		t.Error("ReadImage of a missing file succeeded")
	}
}

func TestReadImageSizeLimit(t *testing.T) {
	data := make([]byte, maxImageSize+1)
	copy(data, pngBytes(t))
	read := func(b []byte, size int64) (ImageFile, error) { return readImage(bytes.NewReader(b), size) }

	if got, err := read(data[:maxImageSize], maxImageSize); err != nil || len(got.Data) != maxImageSize {
		t.Errorf("at the limit = %d bytes, %v", len(got.Data), err)
	}
	if _, err := read(data, maxImageSize+1); !errors.Is(err, errImageTooBig) {
		t.Errorf("over the limit = %v, want errImageTooBig", err)
	}
	if _, err := read(data, maxImageSize); !errors.Is(err, errImageTooBig) {
		t.Errorf("grown past the limit since it was opened = %v, want errImageTooBig", err)
	}
	// Too large and no image: that it is no image is the more useful answer.
	if got, err := read(make([]byte, maxImageSize+1), maxImageSize+1); err != nil || got.Mime != "" {
		t.Errorf("large binary = %q, %v; want no type and no error", got.Mime, err)
	}
}
