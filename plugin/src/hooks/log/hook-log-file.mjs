/* The log file itself, apart from the verb that reads it back: a gate writes one line per decision and the release step reads the notes, and neither should load the CLI to do it (docs/cli/the-refusal-log.md).
   The append-only JSONL store every one of this tool's logs keeps — the append, the parse and the read — is here because `resolve/` is at the folder-width limit. */
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync } from "node:fs";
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

const CHUNK = 1 << 16;
const NEWLINE_BYTE = 0x0a;

function* linesForward(path) {
  const fd = openSync(path, "r");
  try {
    const block = Buffer.alloc(CHUNK);
    let carry = Buffer.alloc(0);
    for (let read = readSync(fd, block, 0, CHUNK, null); read > 0; read = readSync(fd, block, 0, CHUNK, null)) {
      const bytes = block.subarray(0, read);
      let start = 0;
      for (let at = bytes.indexOf(NEWLINE_BYTE); at >= 0; at = bytes.indexOf(NEWLINE_BYTE, start)) {
        yield carry.length ? Buffer.concat([carry, bytes.subarray(start, at)]) : bytes.subarray(start, at);
        carry = Buffer.alloc(0);
        start = at + 1;
      }
      carry = Buffer.concat([carry, bytes.subarray(start)]);
    }
    if (carry.length) yield carry;
  } finally {
    closeSync(fd);
  }
}

function* linesBack(path) {
  const fd = openSync(path, "r");
  try {
    const block = Buffer.alloc(CHUNK);
    let end = fstatSync(fd).size;
    let head = Buffer.alloc(0);
    while (end > 0) {
      const size = Math.min(CHUNK, end);
      end -= size;
      const read = readSync(fd, block, 0, size, end);
      const bytes = Buffer.concat([block.subarray(0, read), head]);
      let stop = bytes.length;
      for (let at = stop > 0 ? bytes.lastIndexOf(NEWLINE_BYTE, stop - 1) : -1; at >= 0;
        at = at > 0 ? bytes.lastIndexOf(NEWLINE_BYTE, at - 1) : -1) {
        yield bytes.subarray(at + 1, stop);
        stop = at;
      }
      head = bytes.subarray(0, stop);
    }
    if (head.length) yield head;
  } finally {
    closeSync(fd);
  }
}

const parsedOf = (line) => {
  try {
    return JSON.parse(line.toString("utf8"));
  } catch {
    return null;
  }
};

/** A JSONL store read back, or an empty list where there is no file yet: the read side of `appendJsonl`, in one place because an unwritten store is the ordinary case for every one of them. */
export const jsonlAt = (path, keep = () => true) => {
  const rows = [];
  try {
    for (const line of linesForward(path)) {
      const row = parsedOf(line);
      if (row && keep(row)) rows.push(row);
    }
  } catch {
    return [];
  }
  return rows;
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

export function* jsonlBackAt(path, any, all = []) {
  const anyMarks = any.map((one) => Buffer.from(one));
  const allMarks = all.map((one) => Buffer.from(one));
  for (const line of linesBack(path)) {
    if (!anyMarks.some((mark) => line.includes(mark))) continue;
    if (!allMarks.every((mark) => line.includes(mark))) continue;
    const row = parsedOf(line);
    if (row) yield row;
  }
}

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
      let row = null;
      try {
        row = JSON.parse(line.toString("utf8"));
      } catch {
        row = null;
      }
      if (row) yield row;
    }
    end = start;
  }
}

export const hookEntries = () => jsonlAt(hookLogPath());
