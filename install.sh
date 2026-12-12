#!/bin/sh
# Installs the latest hui release on macOS (Apple silicon):
#
#   curl -fsSL https://raw.githubusercontent.com/p-arndt/hui/main/install.sh | sh
#
# A download through curl carries no quarantine flag, so Gatekeeper doesn't block the
# ad-hoc signed app the way it does for one downloaded in a browser. Run it again to
# reinstall; updates otherwise come through the app itself.
set -eu

repo=p-arndt/hui

if [ "$(uname -s)" != Darwin ]; then
	echo "install.sh is for macOS. On Windows, download the zip from https://github.com/$repo/releases/latest" >&2
	exit 1
fi
if [ "$(uname -m)" != arm64 ]; then
	echo "hui for macOS is built for Apple silicon only; build it from source on an Intel Mac." >&2
	exit 1
fi

# The latest-release page redirects to .../tag/vX.Y.Z; reading that needs no API token
# and has no API rate limit.
tag=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$repo/releases/latest")
tag=${tag##*/}
version=${tag#v}
asset="hui_${version}_darwin_arm64.tar.gz"
base="https://github.com/$repo/releases/download/$tag"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "Downloading hui $version"
curl -fsSL -o "$tmp/$asset" "$base/$asset"
curl -fsSL -o "$tmp/checksums.txt" "$base/hui_${version}_checksums.txt"
(cd "$tmp" && grep "  $asset\$" checksums.txt | shasum -a 256 -c -s -) || {
	echo "Checksum mismatch for $asset; nothing installed." >&2
	exit 1
}
tar -xzf "$tmp/$asset" -C "$tmp"

# The updater replaces the binary inside the bundle, so it has to stay writable for the
# user: /Applications for an admin, ~/Applications otherwise.
dest=/Applications
[ -w "$dest" ] || dest="$HOME/Applications"
mkdir -p "$dest"
rm -rf "$dest/hui.app"
mv "$tmp/hui.app" "$dest/hui.app"

echo "Installed hui $version to $dest/hui.app"
open "$dest/hui.app"
