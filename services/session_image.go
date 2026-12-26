package services

import (
	"bytes"
	"encoding/binary"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
)

const maxImageSize = 20 * 1024 * 1024

var errImageTooBig = errors.New("image is larger than 20 MiB")

// ImageFile is an image read for preview. Mime is empty, and Data with it, when the file is not
// an image a webview knows.
type ImageFile struct {
	Mime string `json:"mime"`
	Data []byte `json:"data"`
}

// ReadImage returns a remote image of at most 20 MiB for preview. What counts is the content, not
// the file name. An SVG is a document that can carry scripts: show it through an <img> only.
func (s *SessionService) ReadImage(alias, path string) (ImageFile, error) {
	sc, err := s.sftpFor(alias)
	if err != nil {
		return ImageFile{}, err
	}
	src, size, err := sc.Open(path)
	if err != nil {
		return ImageFile{}, fmt.Errorf("read %s: %w", path, err)
	}
	defer src.Close()
	img, err := readImage(src, size)
	if err != nil && err != errImageTooBig {
		err = fmt.Errorf("read %s: %w", path, err)
	}
	return img, err
}

// readImage reads an image of about size bytes from src; see ReadImage.
func readImage(src io.Reader, size int64) (ImageFile, error) {
	// The first bytes decide, so a large file that is no image is not fetched for nothing.
	head := make([]byte, 8192)
	n, err := readFull(src, head)
	if err != nil {
		return ImageFile{}, err
	}
	head = head[:n]
	mime := imageType(head)
	if mime == "" {
		return ImageFile{}, nil
	}
	if size > maxImageSize {
		return ImageFile{}, errImageTooBig
	}
	// One buffer of the full size lets SFTP request many blocks at once. The spare byte shows
	// whether the file has grown past the limit since it was opened.
	data := make([]byte, max(size, int64(n))+1)
	copy(data, head)
	if n == cap(head) {
		m, err := readFull(src, data[n:])
		if err != nil {
			return ImageFile{}, err
		}
		n += m
	}
	if n > maxImageSize {
		return ImageFile{}, errImageTooBig
	}
	return ImageFile{Mime: mime, Data: data[:n]}, nil
}

// readFull fills buf as far as r goes. Reaching the end early is not an error.
func readFull(r io.Reader, buf []byte) (int, error) {
	n, err := io.ReadFull(r, buf)
	if err == io.EOF || err == io.ErrUnexpectedEOF {
		err = nil
	}
	return n, err
}

// imageType returns the MIME type of the image that starts with head, or "".
func imageType(head []byte) string {
	switch {
	case isAVIF(head):
		return "image/avif"
	case isSVG(head):
		return "image/svg+xml"
	}
	switch t := http.DetectContentType(head); t {
	case "image/png", "image/jpeg", "image/gif", "image/webp", "image/x-icon":
		return t
	case "image/bmp":
		// "BM" alone also starts plenty of text files; the size of the header that follows does not.
		if len(head) >= 18 {
			switch binary.LittleEndian.Uint32(head[14:]) {
			case 12, 16, 40, 52, 56, 64, 108, 124:
				return t
			}
		}
	}
	return ""
}

// isAVIF reports whether head is an ISO media file with an AVIF brand, major or compatible.
func isAVIF(head []byte) bool {
	if len(head) < 16 || string(head[4:8]) != "ftyp" {
		return false
	}
	end := min(int64(binary.BigEndian.Uint32(head)), int64(len(head)))
	for i := int64(8); i+4 <= end; i += 4 {
		if b := string(head[i : i+4]); b == "avif" || b == "avis" {
			return true
		}
	}
	return false
}

// isSVG reports whether the first element of head is <svg>, after whatever XML allows before it.
func isSVG(head []byte) bool {
	d := xml.NewDecoder(bytes.NewReader(bytes.TrimPrefix(head, []byte("\xef\xbb\xbf"))))
	d.Strict = false
	// Only names matter here, and those are ASCII in every encoding that gets this far.
	d.CharsetReader = func(_ string, r io.Reader) (io.Reader, error) { return r, nil }
	for {
		tok, err := d.RawToken()
		if err != nil {
			return false
		}
		switch t := tok.(type) {
		case xml.StartElement:
			return t.Name.Local == "svg"
		case xml.CharData:
			if strings.TrimSpace(string(t)) != "" {
				return false
			}
		}
	}
}
