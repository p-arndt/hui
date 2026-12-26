// What the Docker tab can do to a container or a Compose project, and which of it asks first.
import type { DockerContainer, DockerPort } from "$bindings/hui/services/index";
import type { DockerGroup, Tone } from "$lib/docker";
import type { ComposeKind, DockerVerb } from "$lib/state/docker.svelte";

/** A container row, or the line of a project (or of the containers without one). */
export type Target = { kind: "container"; c: DockerContainer; g: DockerGroup } | { kind: "project"; g: DockerGroup };

/** One thing asked for on a target. */
export type Command =
  | { op: "logs" }
  | { op: "shell" }
  | { op: "verb"; verb: DockerVerb }
  | { op: "port"; port: DockerPort }
  | { op: "compose"; kind: ComposeKind }
  | { op: "edit" };

/** Stop, restart and update can cut a service off for a while, so they ask first; start never does. */
export function asksFirst(cmd: Command): boolean {
  if (cmd.op === "verb") return cmd.verb !== "start";
  if (cmd.op === "compose") return cmd.kind === "stop" || cmd.kind === "restart" || cmd.kind === "update";
  return false;
}

/** Picked in place of a container: all of the project at once. */
export const ALL = "*";

/** The dot that says how a container or project is doing. */
export const DOT: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", off: "bg-muted-foreground/40" };

export const VERB_BUSY: Record<DockerVerb, string> = { start: "Starting…", stop: "Stopping…", restart: "Restarting…" };

export interface Ask {
  title: string;
  body: string;
  confirm: string;
}

/** The question asked before a command that asksFirst, naming what it hits and where. */
export function askText(t: Target, cmd: Command, alias: string): Ask {
  if (t.kind === "container") {
    const name = t.c.name;
    if (cmd.op === "verb" && cmd.verb === "stop") {
      return {
        title: `Stop ${name}?`,
        body: `Stops container ${name} on ${alias}. Its ports stop answering until it starts again.`,
        confirm: "Stop",
      };
    }
    return {
      title: `Restart ${name}?`,
      body: `Restarts container ${name} on ${alias}. It is unreachable for a moment.`,
      confirm: "Restart",
    };
  }
  const name = t.g.name;
  if (cmd.op === "compose" && cmd.kind === "stop") {
    return {
      title: `Stop project ${name}?`,
      body: `Stops every container of ${name} on ${alias}.`,
      confirm: "Stop",
    };
  }
  if (cmd.op === "compose" && cmd.kind === "update") {
    return {
      title: `Update project ${name}?`,
      body: `Pulls the newest images for ${name} on ${alias} and recreates its containers with up -d.`,
      confirm: "Update",
    };
  }
  return {
    title: `Restart project ${name}?`,
    body: `Restarts every container of ${name} on ${alias}.`,
    confirm: "Restart",
  };
}
