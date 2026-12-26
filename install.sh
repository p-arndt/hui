#!/bin/sh
# Installs the latest hui release on macOS (Apple silicon) or Linux (x86-64):
#
#   curl -fsSL https://raw.githubusercontent.com/p-arndt/hui/main/install.sh | sh
#
# On macOS a download through curl carries no quarantine flag, so Gatekeeper doesn't block the
# ad-hoc signed app the way it does for one downloaded in a browser. Run it again to
# reinstall; updates otherwise come through the app itself.
set -eu

repo=p-arndt/hui

case "$(uname -s)" in
Darwin)
	if [ "$(uname -m)" != arm64 ]; then
		echo "hui for macOS is built for Apple silicon only; build it from source on an Intel Mac." >&2
		exit 1
	fi
	platform=darwin_arm64
	;;
Linux)
	if [ "$(uname -m)" != x86_64 ]; then
		echo "hui for Linux is built for x86-64 only; build it from source on other machines." >&2
		exit 1
	fi
	platform=linux_amd64
	;;
*)
	echo "install.sh is for macOS and Linux. On Windows, run in PowerShell: irm https://raw.githubusercontent.com/$repo/main/install.ps1 | iex" >&2
	exit 1
	;;
esac

# macOS ships shasum, Linux coreutils' sha256sum.
sha256() {
	if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}

# The latest-release page redirects to .../tag/vX.Y.Z; reading that needs no API token
# and has no API rate limit.
tag=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$repo/releases/latest")
tag=${tag##*/}
version=${tag#v}
asset="hui_${version}_${platform}.tar.gz"
base="https://github.com/$repo/releases/download/$tag"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "Downloading hui $version"
curl -fsSL -o "$tmp/$asset" "$base/$asset"
curl -fsSL -o "$tmp/checksums.txt" "$base/hui_${version}_checksums.txt"
(cd "$tmp" && grep "  $asset\$" checksums.txt | sha256 -c - >/dev/null) || {
	echo "Checksum mismatch for $asset; nothing installed." >&2
	exit 1
}
tar -xzf "$tmp/$asset" -C "$tmp"

if [ "$platform" = linux_amd64 ]; then
	# Per user, so the updater can replace the binary without root.
	bin="$HOME/.local/bin"
	data="${XDG_DATA_HOME:-$HOME/.local/share}"
	icons="$data/icons/hicolor/256x256/apps"
	mkdir -p "$bin" "$data/applications" "$icons"
	# mv replaces a running hui; writing into its file would fail with "text file busy".
	mv -f "$tmp/hui" "$bin/hui"
	mv -f "$tmp/hui.png" "$icons/hui.png"
	# The absolute path, because a desktop session often lacks ~/.local/bin in its PATH.
	sed "s|^Exec=.*|Exec=\"$bin/hui\"|" "$tmp/hui.desktop" >"$data/applications/hui.desktop"

	echo "Installed hui $version to $bin/hui"
	if ldd "$bin/hui" | grep -q "not found"; then
		echo "hui needs GTK 4 and WebKitGTK 6.0, which are missing here. Install them with:" >&2
		echo "  Debian 13+, Ubuntu 24.04+:  sudo apt install libgtk-4-1 libwebkitgtk-6.0-4" >&2
		echo "  Fedora:                     sudo dnf install gtk4 webkitgtk6.0" >&2
		echo "  Arch:                       sudo pacman -S gtk4 webkitgtk-6.0" >&2
	fi
	exit 0
fi

# The updater replaces the binary inside the bundle, so it has to stay writable for the
# user: /Applications for an admin, ~/Applications otherwise.
dest=/Applications
[ -w "$dest" ] || dest="$HOME/Applications"
mkdir -p "$dest"
rm -rf "$dest/hui.app"
mv "$tmp/hui.app" "$dest/hui.app"

echo "Installed hui $version to $dest/hui.app"
open "$dest/hui.app"
