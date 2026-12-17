import type { Host } from "$bindings/hui/services/models";

/** Greedy case-insensitive subsequence match. Returns matched indices in `text`, or null. */
export function subsequence(text: string, q: string): number[] | null {
  q = q.toLowerCase();
  const out: number[] = [];
  let i = 0;
  // Character by character on the original text: lowercasing the whole string can change its
  // length ("İ" becomes two code units) and shift every index after it.
  for (let j = 0; j < text.length && i < q.length; j++) {
    if (text[j].toLowerCase() === q[i]) {
      out.push(j);
      i++;
    }
  }
  return i === q.length ? out : null;
}

export interface Match {
  /** Lower is better: 0 alias prefix, 1 alias subsequence, 2 other field, 3 description. */
  rank: number;
  /** Indices of the alias characters to highlight. */
  alias: number[];
}

/** Ranks a host against a (lowercased, trimmed) query. Returns null when nothing matches. */
export function matchHost(h: Host, q: string): Match | null {
  if (!q) return { rank: 0, alias: [] };
  if (h.alias.toLowerCase().startsWith(q)) {
    return { rank: 0, alias: [...Array(q.length).keys()] };
  }
  const inAlias = subsequence(h.alias, q);
  if (inAlias) return { rank: 1, alias: inAlias };
  const others = [h.hostName, h.user, h.group ?? "", ...(h.tags ?? [])];
  if (others.some((f) => subsequence(f, q))) return { rank: 2, alias: [] };
  // Prose contains almost any short subsequence, so a description has to contain the query.
  if ((h.description ?? "").toLowerCase().includes(q)) return { rank: 3, alias: [] };
  return null;
}

/** Splits text into runs, marking the characters at `marks` so they can be highlighted. */
export function runs(text: string, marks: number[]): { text: string; hit: boolean }[] {
  const set = new Set(marks);
  const out: { text: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    const hit = set.has(i);
    const last = out[out.length - 1];
    if (last && last.hit === hit) last.text += text[i];
    else out.push({ text: text[i], hit });
  }
  return out;
}

export function targetOf(h: Host): string {
  const user = h.user ? `${h.user}@` : "";
  return `${user}${h.hostName}:${h.port || 22}`;
}
