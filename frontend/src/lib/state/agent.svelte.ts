// SPIKE: the agent interface (MCP). One store for settings, open approval requests, the live
// state (clients, busy hosts) and the activity log. Every backend call is guarded: while the Go
// side is missing or failing, the UI shows nothing rather than something broken.
import { toast } from "svelte-sonner";
import {
  AgentService,
  type AgentActivity,
  type AgentRequest,
  type AgentSettings,
  type AgentState,
} from "$bindings/hui/services/index";
import { onAgentActivity, onAgentRequest, onAgentRequestDone, onAgentState } from "$lib/events";
import { errMsg, ws } from "$lib/state/workspace.svelte";

export type AgentLevel = "off" | "read" | "ask" | "trusted";

/** Every level with what it lets an agent do (spec: shared/roles.md). */
export const AGENT_LEVELS: { value: AgentLevel; label: string; hint: string }[] = [
  { value: "off", label: "Off", hint: "The host does not exist for the agent." },
  { value: "read", label: "Read", hint: "The agent may look, but not change anything." },
  { value: "ask", label: "Ask", hint: "Like read; changes and commands need your approval." },
  { value: "trusted", label: "Trusted", hint: "Like ask; later, remembered commands run without asking. For now the same as ask." },
];

export const levelLabel = (l: string | undefined): string =>
  AGENT_LEVELS.find((x) => x.value === l)?.label ?? "Off";

const ACTIVITY_CAP = 500;
export const TIMEOUT_MIN = 30;
export const TIMEOUT_MAX = 1800;

class Agent {
  settings = $state<AgentSettings | null>(null);
  state = $state<AgentState | null>(null);
  /** Open requests, oldest first. */
  requests = $state<AgentRequest[]>([]);
  /** Recorded tool calls, newest first. */
  activity = $state<AgentActivity[]>([]);
  /** alias -> level that applies to it. */
  effective = $state<Record<string, string>>({});
  activityOpen = $state(false);
  /** Settings opens at this section next time (consumed by the dialog). */
  settingsSection = $state<string | null>(null);

  get enabled(): boolean {
    return this.state?.enabled ?? this.settings?.enabled ?? false;
  }

  get clientCount(): number {
    return this.state?.clients?.length ?? 0;
  }

  get pending(): number {
    return Math.max(this.state?.pending ?? 0, this.requests.length);
  }

  isActive(alias: string): boolean {
    return this.state?.activeHosts?.includes(alias) ?? false;
  }

  isUsed(alias: string): boolean {
    return this.state?.usedHosts?.includes(alias) ?? false;
  }

  /** Loads everything and follows the events. Returns the cleanup. */
  start(): () => void {
    const offs = [
      onAgentRequest((r) => this.addRequest(r)),
      onAgentRequestDone((d) => this.dropRequest(d.id)),
      onAgentState((s) => {
        this.state = s;
        if (this.settings && this.settings.enabled !== s.enabled) this.settings = { ...this.settings, enabled: s.enabled };
      }),
      onAgentActivity((a) => {
        this.activity = [a, ...this.activity].slice(0, ACTIVITY_CAP);
        this.reportOutcome(a);
      }),
    ];
    void this.load();
    return () => offs.forEach((off) => off());
  }

  async load(): Promise<void> {
    await Promise.all([
      this.loadSettings(),
      this.quiet(async () => (this.state = await AgentService.State())),
      this.quiet(async () => {
        const list = (await AgentService.Pending()) ?? [];
        // Events may have arrived first; keep those, add the rest.
        for (const r of list) this.addRequest(r);
      }),
      this.loadEffective(),
      this.loadActivity(),
    ]);
  }

  async loadSettings(): Promise<void> {
    await this.quiet(async () => (this.settings = await AgentService.Settings()));
  }

  async loadEffective(): Promise<void> {
    await this.quiet(async () => {
      const m = (await AgentService.EffectiveLevels()) ?? {};
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(m)) if (v) out[k] = v;
      this.effective = out;
    });
  }

  async loadActivity(): Promise<void> {
    await this.quiet(async () => {
      const list = (await AgentService.Activity()) ?? [];
      this.activity = [...list].sort((a, b) => b.time - a.time).slice(0, ACTIVITY_CAP);
    });
  }

  private addRequest(r: AgentRequest): void {
    if (this.requests.some((x) => x.id === r.id)) return;
    this.requests = [...this.requests, r].sort((a, b) => a.createdAt - b.createdAt);
  }

  private dropRequest(id: string): void {
    this.requests = this.requests.filter((r) => r.id !== id);
  }

  /**
   * Tells the user how a command they allowed ended: they approved it, so they want to know
   * whether it worked. Read-only tools stay quiet. (OS notifications for new requests while hui
   * is in the background come from the Go side.)
   */
  private reportOutcome(a: AgentActivity): void {
    if (a.tool !== "run_command") return;
    const where = `${a.alias}: ${a.detail}`;
    if (a.decision === "timeout") {
      toast.warning("Agent request timed out", { description: where });
      return;
    }
    if (a.decision === "declined") return; // the user did that themselves
    if (!a.error && a.exitCode === 0) {
      toast.success("Agent command done", { description: where });
      return;
    }
    const why = a.summary || a.error || (a.exitCode > 0 ? `exit ${a.exitCode}` : "failed");
    toast.error(`Agent command failed${a.exitCode > 0 ? ` (exit ${a.exitCode})` : ""}`, {
      description: `${where}\n${why}`,
      duration: 10000,
    });
  }

  /** Settles a request. The card goes when the call succeeds. */
  async answer(id: string, allow: boolean, note = ""): Promise<boolean> {
    try {
      await AgentService.Answer(id, allow, note.trim());
      this.dropRequest(id);
      return true;
    } catch (e) {
      toast.error(allow ? "Could not allow the request" : "Could not decline the request", { description: errMsg(e) });
      return false;
    }
  }

  async kill(): Promise<void> {
    try {
      await AgentService.Kill();
      this.requests = [];
      toast.success("Agent interface off", { description: "Every client was disconnected and every request declined." });
    } catch (e) {
      toast.error("Kill switch failed", { description: errMsg(e) });
    }
    await Promise.all([this.loadSettings(), this.quiet(async () => (this.state = await AgentService.State()))]);
  }

  async setEnabled(on: boolean): Promise<void> {
    await this.call("Could not change the agent interface", () => AgentService.SetEnabled(on));
    await Promise.all([this.loadSettings(), this.quiet(async () => (this.state = await AgentService.State()))]);
  }

  async setApprovalTimeout(sec: number): Promise<void> {
    const v = Math.min(TIMEOUT_MAX, Math.max(TIMEOUT_MIN, Math.round(sec)));
    await this.call("Could not set the approval timeout", () => AgentService.SetApprovalTimeout(v));
    await this.loadSettings();
  }

  async setFolderLevel(folder: string, level: string): Promise<void> {
    await this.call("Could not set the folder's level", () => AgentService.SetFolderLevel(folder, level));
    await Promise.all([this.loadSettings(), this.loadEffective()]);
  }

  /** level "" removes the host's own level, so it inherits its folder's. */
  async setHostLevel(alias: string, level: string): Promise<void> {
    await this.call("Could not set the host's level", () => AgentService.SetHostLevel(alias, level));
    await Promise.all([this.loadSettings(), this.loadEffective()]);
  }

  async disconnect(id: string): Promise<void> {
    await this.call("Could not disconnect the client", () => AgentService.DisconnectClient(id));
  }

  async openLog(): Promise<void> {
    await this.call("Could not open the activity log", () => AgentService.OpenActivityLog());
  }

  openSettings(): void {
    this.settingsSection = "agent";
    ws.settingsOpen = true;
  }

  private async call(what: string, fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (e) {
      toast.error(what, { description: errMsg(e) });
    }
  }

  /** Loads that may fail while the backend is missing: no toast, the UI just stays empty. */
  private async quiet(fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (e) {
      console.debug("agent:", errMsg(e));
    }
  }
}

/** The card's heading for a request. */
export function requestTitle(r: AgentRequest): string {
  switch (r.kind) {
    case "client":
      return `${r.clientName || "A client"} wants to connect`;
    case "connect":
      return `Connect ${r.alias}?`;
    case "command":
      return `Run on ${r.alias}`;
    case "sensitive":
      return `Read sensitive file on ${r.alias}`;
    default:
      return `${r.tool || "Request"} on ${r.alias}`;
  }
}

/** Characters that hide what a command does: C0 controls, DEL, zero-width and bidi marks, BOM. */
const HIDDEN = /[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/;
const NAMED: Record<string, string> = { "\n": "\\n", "\r": "\\r", "\t": "\\t", "\u001b": "ESC", "\u0000": "NUL" };

export type Part = { text: string; hidden: boolean };

/** Splits text into plain runs and visible escapes (⟨\n⟩, ⟨U+202E⟩) for each hidden character. */
export function revealHidden(text: string): Part[] {
  const parts: Part[] = [];
  let plain = "";
  for (const ch of text) {
    if (HIDDEN.test(ch)) {
      if (plain) parts.push({ text: plain, hidden: false });
      plain = "";
      const name = NAMED[ch] ?? `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;
      parts.push({ text: `⟨${name}⟩`, hidden: true });
      // A newline stays a line break too, so a multi-line command still reads as one.
      if (ch === "\n") parts.push({ text: "\n", hidden: false });
    } else {
      plain += ch;
    }
  }
  if (plain) parts.push({ text: plain, hidden: false });
  return parts;
}

export const agent = new Agent();
