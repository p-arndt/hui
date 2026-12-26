// Package services is the boundary between the Go core (hop's pkg/*) and the Svelte frontend.
// Every exported method on a service is callable from TypeScript via generated bindings.
package services

import "github.com/wailsapp/wails/v3/pkg/application"

// Host is the frontend's view of a store.Host.
type Host struct {
	Alias        string   `json:"alias"`
	HostName     string   `json:"hostName"`
	User         string   `json:"user"`
	Port         int      `json:"port"`
	IdentityFile string   `json:"identityFile"`
	Group        string   `json:"group"`
	Description  string   `json:"description"`
	Tags         []string `json:"tags"`
	DefaultDir   string   `json:"defaultDir"`
	// StartupCommand is typed into every new shell after the cd into DefaultDir.
	StartupCommand string `json:"startupCommand"`
	ProxyCommand   string `json:"proxyCommand"`
	ProxyJump      string `json:"proxyJump"`
	// FolderProxyJump is the jump host the host's folder lends it (read-only, never saved from
	// here); it applies only when ProxyJump and ProxyCommand are both blank.
	FolderProxyJump string `json:"folderProxyJump"`
	Pinned          bool   `json:"pinned"`
	// PinOrder is the 1-based place among pinned hosts, 0 when unpinned.
	PinOrder int `json:"pinOrder"`
	// Order is the 1-based manual place within Group ("" = no folder).
	Order       int   `json:"order"`
	Visits      int   `json:"visits"`
	LastConnect int64 `json:"lastConnect"`
}

// ConnStatus values: "idle" | "connecting" | "connected" | "lost".
type ConnStatus string

const (
	StatusIdle       ConnStatus = "idle"
	StatusConnecting ConnStatus = "connecting"
	StatusConnected  ConnStatus = "connected"
	StatusLost       ConnStatus = "lost"
)

// ConnectResult is what Connect returns. Kind "ok" means connected; "hostkey" means the
// host key is unknown and the UI must ask the user, then call ConnectTrusting with Fingerprint.
type ConnectResult struct {
	Kind        string `json:"kind"` // "ok" | "hostkey"
	Hostname    string `json:"hostname"`
	Fingerprint string `json:"fingerprint"`
	KeyType     string `json:"keyType"`
}

// ShellData carries a chunk of shell output. Data is base64 so binary/partial UTF-8 survives JSON.
type ShellData struct {
	ID   string `json:"id"`
	Data string `json:"data"`
}

// ShellExit fires once when a shell channel ends.
type ShellExit struct {
	ID    string `json:"id"`
	Error string `json:"error"`
}

// ConnEvent fires on every connection status change of a host.
type ConnEvent struct {
	Alias  string     `json:"alias"`
	Status ConnStatus `json:"status"`
	Error  string     `json:"error"`
	// Shells and Tunnels are what a lost connection took down: the ids of the shells still running on
	// it, and the number of tunnels, counting those still to be brought back.
	Shells  []string `json:"shells"`
	Tunnels int      `json:"tunnels"`
}

// PromptQuestion is one question of an interactive auth round; Echo false = mask the input.
type PromptQuestion struct {
	Text string `json:"text"`
	Echo bool   `json:"echo"`
}

// AuthPrompt asks the user for passwords / OTP codes during a handshake.
// The UI must answer with SessionService.AnswerPrompt(ID, answers, cancel).
type AuthPrompt struct {
	ID          string           `json:"id"`
	Alias       string           `json:"alias"`
	Name        string           `json:"name"`
	Instruction string           `json:"instruction"`
	Questions   []PromptQuestion `json:"questions"`
	// User, Host and Jump name the hop that is asking (set by the SSH engine, not the server):
	// behind a ProxyJump the bastion authenticates first, and must not pose as Alias.
	User string `json:"user"`
	Host string `json:"host"`
	Jump bool   `json:"jump"`
	// Local is a question hui asks itself, the passphrase of a key on this machine; a server cannot set it.
	Local bool `json:"local"`
}

// FileEntry is one row of an SFTP directory listing.
type FileEntry struct {
	Name    string `json:"name"`
	IsDir   bool   `json:"isDir"`
	Size    int64  `json:"size"`
	Mode    string `json:"mode"`
	ModTime int64  `json:"modTime"`
}

// Forward is one port forward defined on a host (store.Forward). Kind "local" (-L) or "remote" (-R).
type Forward struct {
	ID         int64  `json:"id"`
	Kind       string `json:"kind"`
	BindHost   string `json:"bindHost"`
	BindPort   int    `json:"bindPort"`
	TargetHost string `json:"targetHost"`
	TargetPort int    `json:"targetPort"`
}

// TunnelInfo is a forward plus its live state on the host's current connection.
type TunnelInfo struct {
	Alias   string  `json:"alias"`
	Forward Forward `json:"forward"`
	Running bool    `json:"running"`
	// Listen is the actual listen address while running (e.g. "127.0.0.1:5433").
	Listen string `json:"listen"`
	Error  string `json:"error"`
}

// Transfer reports progress of an SFTP upload or download.
type Transfer struct {
	ID        string `json:"id"`
	Alias     string `json:"alias"`
	Direction string `json:"direction"` // "upload" | "download" | "copy"
	Name      string `json:"name"`
	Done      int64  `json:"done"`
	Total     int64  `json:"total"`
	Finished  bool   `json:"finished"`
	Error     string `json:"error"`
}

// Event names. Keep in sync with frontend/src/lib/events.ts.
const (
	EventShellData    = "shell:data"
	EventShellExit    = "shell:exit"
	EventConn         = "conn:status"
	EventAuthPrompt   = "auth:prompt"
	EventTunnel       = "tunnel:status"
	EventTransfer     = "transfer:progress"
	EventFilesDropped = "files:dropped"
	EventKeybindings  = "keybindings:changed"
	EventSettings     = "settings:changed"
	EventDesktopOpen  = "desktop:open"
	EventDesktopShown = "desktop:shown"
	EventPickerShown  = "picker:shown"
	EventWake         = "system:wake"
	// Between the picker's window and the main one; Go only passes them on.
	EventPickerAsk  = "picker:ask"
	EventPickerData = "picker:data"
)

func init() {
	application.RegisterEvent[ShellData](EventShellData)
	application.RegisterEvent[ShellExit](EventShellExit)
	application.RegisterEvent[ConnEvent](EventConn)
	application.RegisterEvent[AuthPrompt](EventAuthPrompt)
	application.RegisterEvent[TunnelInfo](EventTunnel)
	application.RegisterEvent[Transfer](EventTransfer)
	application.RegisterEvent[FilesDropped](EventFilesDropped)
	application.RegisterEvent[KeybindingsFile](EventKeybindings)
	application.RegisterEvent[SettingsFile](EventSettings)
	application.RegisterEvent[OpenRequest](EventDesktopOpen)
	application.RegisterEvent[bool](EventDesktopShown)
	application.RegisterEvent[bool](EventPickerShown)
	application.RegisterEvent[bool](EventWake)
	application.RegisterEvent[bool](EventPickerAsk)
	application.RegisterEvent[any](EventPickerData)
}
