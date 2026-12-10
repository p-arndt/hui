// Package buildinfo carries what the release build stamps in through -ldflags.
package buildinfo

// Set with -ldflags "-X hui/internal/buildinfo.Version=1.2.3 …". A plain `go build`
// or `wails3 dev` leaves "dev", which the updater never replaces.
var (
	Version = "dev"
	Commit  = ""
	Date    = ""
)
