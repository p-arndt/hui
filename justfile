# hui — hop with a window (Wails 3 + Svelte)
#
# Install `just`:  winget install Casey.Just   (or  brew install just)
# List recipes:    just
#
# Shared recipes live in .just/, synced from github.com/p-arndt/just-common
# (`just sync-common`). This file only holds what is specific to hui. Wails'
# own Taskfiles are gone: `wails3 dev` reads build/config.yml, whose commands
# call back into the _dev-* recipes below.

import '.just/common.just'
import '.just/release.just'

APP := "hui"
VITE_PORT := env("WAILS_VITE_PORT", "9245")

_EXE := "bin/" + APP + if os_family() == "windows" { ".exe" } else { "" }
_ARCH := if arch() == "aarch64" { "arm64" } else { "amd64" }
_VERSION := trim(read("VERSION"))
_BUILDINFO := "hui/internal/buildinfo"
_LDFLAGS := "-w -s -X " + _BUILDINFO + ".Version=" + _VERSION + " -X " + _BUILDINFO + ".Date=" + datetime_utc("%Y-%m-%dT%H:%M:%SZ") + if os_family() == "windows" { " -H windowsgui" } else { "" }
# What the updater downloads: hui_<version>_<goos>_<arch>.zip (Windows) or .tar.gz
# (macOS with hui.app inside, Linux) holding the binary. The name uses Go's GOOS, not just's os().
_DIST := "dist"
_GOOS := if os() == "macos" { "darwin" } else { os() }
_ASSET := APP + "_" + _VERSION + "_" + _GOOS + "_" + _ARCH
_BUNDLE := "bin/" + APP + ".app"

# Go 1.27 needs macOS 13. Without these, cgo builds for the build machine's own macOS
# and the app refuses to start on anything older. Flags rather than
# MACOSX_DEPLOYMENT_TARGET because they are part of Go's build cache key. Empty (Go's
# defaults) elsewhere.
_MACOS_MIN := "-mmacosx-version-min=13.0"
export CGO_CFLAGS := if os() == "macos" { "-O2 -g " + _MACOS_MIN } else { env("CGO_CFLAGS", "") }
export CGO_LDFLAGS := if os() == "macos" { _MACOS_MIN } else { env("CGO_LDFLAGS", "") }

# Run the app with hot reload (Go rebuilds on save, Vite HMR for the frontend).
dev:
    wails3 dev -config ./build/config.yml -port {{VITE_PORT}}

# Build a production binary into bin/.
build: frontend _syso && _rm-syso
    go build -tags production -trimpath -buildvcs=false -ldflags="{{_LDFLAGS}}" -o {{_EXE}} .

# Build the release archive for this platform into dist/ (then `just checksums`).
[windows]
dist: build
    New-Item -ItemType Directory -Force {{_DIST}} | Out-Null
    Compress-Archive -Force -Path {{_EXE}} -DestinationPath {{_DIST}}/{{_ASSET}}.zip

# Build the release archive for this platform into dist/ (then `just checksums`).
[macos]
dist: app
    mkdir -p {{_DIST}}
    tar --no-mac-metadata -czf {{_DIST}}/{{_ASSET}}.tar.gz -C bin {{APP}}.app

# Build the release archive for this platform into dist/ (then `just checksums`).
[linux]
dist: build
    mkdir -p {{_DIST}}
    cp build/linux/desktop bin/{{APP}}.desktop
    cp assets/icon.png bin/{{APP}}.png
    tar --owner=0 --group=0 -czf {{_DIST}}/{{_ASSET}}.tar.gz -C bin {{APP}} {{APP}}.desktop {{APP}}.png

# Write the checksums file over every archive in dist/; CI runs it once all platforms are in.
checksums:
    go run ./tools/checksums {{_DIST}} {{APP}}_{{_VERSION}}_checksums.txt

# Wrap the build into bin/hui.app, ad-hoc signed.
[macos]
app: build
    rm -rf {{_BUNDLE}}
    mkdir -p {{_BUNDLE}}/Contents/MacOS {{_BUNDLE}}/Contents/Resources
    cp {{_EXE}} {{_BUNDLE}}/Contents/MacOS/{{APP}}
    cp build/darwin/Info.plist {{_BUNDLE}}/Contents/Info.plist
    cp build/darwin/icons.icns {{_BUNDLE}}/Contents/Resources/
    plutil -replace CFBundleShortVersionString -string {{_VERSION}} {{_BUNDLE}}/Contents/Info.plist
    plutil -replace CFBundleVersion -string {{_VERSION}} {{_BUNDLE}}/Contents/Info.plist
    codesign --force --sign - {{_BUNDLE}}

# Build hui.app and install it into /Applications.
[macos]
install: app
    rm -rf /Applications/{{APP}}.app
    cp -R {{_BUNDLE}} /Applications/

# Run the last build.
run:
    ./{{_EXE}}

# Install frontend dependencies.
deps:
    pnpm -C frontend install

# Regenerate the TypeScript bindings from the Go services.
bindings:
    wails3 generate bindings -clean=true -ts -d frontend/bindings

# Build the frontend into frontend/dist.
frontend: deps bindings
    pnpm -C frontend build

# Run the Go and frontend tests.
test:
    go test ./services/...
    pnpm -C frontend test

# Type-check the frontend.
check:
    pnpm -C frontend check

vet:
    go vet ./services/... .

# Lint the Go code (golangci-lint, settings in .golangci.yml).
lint:
    golangci-lint run ./...

fmt:
    gofmt -w services main.go

# Everything CI should run.
ci: vet lint test check build

# Retake the README screenshots, headless, against hop's demo SSH server (see scripts/screens.mjs).
screens: frontend
    node scripts/screens.mjs

# Run the website (website/) with hot reload.
site:
    pnpm -C website install
    pnpm -C website dev

# Build the website into website/dist, as the Website workflow does.
site-build:
    pnpm -C website install
    pnpm -C website build

# Retake the website's pictures of hui and copy its backdrops: `just site-screens [backdrop…]`.
site-screens *backdrops: frontend
    node scripts/site-screens.mjs {{backdrops}}

# Regenerate the app icons: Windows from build/appicon.png, macOS from
# build/darwin/appicon.png, the same art inset to Apple's 824 px grid on a 1024 canvas
# (edge to edge it looks oversized in the Dock). Each call writes both formats by
# default, so the one it shouldn't touch goes to bin/.
[doc('Regenerate the app icons for Windows and macOS.')]
icons:
    wails3 generate icons -input build/appicon.png -windowsfilename build/windows/icon.ico -macfilename bin/unused.icns
    wails3 generate icons -input build/darwin/appicon.png -macfilename build/darwin/icons.icns -windowsfilename bin/unused.ico

[windows]
clean:
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue bin, frontend/dist, *.syso

[unix]
clean:
    rm -rf bin frontend/dist *.syso

# Windows resources (icon, manifest, version info) are linked in from a .syso file.
[windows]
_syso:
    wails3 generate syso -arch {{_ARCH}} -icon build/windows/icon.ico -manifest build/windows/wails.exe.manifest -info build/windows/info.json -out wails_windows_{{_ARCH}}.syso

[unix]
_syso:

# The .syso only has to exist while `go build` runs; it is not left lying around in the repo.
[windows]
_rm-syso:
    Remove-Item -ErrorAction SilentlyContinue wails_windows_*.syso

[unix]
_rm-syso:
    rm -f wails_windows_*.syso

# --- called by `wails3 dev` (build/config.yml) ---

_dev-build: bindings _syso && _rm-syso
    pnpm -C frontend build:dev
    go build -buildvcs=false -gcflags=all=-l -o {{_EXE}} .

_dev-frontend: deps
    pnpm -C frontend dev --port {{VITE_PORT}} --strictPort

_dev-run:
    ./{{_EXE}}
