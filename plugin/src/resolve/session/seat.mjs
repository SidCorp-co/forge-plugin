/* The seat core knows a caller by (forge ISS-2410): a box's `forge-master-<its name>`, a token bound to
   no box its account's `user:<id>`. Core refuses a lease under a holder it cannot place, so a caller
   that named no run of its own leases under this. What core answered is kept per tracker and token,
   so a process that never asked, a hook, reads the holder the writer wrote; the asking itself is
   `flow/lease/seat-asked.mjs`, which a module the resolver imports may not reach. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QUIET_HOLDER_MS, readJson, runnerConfigDir, writeJsonPrivate } from "../config.mjs";
import { underLock } from "../machine/file-lock.mjs";

const FILE = "lease-seat.json";

/** Core's own answer; a seat it names is kept for good, a token's box or account never changing under it. */
export const DOOR = "door";
/** What an older core with no door takes from this caller. */
export const NO_DOOR = "no-door";

// cm:why every answer but a seat core placed is kept this long and no longer, so a core that gains the door, or places a seat it did not, is asked again (ISS-187)
export const NEGATIVE_MS = 15 * 60_000;

const lasting = (entry, now) =>
  Boolean(entry) && ((entry.from === DOOR && entry.seat) || Number(entry.at) + NEGATIVE_MS > now);

const seatPath = (dir) => join(dir, FILE);

/* A fingerprint, never the token: the file says which token an answer was for and nothing a reader
   could present. */
const keys = new Map();

export const seatKey = (config) => {
  const url = String(config?.url ?? "");
  const token = String(config?.token ?? "").replace(/^Bearer /u, "");
  if (!url || !token) return null;
  const whole = `${url}\n${token}`;
  if (!keys.has(whole)) keys.set(whole, createHash("sha256").update(whole).digest("hex").slice(0, 16));
  return keys.get(whole);
};

const kept = new Map();

const saved = new Map();

const seatsSaved = (dir) => {
  if (!saved.has(dir)) {
    const held = readJson(seatPath(dir));
    saved.set(dir, held && typeof held === "object" && !Array.isArray(held) ? held : {});
  }
  return saved.get(dir);
};

/** This process's answer first, then the file's, either only while it lasts. */
export const seatEntry = (dir, config, now = Date.now()) => {
  const key = seatKey(config);
  if (!key) return null;
  const held = kept.get(key) ?? seatsSaved(dir)[key] ?? null;
  return lasting(held, now) ? held : null;
};

export const seatHeld = (dir, config) => {
  const seat = seatEntry(dir, config)?.seat;
  return typeof seat === "string" && seat ? seat : null;
};

/** Kept for this process, and in the file unless `own` says the answer was this call's alone: a null
 *  answered under one call's run header is that call's, and a file keeping it would hand the next call
 *  no seat at all. A file that cannot be written is a seat asked again, never a failed write. */
export const keepSeat = (dir, key, entry, { own = false, now = Date.now() } = {}) => {
  const stamped = { ...entry, at: now };
  kept.set(key, stamped);
  if (own) return false;
  const path = seatPath(dir);
  try {
    underLock(`${path}.lock`, () => {
      const merged = { ...(readJson(path) ?? {}), [key]: stamped };
      writeJsonPrivate(path, merged);
      saved.set(dir, merged);
    }, { waits: QUIET_HOLDER_MS });
  } catch {
    return false;
  }
  return true;
};

export const seatSaid = (dir) =>
  `${seatPath(dir)} — the seat core knows this token by, which a lease is written under where no run id was handed in`;

const WORD = /^[\w.:@+-]{1,100}$/u;
const word = (value) => (typeof value === "string" && WORD.test(value) ? value : null);

/* A box is answered its seats, the seat its masters lease under first (forge ISS-1104: its name with
   the last dash-part off), so every pane on the box writes the one holder a master's lease is read by. */
export const seatAnswered = (body) => {
  if (!body || typeof body !== "object") return null;
  if (body.box === true) return (Array.isArray(body.seats) ? body.seats : []).map(word).find(Boolean) ?? null;
  return word(body.seat);
};

// cm:edge contract -> core repo's lease holder rule, boxSeats — a core serving no lease-seat door still takes a box's `forge-master-<its name>` and the same with the last dash-part off; the runner keeps that name as `device_name`
/** The seat an older core takes from the box this process runs on, read off the runner that placed
 *  it; null off a box. Retire once no served core lacks the door (forge ISS-2410). */
export const runnerSeat = () => {
  let text;
  try {
    text = readFileSync(join(runnerConfigDir(), "config.toml"), "utf8");
  } catch {
    return null;
  }
  const name = /^[ \t]*device_name[ \t]*=[ \t]*"([^"\n]+)"/mu.exec(text)?.[1];
  if (!name) return null;
  const whole = name.toLowerCase().replace(/[^\w.:@+-]+/gu, "-");
  const stem = whole.replace(/-[^-]+$/u, "");
  return word(`forge-master-${stem || whole}`);
};
