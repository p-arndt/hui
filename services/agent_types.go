package services

// SPIKE: agent interface (MCP). Contract between the Go backend and the Svelte frontend.
// Spec draft: .spike-spec/features/mcp.md, appr.md, aud.md, shared/roles.md.

// Agent access levels per host or folder.
const (
	LevelOff     = "off"
	LevelRead    = "read"
	LevelAsk     = "ask"
	LevelTrusted = "trusted" // spike: behaves like ask (no remembered commands yet)
)

// Request kinds: what the agent waits for the user to allow.
const (
	RequestClient    = "client"    // a new MCP client wants to connect
	RequestConnect   = "connect"   // connect a host that is not connected
	RequestCommand   = "command"   // run_command
	RequestSensitive = "sensitive" // read_file / tail_file on a sensitive path
)

// Request outcomes, sent with EventAgentRequestDone and recorded as decisions.
const (
	OutcomeAllowed  = "allowed"
	OutcomeDeclined = "declined"
	OutcomeTimeout  = "timeout"
	OutcomeRemoved  = "removed" // client went away or kill switch
)

// Events emitted to the frontend.
const (
	EventAgentRequest     = "agent:request"      // AgentRequest: a new request to show
	EventAgentRequestDone = "agent:request:done" // AgentRequestDone: remove the card
	EventAgentState       = "agent:state"        // AgentState: whenever anything in it changes
	EventAgentActivity    = "agent:activity"     // AgentActivity: one finished tool call
)

// AgentSettings is what Settings > Agent shows and edits.
type AgentSettings struct {
	Enabled bool `json:"enabled"`
	// ApprovalTimeoutSec: unanswered requests count as declined after this.
	ApprovalTimeoutSec int `json:"approvalTimeoutSec"`
	// HostLevels: alias -> level. A missing alias inherits its folder's level.
	HostLevels map[string]string `json:"hostLevels"`
	// FolderLevels: folder name -> level. A missing folder is "off".
	FolderLevels map[string]string `json:"folderLevels"`
	// ConfigLine is the command an MCP client must run, e.g. `"C:\...\hui.exe" mcp`.
	ConfigLine string `json:"configLine"`
}

// AgentRequest is one open request for approval.
type AgentRequest struct {
	ID         string `json:"id"`
	Kind       string `json:"kind"` // Request* constant
	ClientID   string `json:"clientId"`
	ClientName string `json:"clientName"` // "<name> #<n>", or the reported name for RequestClient
	Alias      string `json:"alias"`      // "" for RequestClient
	Command    string `json:"command"`    // RequestCommand: the full command
	Path       string `json:"path"`       // RequestSensitive: the resolved path
	Tool       string `json:"tool"`       // the tool that asked, e.g. "run_command"
	Reason     string `json:"reason"`     // what the agent says it needs this for
	CreatedAt  int64  `json:"createdAt"`  // unix ms
	ExpiresAt  int64  `json:"expiresAt"`  // unix ms
}

// AgentRequestDone tells the frontend a request is settled.
type AgentRequestDone struct {
	ID      string `json:"id"`
	Outcome string `json:"outcome"` // Outcome* constant
}

// AgentClient is one allowed MCP client connection.
type AgentClient struct {
	ID          string `json:"id"`
	Name        string `json:"name"` // "<client name> #<n>"
	ConnectedAt int64  `json:"connectedAt"`
}

// AgentState is everything the status bar and the sidebar marks need.
type AgentState struct {
	Enabled     bool          `json:"enabled"`
	Clients     []AgentClient `json:"clients"`
	Pending     int           `json:"pending"`
	ActiveHosts []string      `json:"activeHosts"` // a tool runs there right now
	UsedHosts   []string      `json:"usedHosts"`   // used by a connected client since it connected
}

// AgentActivity is one finished (or refused) tool call. Never contains output.
type AgentActivity struct {
	Time        int64  `json:"time"` // unix ms
	ClientName  string `json:"clientName"`
	Alias       string `json:"alias"`
	Tool        string `json:"tool"`
	Detail      string `json:"detail"`   // command, path or parameters, short
	Decision    string `json:"decision"` // "auto" | Outcome* | "aborted" | "error"
	ExitCode    int    `json:"exitCode"` // -1 if not a command
	DurationMs  int64  `json:"durationMs"`
	OutputBytes int    `json:"outputBytes"`
	Error       string `json:"error"`
	// Summary is the first line of a failed command's error output (or output), so the user
	// sees why it failed. Shown live and kept in memory only: never written to the log file.
	Summary string `json:"summary,omitempty"`
}
