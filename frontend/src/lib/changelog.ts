// CHANGELOG.md as data, for the "What's new" dialog. The file is written by stamp, so only its shape is
// read: a version heading, group headings and one line per entry.

/** A piece of an entry: plain text, `code`, or a link when href is set. */
export interface Piece {
  text: string;
  code?: boolean;
  href?: string;
}

export interface Release {
  version: string;
  date: string;
  groups: { title: string; items: Piece[][] }[];
}

export function parseChangelog(text: string): Release[] {
  const releases: Release[] = [];
  for (const line of text.split(/\r?\n/)) {
    const release = /^## (\d\S*)(?: - (\S+))?/.exec(line);
    const group = /^### (.+)/.exec(line);
    const item = /^- (.+)/.exec(line);
    const current = releases.at(-1);
    if (release) releases.push({ version: release[1], date: release[2] ?? "", groups: [] });
    else if (group) current?.groups.push({ title: group[1], items: [] });
    else if (item) current?.groups.at(-1)?.items.push(pieces(item[1]));
  }
  return releases;
}

function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(/`([^`]+)`|\[([^\]]+)\]\((https:[^)\s]+)\)/g)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push(m[1] ? { text: m[1], code: true } : { text: m[2], href: m[3] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/**
 * An entry as a headline and the rest: the first sentence, or what stands before its first colon or semicolon.
 * One without such a break is all headline.
 */
export function headline(entry: Piece[]): { title: Piece[]; text: Piece[] } {
  let depth = 0;
  for (const [i, p] of entry.entries()) {
    if (p.code || p.href) continue;
    for (let at = 0; at < p.text.length; at++) {
      const c = p.text[at];
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (depth === 0 && ":.;".includes(c) && p.text[at + 1] === " ") {
        const rest = p.text.slice(at + 2);
        // A plain word starts the new sentence with a capital; a name like hui.app or hui keeps its own.
        const start = /^(?!hui\b)[a-z-]+[ ,]/.test(rest) ? rest[0].toUpperCase() + rest.slice(1) : rest;
        const text = [{ text: start }, ...entry.slice(i + 1)].filter((t) => t.text);
        return { title: [...entry.slice(0, i), { text: p.text.slice(0, at) }], text: closed(text, ".") };
      }
    }
  }
  return { title: closed(entry, ""), text: [] };
}

/** entry with end as its closing mark, whether it was written with a full stop or not. */
function closed(entry: Piece[], end: string): Piece[] {
  const last = entry.at(-1);
  if (!last || last.code || last.href) return end ? [...entry, { text: end }] : entry;
  return [...entry.slice(0, -1), { text: last.text.replace(/\.$/, "") + end }].filter((p) => p.text);
}

/** How many of releases, newest first, came after version since; just the newest when it is not listed. */
export function newerThan(releases: Release[], since: string): number {
  if (!since) return 0;
  const at = releases.findIndex((r) => r.version === since);
  return at < 0 ? 1 : at;
}
