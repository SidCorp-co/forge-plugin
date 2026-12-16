/* The log file itself, apart from the verb that reads it back: a gate writes one line per decision and the release step reads the notes, and neither should load the CLI to do it (docs/cli/the-refusal-log.md).
   The append-only JSONL store every one of this tool's logs keeps — the append, the parse and the read — is here because `resolve/` is at the folder-width limit. */
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync } from "node:fs";
import { dirname, join } from "node:path";

import { configDir } from "../../resolve/config.mjs";

export const hookLogPath = () => join(configDir("forge"), "hook-log.jsonl");

/** One line appended to a JSONL store, the file created at `0o600` while it is still empty because `appendFileSync` alone would leave it `0644`; it raises rather than answering, so each store keeps its own catch, its own return and its own sentence about the loss, and `dir` is the directory the caller means to make rather than always the file's own. */
export const appendJsonl = (path, record, dir = dirname(path)) => appendJsonlRows(path, [record], dir);

/** Several lines appended in the one write `appendJsonl` makes of one, and nothing touched for none. */
export const appendJsonlRows = (path, records, dir = dirname(path)) => {
  if (!records.length) return;
  mkdirSync(dir, { recursive: true });
  if (!existsSync(path)) closeSync(openSync(path, "a", 0o600));
  appendFileSync(path, records.map((one) => `${JSON.stringify(one)}\n`).join(""));
};

export const logHook = (record) => {
  try {
    appendJsonl(hookLogPath(), record, configDir("forge"));
    return true;
  } catch {
    return false;
  }
};

/** A JSONL text as the objects it holds; a log written by appends is torn at the line it stopped on, so a line that will not parse is dropped. */
export const jsonLines = (text) =>
  String(text ?? "")
    .split("\n")
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);

/** A JSONL store read back, or an empty list where there is no file yet: the read side of `appendJsonl`, in one place because an unwritten store is the ordinary case for every one of them. */
export const jsonlAt = (path) => {
  try {
    return jsonLines(readFileSync(path, "utf8"));
  } catch {
    return [];
  }
};

/** A JSONL store read strictly, for a reader that decides from every row it holds: a line that will not parse, or that `accepts` turns down, may be the row that disagrees, so the whole read is `{ unreadable }` naming that line as not `what`. No file is an empty store. */
export const strictJsonlAt = (path, accepts, what) => {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    return error.code === "ENOENT" ? { rows: [] } : { unreadable: `${path} could not be read: ${error.message}` };
  }
  const rows = [];
  for (const [at, line] of text.split("\n").entries()) {
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      row = null;
    }
    if (!accepts(row)) return { unreadable: `${path} line ${at + 1} is not ${what}` };
    rows.push(row);
  }
  return { rows };
};

/** The store's bytes, or none where there is no file yet: a question about one row is answered off the text, and decoding a 43 MB log to UTF-16 costs ten times reading it (ISS-1044). */
export const jsonlBytes = (path) => {
  try {
    return readFileSync(path);
  } catch {
    return Buffer.alloc(0);
  }
};

/** A key and its value as `JSON.stringify` writes the pair. Nothing inside a row's string values can spell one, every quote there being escaped, so a mark selects rows by a field rather than by a word that could be anywhere. */
export const jsonlMark = (key, value) => `"${key}":${JSON.stringify(value)}`;

const NEWLINE = 0x0a;

const parsedLine = (line) => {
  try {
    return JSON.parse(line.toString("utf8"));
  } catch {
    return null;
  }
};

const SLICE = 1 << 22;

/* The lines `bytes` completes, each handed to `take`, and the bytes after the last newline. */
const linesOf = (bytes, take) => {
  let start = 0;
  for (let stop = bytes.indexOf(NEWLINE); stop >= 0; stop = bytes.indexOf(NEWLINE, start)) {
    take(bytes.subarray(start, stop));
    start = stop + 1;
  }
  return bytes.subarray(start);
};

const rowTaker = (keep, visit) => (line) => {
  const row = line.length && keep(line) ? parsedLine(line) : null;
  if (row) visit(row);
};

/** `jsonlEach`'s selection, kept, off bytes the caller already holds: one snapshot read two ways cannot disagree with itself. */
export const jsonlRows = (bytes, keep) => {
  const rows = [];
  const take = rowTaker(keep, (row) => rows.push(row));
  take(linesOf(bytes, take));
  return rows;
};

/* A line that runs across slices is held as its pieces and joined once, at its newline or the end: a slice is reused, so each piece is copied out of it. */
const sliced = (fd, slice, take) => {
  const held = Buffer.alloc(slice);
  let pieces = [];
  for (let read = readSync(fd, held, 0, slice, null); read > 0; read = readSync(fd, held, 0, slice, null)) {
    const bytes = held.subarray(0, read);
    const stop = bytes.indexOf(NEWLINE);
    if (stop < 0) {
      pieces.push(Buffer.from(bytes));
      continue;
    }
    take(pieces.length ? Buffer.concat([...pieces, bytes.subarray(0, stop)]) : bytes.subarray(0, stop));
    const rest = linesOf(bytes.subarray(stop + 1), take);
    pieces = rest.length ? [Buffer.from(rest)] : [];
  }
  if (pieces.length) take(Buffer.concat(pieces));
};

/** Each row of the store whose line `keep` accepts, oldest first, handed to `visit` and not held: the store is read a slice at a time, so a caller holds one slice and what it keeps of the rows, never the whole store decoded, which for a 368 MB consult log cost a consult 2.6 GB. A line `keep` turns down is never parsed; one that will not parse is no row, as in `jsonLines`. */
export const jsonlEach = (path, keep, visit, slice = SLICE) => {
  let fd = null;
  try {
    fd = openSync(path, "r");
  } catch {
    return;
  }
  try {
    sliced(fd, slice, rowTaker(keep, visit));
  } finally {
    closeSync(fd);
  }
};

export const jsonlWhere = (path, keep, slice = SLICE) => {
  const rows = [];
  jsonlEach(path, keep, (row) => rows.push(row), slice);
  return rows;
};

/** The store's rows carrying any of these marks and all of those, newest first, each parsed as it is reached: a caller that stops at its answer pays the distance back to it rather than the whole store. A row an append left half-written is what it is to `jsonLines` — a line that will not parse, and no row. */
export function* jsonlBack(bytes, any, all = []) {
  const marks = any.map((one) => ({ mark: Buffer.from(one), at: bytes.length }));
  const every = all.map((one) => Buffer.from(one));
  let end = bytes.length;
  while (end > 0) {
    let found = -1;
    for (const held of marks) {
      if (held.at >= end) held.at = end < held.mark.length ? -1 : bytes.lastIndexOf(held.mark, end - held.mark.length);
      found = Math.max(found, held.at);
    }
    if (found < 0) return;
    const start = bytes.lastIndexOf(NEWLINE, found) + 1;
    const stop = bytes.indexOf(NEWLINE, found);
    const line = bytes.subarray(start, stop < 0 ? bytes.length : stop);
    if (every.every((mark) => line.includes(mark))) {
      const row = parsedLine(line);
      if (row) yield row;
    }
    end = start;
  }
}

export const hookEntries = () => jsonlAt(hookLogPath());
