// Typed wrappers around the Go -> frontend events declared in services/types.go.
import { Events } from "@wailsio/runtime";
import type {
  AgentActivity,
  AgentRequest,
  AgentState,
  AuthPrompt,
  ConnEvent,
  FilesDropped,
  KeybindingsFile,
  ShellData,
  ShellExit,
  Transfer,
  TunnelInfo,
} from "$bindings/hui/services/models";

export const EV = {
  shellData: "shell:data",
  shellExit: "shell:exit",
  conn: "conn:status",
  authPrompt: "auth:prompt",
  tunnel: "tunnel:status",
  transfer: "transfer:progress",
  filesDropped: "files:dropped",
  keybindings: "keybindings:changed",
  agentRequest: "agent:request",
  agentRequestDone: "agent:request:done",
  agentState: "agent:state",
  agentActivity: "agent:activity",
} as const;

/** services.AgentRequestDone; not in the generated models, no method returns it. */
export interface AgentRequestDone {
  id: string;
  /** "allowed" | "declined" | "timeout" | "removed" */
  outcome: string;
}

type Unsub = () => void;

export function onShellData(fn: (e: ShellData) => void): Unsub {
  return Events.On(EV.shellData, (ev: { data: ShellData }) => fn(ev.data));
}
export function onShellExit(fn: (e: ShellExit) => void): Unsub {
  return Events.On(EV.shellExit, (ev: { data: ShellExit }) => fn(ev.data));
}
export function onConn(fn: (e: ConnEvent) => void): Unsub {
  return Events.On(EV.conn, (ev: { data: ConnEvent }) => fn(ev.data));
}
export function onAuthPrompt(fn: (e: AuthPrompt) => void): Unsub {
  return Events.On(EV.authPrompt, (ev: { data: AuthPrompt }) => fn(ev.data));
}

export function onTunnel(fn: (e: TunnelInfo) => void): Unsub {
  return Events.On(EV.tunnel, (ev: { data: TunnelInfo }) => fn(ev.data));
}
export function onTransfer(fn: (e: Transfer) => void): Unsub {
  return Events.On(EV.transfer, (ev: { data: Transfer }) => fn(ev.data));
}
/** Local files dropped from the OS onto a data-file-drop-target element. */
export function onFilesDropped(fn: (e: FilesDropped) => void): Unsub {
  return Events.On(EV.filesDropped, (ev: { data: FilesDropped }) => fn(ev.data));
}

/** Decode a base64 shell:data payload to bytes for xterm.write(Uint8Array). */
export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** keybindings.json was edited outside hui. */
export function onKeybindings(fn: (e: KeybindingsFile) => void): Unsub {
  return Events.On(EV.keybindings, (ev: { data: KeybindingsFile }) => fn(ev.data));
}

/** A new approval request from an agent. */
export function onAgentRequest(fn: (e: AgentRequest) => void): Unsub {
  return Events.On(EV.agentRequest, (ev: { data: AgentRequest }) => fn(ev.data));
}
/** A request was settled (answered, timed out, or its client went away). */
export function onAgentRequestDone(fn: (e: AgentRequestDone) => void): Unsub {
  return Events.On(EV.agentRequestDone, (ev: { data: AgentRequestDone }) => fn(ev.data));
}
export function onAgentState(fn: (e: AgentState) => void): Unsub {
  return Events.On(EV.agentState, (ev: { data: AgentState }) => fn(ev.data));
}
/** One finished (or refused) agent tool call. */
export function onAgentActivity(fn: (e: AgentActivity) => void): Unsub {
  return Events.On(EV.agentActivity, (ev: { data: AgentActivity }) => fn(ev.data));
}
