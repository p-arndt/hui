// Reads the output of a program that logs: lines out of a stream, and what in a line means what,
// so the Docker tab can colour it. Every program logs in its own way; this knows the common shapes.

export type Level = "error" | "warn" | "info" | "debug";

/** What a piece of a line is; plain text has none. */
export type Part = "time" | "level" | "dim" | "key" | "string" | "method" | "ok" | "redirect" | "warn" | "bad";

export interface Span {
  text: string;
  part?: Part;
}

export interface LogLine {
  id: number;
  text: string;
  spans: Span[];
  level?: Level;
  /** In the logs of several containers: whose line it is, and when docker got it (sorts as text). */
  source?: string;
  at?: string;
}

/** Lines kept; older ones go. */
export const MAX_LINES = 2_000;
/** While someone reads further up, more are kept, so what they read does not go. */
export const MAX_WHILE_READING = 10_000;

// eslint-disable-next-line no-control-regex
const ESCAPES = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\^_])/g;
// eslint-disable-next-line no-control-regex
const CONTROLS = /[\x00-\x08\x0b-\x1f\x7f]/g;

const TIME = String.raw`\[?(?:\d{4}[-/]\d\d[-/]\d\d[T ])?\d\d:\d\d:\d\d(?:[.,]\d+)?(?: ?(?:Z|UTC|[+-]\d\d:?\d\d))?\]?`;
const APACHE_TIME = String.raw`\[\d\d/[A-Z][a-z]{2}/\d{4}:\d\d:\d\d:\d\d [+-]\d{4}\]`;
const WORDS = "trace|debug|info|information|notice|log|warn|warning|error|err|fatal|critical|crit|panic|severe|emerg|alert";

/** Upper-case words anywhere near the start, or a lower-case one where a level stands: level=info, "level":"info", [info]. */
const LEVEL = new RegExp(
  String.raw`\b(${WORDS.toUpperCase()})\b|(?:\b(?:level|lvl|severity)"?[=:] ?"?|[[<])(${WORDS})\b`,
);
/** A level further in is a word of the message. */
const LEVEL_WITHIN = 120;

const TOKENS = new RegExp(
  [
    `(?<time>${APACHE_TIME}|${TIME}(?![\\w]))`,
    String.raw`(?<key>"[\w.@-]+"(?=:)|\b[A-Za-z_][\w.-]*(?==))`,
    String.raw`(?<string>"(?:[^"\\]|\\.)*")`,
    String.raw`(?<method>\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b)`,
    String.raw`(?<dim>\[[^\][]{1,60}\]|\b\d+(?:\.\d+)?(?:ns|µs|us|ms|s)\b)`,
    String.raw`(?<status>\b[1-5]\d\d(?![\w.:/-]))`,
  ].join("|"),
  "g",
);
/**
 * What may not stand right before a token, or it is a part of something longer. Checked by hand: the
 * WebKit of macOS 13.0 fails to load a pattern with a lookbehind.
 */
const NOT_AFTER: Record<string, RegExp> = { time: /[\w.]/, key: /[\w/?&.%-]/, status: /[\w.:/-]/ };
const REQUEST = /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|\bHTTP\/\d|\bstatus"?[=:]/;

/** A line of "docker compose logs -t": service-1 | 2026-12-26T21:14:02.123456789Z text */
const MERGED = /^(\S+?)(?:-\d+)?\s+\| (?:(\d{4}-\d\d-\d\dT\S+) ?)?(.*)$/;

function levelOf(word: string): Level {
  const w = word.toLowerCase();
  if (/^(err|fatal|crit|panic|severe|emerg|alert)/.test(w)) return "error";
  if (w.startsWith("warn")) return "warn";
  return w === "debug" || w === "trace" ? "debug" : "info";
}

function statusPart(code: string): Part {
  return ({ "2": "ok", "4": "warn", "5": "bad" } as Record<string, Part>)[code[0]] ?? "redirect";
}

/** The level a line names itself, with where its word stands. */
function findLevel(text: string): { level: Level; from: number; to: number } | undefined {
  const m = LEVEL.exec(text.slice(0, LEVEL_WITHIN));
  const word = m?.[1] ?? m?.[2];
  if (!m || !word) return undefined;
  const to = m.index + m[0].length;
  return { level: levelOf(word), from: to - word.length, to };
}

/** Splits a line into its pieces; joined they are the line again. */
export function readLine(text: string): { spans: Span[]; level?: Level } {
  const found = findLevel(text);
  // One status per request; a number after it is a size or a time.
  let wantsStatus = REQUEST.test(text);
  const spans: Span[] = [];
  const add = (s: string, part?: Part) => {
    if (!s) return;
    const last = spans.at(-1);
    if (last && last.part === part) last.text += s;
    else spans.push(part ? { text: s, part } : { text: s });
  };
  const rest = (from: number, to: number) => {
    let at = from;
    const piece = text.slice(from, to);
    // A copy: this calls itself, and the position is kept in the pattern.
    const tokens = new RegExp(TOKENS);
    for (let m = tokens.exec(piece); m; m = tokens.exec(piece)) {
      const start = from + m.index;
      const g = m.groups ?? {};
      const kind = Object.keys(NOT_AFTER).find((k) => g[k] !== undefined);
      // Quoted keys and the time of an access log are unmistakable wherever they stand.
      if (kind && !/^(?:"|\[\d\d\/)/.test(m[0]) && NOT_AFTER[kind].test(piece[m.index - 1] ?? "")) {
        tokens.lastIndex = m.index + 1;
        continue;
      }
      const part = (["time", "key", "string", "method", "dim"] as const).find((p) => g[p] !== undefined);
      if (!part) {
        if (!wantsStatus) continue;
        wantsStatus = false;
      }
      add(text.slice(at, start));
      // A quoted request, as web servers log it, is worth reading on its own.
      if (part === "string" && REQUEST.test(m[0])) {
        add('"');
        rest(start + 1, start + m[0].length - 1);
        add('"');
      } else add(m[0], part ?? statusPart(m[0]));
      at = start + m[0].length;
    }
    add(text.slice(at, to));
  };
  if (found) {
    rest(0, found.from);
    add(text.slice(found.from, found.to), "level");
    // The quote that closes the level must not open the next string.
    const quoted = text[found.from - 1] === '"' && text[found.to] === '"';
    if (quoted) add('"');
    rest(found.to + (quoted ? 1 : 0), text.length);
  } else rest(0, text.length);
  return { spans, level: found?.level };
}

/** Puts lines of several containers in the order they were written; docker sends the past one container at a time. */
export function inOrder(lines: LogLine[]): LogLine[] {
  return [...lines].sort((a, b) => ((a.at ?? "") < (b.at ?? "") ? -1 : (a.at ?? "") > (b.at ?? "") ? 1 : a.id - b.id));
}

/** Collects a stream into lines. merged: it is the output of docker compose, each line with its service. */
export class LogReader {
  private open = "";
  private next = 0;
  /** The level of the last line, by container. */
  private last = new Map<string, Level | undefined>();
  /** The time of the last line that had one. */
  private lastAt?: string;

  constructor(private merged = false) {}

  /** The lines that chunk completes. */
  push(chunk: string): LogLine[] {
    const parts = (this.open + chunk).split("\n");
    this.open = parts.pop() ?? "";
    return parts.map((raw) => this.line(raw));
  }

  /** What is left when the stream ends without a line break. */
  end(): LogLine[] {
    const raw = this.open;
    this.open = "";
    return raw.trim() ? [this.line(raw)] : [];
  }

  private line(raw: string): LogLine {
    // A progress bar redraws its line: only the last state counts.
    const drawn = raw.replace(/\r+$/, "").split("\r").at(-1) ?? "";
    const clean = drawn.replace(ESCAPES, "").replace(CONTROLS, "");
    const m = this.merged ? MERGED.exec(clean) : null;
    const [source, time, text] = m ? [m[1], m[2], m[3]] : [undefined, undefined, clean];
    // What compose says itself has no time; it belongs where it came.
    const at = (this.lastAt = time ?? this.lastAt);
    const { spans, level } = readLine(text);
    // The lines of a stack trace belong to the error above.
    const own = level ?? (/^\s+\S|^Caused by:|^[\w.$]+(?:Exception|Error)\b/.test(text) ? this.last.get(source ?? "") : undefined);
    this.last.set(source ?? "", own);
    return { id: this.next++, text, spans, level: own, source, at };
  }
}
