// Package release describes how hui is published on GitHub, shared by the in-app
// updater (services.UpdateService) and the signing tool the release workflow runs
// (tools/sign).
package release

import (
	"github.com/p-arndt/selfupdate"
	"github.com/p-arndt/selfupdate/verify"
)

const (
	Owner = "p-arndt"
	Repo  = "hui"
)

// Verifier checks the Ed25519 signature over a release's checksums file.
//
// Keys is a list so the key can be rotated: add the successor, ship releases signed
// by it while both are trusted, drop the old key once users have upgraded. Replacing
// the only key at once would make every installed hui reject every new release.
// Domain is part of every signature; never change it.
var Verifier = &verify.Ed25519{
	Keys:   []string{"oW1xR7zlsnxxoNTbvCIf/KMgu079gLQSLheZ4jzvSnA"},
	Domain: "hui release checksums v1",
}

// Config is the updater configuration: assets hui_<version>_<os>_<arch>.zip holding
// hui.exe, next to hui_<version>_checksums.txt and its .sig.
func Config() selfupdate.Config {
	return selfupdate.Config{Owner: Owner, Repo: Repo, Verifier: Verifier}
}
