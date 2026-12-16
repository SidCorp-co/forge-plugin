/* How a credit survives; what a row means is `ledger.mjs`'s. Moved whole from `tracker/comments.mjs` with its proofs, so the mechanism is unchanged. Why it is shaped so: docs/cli/the-shown-ledger.md. */
import {
  closeSync, fstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync,
  statSync, writeFileSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, join } from "node:path";

import { configDir, readJson, writeJsonPrivate } from "../resolve/config.mjs";
import { jsonlAt } from "../hooks/log/hook-log-file.mjs";

/* A credit is an append and a read is the fold: two appending lose neither line, where two that
   rebuild this file leave only the later's, and no lock closes that (ISS-661). */
const STATE = () => join(configDir("forge"), "shown.json");
const LOG = () => join(configDir("forge"), "shown.jsonl");
export const KEPT = { items: 400, perSession: 6_000, days: 1, lines: 200, told: 400 };

const DAY_MS = 86_400_000;

const timeOf = (row) => Date.parse(row?.at ?? "") || 0;

const base = () => {
  const held = readJson(STATE());
  return held && typeof held === "object" ? held : {};
};

/* How long the journal is, which is what the rotation bound is against: `fold` runs on every credited write, and parsing two hundred rows to compare a number with two hundred is the read this replaces. Walked rather than split, since it allocates nothing and the split form is `markdown.mjs`'s line-from-an-index. */
const lineCount = (path) => {
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return 0;
  }
  let held = 0;
  for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) held += 1;
  return held;
};

/* An aside is a journal a fold is holding, and reads like one: a failed fold is owed again, not lost. */
const journals = () => {
  const room = configDir("forge");
  const mine = `${basename(LOG())}.`;
  let aside = [];
  try {
    aside = readdirSync(room).filter((one) => one.startsWith(mine) && one.endsWith(".folding"));
  } catch { /* a directory that cannot be listed holds nothing folding */ }
  return [LOG(), ...aside.map((one) => join(room, one))];
};

/* Two kinds of row: a credit of items shown on a surface, and a told fact about a key, which no
   item budget counts because it is not a thing delivered (ISS-771). */
const isCredit = (one) => Boolean(one?.surface) && Array.isArray(one.items);
const isTold = (one) => Boolean(one?.told) && Array.isArray(one.facts);

const creditsIn = (paths) => paths
  .flatMap((path) => jsonlAt(path))
  .filter((one) => one?.session && (isCredit(one) || isTold(one)))
  .sort((one, two) => {
    const [at, next] = [String(one.at), String(two.at)];
    return at < next ? -1 : Number(at > next);
  });

/* Insertion order is touch order, so the front is coldest and one short keeps the surface just read. */
const budgeted = (surfaces) => {
  const rows = Object.entries(surfaces);
  let total = rows.reduce((sum, [, items]) => sum + items.length, 0);
  let from = 0;
  while (total > KEPT.perSession && from < rows.length - 1) {
    total -= rows[from][1].length;
    from += 1;
  }
  return Object.fromEntries(rows.slice(from));
};

/* Written into the accumulator rather than cloning it per row: `foldedFrom` is this function's only reach and the object it starts from is `base()`'s own parse, so no caller holds an intermediate that could see it change — where two hundred rows cost two hundred whole-object copies, and a surface's held items were re-scanned per row. `creditsIn` above orders by comparison for the same reason: ISO-8601 stamps sort lexically by construction, so the collator bought nothing at 20 times the cost.
   Defined rather than assigned, because a session is a caller's string: `FORGE_SESSION_ID=__proto__` assigns through the inherited setter and stores nothing, where the spread this replaces made an own property of it and the credit survived. */
const defined = (into, key, value) =>
  Object.defineProperty(into, key, { configurable: true, enumerable: true, value, writable: true });

/* Moved to the end on every touch, as a surface is, so the coldest key is the one the bound drops. */
const toldAdded = (told, one) => {
  const mine = { ...told };
  const kept = [...new Set([...(Object.hasOwn(mine, one.told) ? mine[one.told] : []), ...one.facts])];
  delete mine[one.told];
  return Object.fromEntries(Object.entries(defined(mine, one.told, kept)).slice(-KEPT.told));
};

const added = (all, one) => {
  const was = all[one.session] ?? {};
  const at = one.at ?? was.at ?? new Date().toISOString();
  if (isTold(one)) return defined(all, one.session, { ...was, at, surfaces: was.surfaces ?? {}, told: toldAdded(was.told ?? {}, one) });
  const mine = { ...(was.surfaces ?? {}) };
  const fresh = new Set(one.items);
  const older = (mine[one.surface] ?? []).filter((item) => !fresh.has(item));
  const kept = [...new Set([...older, ...one.items])].slice(-KEPT.items);
  delete mine[one.surface];
  return defined(all, one.session, { ...was, at, surfaces: budgeted({ ...mine, [one.surface]: kept }) });
};

const living = (all) => {
  const since = Date.now() - KEPT.days * DAY_MS;
  return Object.fromEntries(Object.entries(all).filter(([, row]) => timeOf(row) >= since));
};

const foldedFrom = (paths) => living(creditsIn(paths).reduce(added, base()));

export const folded = () => foldedFrom(journals());

/* Never memoised: two processes of one session share these files, and a stale read drops a delivery. */
const creditsOf = (session, surface) => folded()[session]?.surfaces?.[surface] ?? [];

export const creditedTo = (session, surface) => new Set(creditsOf(session, surface));

/* One fold for every session asked about, read as the items credited on a surface and the facts told
   about a key, each the union over those sessions. */
export const shownToAny = (sessions) => {
  const all = folded();
  const rows = [sessions].flat().filter(Boolean).map((one) => all[one] ?? {});
  const union = (pick) => (key) => new Set(rows.flatMap((row) => {
    const held = pick(row);
    return Object.hasOwn(held, key) ? held[key] : [];
  }));
  return { credited: union((row) => row.surfaces ?? {}), told: union((row) => row.told ?? {}) };
};

/** The newest item on a surface, or null: the list is kept in the order it was credited. */
export const lastCredited = (session, surface) => creditsOf(session, surface).at(-1) ?? null;

/* A token for the reason `codex-state.mjs` gives its own, ISS-661; here it guards the fold alone. */
const MINE = `${process.pid}-${randomBytes(4).toString("hex")}`;
const LOCK = { staleMs: 5_000, tries: 25, pauseMs: 20 };

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const owner = (lock) => {
  try {
    return readFileSync(lock, "utf8");
  } catch {
    return null;
  }
};

/** Still that holder, still stale, and there at all: a missing lock is not an old one (ISS-673). */
export const shedable = (since, whose, mine) => since !== undefined && whose !== null
  && (whose === mine || Date.now() - since > LOCK.staleMs);

const shed = (lock, whose) => {
  if (!shedable(statSync(lock, { throwIfNoEntry: false })?.mtimeMs, whose, MINE)) return;
  if (owner(lock) === whose) rmSync(lock, { force: true });
};

/* A fold not taken is a longer journal and nothing else, so a lock this cannot get is left alone. */
const heldLock = (lock) => {
  for (let tries = 0; tries < LOCK.tries; tries += 1) {
    try {
      const held = openSync(lock, "wx", 0o600);
      writeFileSync(held, MINE);
      closeSync(held);
      return true;
    } catch (error) {
      if (error.code !== "EEXIST") return false;
      shed(lock, owner(lock));
      pause(LOCK.pauseMs);
    }
  }
  return false;
};

/* Exactly one of several concurrent folds wins the rename; the loser leaves the file alone. */
const fold = () => {
  if (lineCount(LOG()) < KEPT.lines) return;
  /* Per rotation, not per process: a second one would rename over its own waiting aside. */
  const aside = `${LOG()}.${MINE}-${randomBytes(4).toString("hex")}.folding`;
  try {
    renameSync(LOG(), aside);
  } catch {
    return;
  }
  const lock = `${STATE()}.lock`;
  if (!heldLock(lock)) return;
  try {
    /* No time cutoff stands in for reading the set: a rename carries the journal's own mtime. */
    const read = journals();
    const built = foldedFrom(read);
    /* Lost mid-fold: another is folding from a later base, and these asides are its to sweep. */
    if (owner(lock) !== MINE) return;
    writeJsonPrivate(STATE(), built);
    for (const one of read.slice(1)) rmSync(one, { force: true });
  } catch { /* the file is as it was and the aside still reads, so the fold is simply owed again */ }
  shed(lock, MINE);
};

/* The append and the rotation under it are one call each, so the line is confirmed against the
   journal it was for and written again where it landed elsewhere; items are a set, so twice is once. */
const APPEND_TRIES = 25;

const appended = (row) => {
  const line = `${JSON.stringify(row)}\n`;
  for (let tries = 0; tries < APPEND_TRIES; tries += 1) {
    let held = null;
    try {
      mkdirSync(configDir("forge"), { recursive: true });
      held = openSync(LOG(), "a", 0o600);
      writeFileSync(held, line);
      const mine = fstatSync(held);
      if (mine.nlink > 0 && statSync(LOG(), { throwIfNoEntry: false })?.ino === mine.ino) return true;
    } catch {
      return false;
    } finally {
      if (held !== null) closeSync(held);
    }
  }
  return false;
};

/* Folded on the way out, so the journal is bounded by whoever writes it rather than by whoever
   happens to read it next. */
const written = (session, key, values, row) => {
  const kept = [...new Set(values.filter(Boolean).map(String))];
  if (!session || !key || !kept.length) return false;
  if (!appended({ at: new Date().toISOString(), session, ...row(kept) })) return false;
  fold();
  return true;
};

/** One credit: the items this session has now been shown on this surface. */
export const credit = (session, surface, items) =>
  written(session, surface, items, (kept) => ({ surface, items: kept }));

/** One told fact: something this session was told once about `key`, outside every item budget. */
export const tell = (session, key, facts) =>
  written(session, key, facts, (kept) => ({ told: String(key), facts: kept }));
