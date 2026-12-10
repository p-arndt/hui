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
# What the updater downloads: hui_<version>_<os>_<arch>.zip with the binary inside.
_DIST := "dist"
_ASSET := APP + "_" + _VERSION + "_" + os() + "_" + _ARCH

# Run the app with hot reload (Go rebuilds on save, Vite HMR for the frontend).
dev:
    wails3 dev -config ./build/config.yml -port {{VITE_PORT}}

# Build a production binary into bin/.
build: frontend _syso && _rm-syso
    go build -tags production -trimpath -buildvcs=false -ldflags="{{_LDFLAGS}}" -o {{_EXE}} .

# Build the release assets into dist/: the zipped binary and the checksums file.
[windows]
dist: build
    New-Item -ItemType Directory -Force {{_DIST}} | Out-Null
    Compress-Archive -Force -Path {{_EXE}} -DestinationPath {{_DIST}}/{{_ASSET}}.zip
    go run ./tools/checksums {{_DIST}} {{APP}}_{{_VERSION}}_checksums.txt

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

# Run the Go tests.
test:
    go test ./services/...

# Type-check the frontend.
check:
    pnpm -C frontend check

vet:
    go vet ./services/... .

fmt:
    gofmt -w services main.go

# Everything CI should run.
ci: vet test check build

# Retake the README screenshots, headless, against hop's demo SSH server (see scripts/screens.mjs).
screens: frontend
    node scripts/screens.mjs

# Regenerate the app icons from build/appicon.png.
icons:
    wails3 generate icons -input build/appicon.png -macfilename build/darwin/icons.icns -windowsfilename build/windows/icon.ico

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
