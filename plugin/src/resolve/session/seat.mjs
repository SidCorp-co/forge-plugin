/* The seat core knows a caller by (forge ISS-2410): a box's `forge-master-<its name>`, a token bound to
   no box its account's `user:<id>`. Core refuses a lease under a holder it cannot place, so a caller
   that named no run of its own leases under this. What core answered is kept per tracker and token,
   so a process that never asked, a hook, reads the holder the writer wrote; the asking itself is
   `flow/lease/seat-asked.mjs`, which a module the resolver imports may not reach. */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = "lease-seat.json";

/** Core's own answer, kept for good: a token's box or account never changes under it. */
export const DOOR = "door";
/** What an older core with no door takes from this caller, asked again by the next writing process. */
export const NO_DOOR = "no-door";

export const seatPath = (dir) => join(dir, FILE);

/* A fingerprint, never the token: the file says which token an answer was for and nothing a reader
   could present. */
export const seatKey = (config) => {
  const url = String(config?.url ?? "");
  const token = String(config?.token ?? "").replace(/^Bearer /u, "");
  if (!url || !token) return null;
  return createHash("sha256").update(`${url}\n${token}`).digest("hex").slice(0, 16);
};

const kept = new Map();

export const seatsSaved = (dir) => {
  try {
    const held = JSON.parse(readFileSync(seatPath(dir), "utf8"));
    return held && typeof held === "object" ? held : {};
  } catch {
    return {};
  }
};

/** This process's answer first, then the file's. */
export const seatEntry = (dir, config) => {
  const key = seatKey(config);
  if (!key) return null;
  return kept.get(key) ?? seatsSaved(dir)[key] ?? null;
};

export const seatHeld = (dir, config) => {
  const seat = seatEntry(dir, config)?.seat;
  return typeof seat === "string" && seat ? seat : null;
};

/** Kept for this process, and in the file where it names a seat: a null answered under one call's run
 *  header is that call's, and a file keeping it would hand the next call no seat at all. A file that
 *  cannot be written is a seat asked again, never a failed write. */
export const keepSeat = (dir, key, entry) => {
  kept.set(key, entry);
  if (!entry.seat) return;
  const path = seatPath(dir);
  const temporary = `${path}.${process.pid}.tmp`;
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(temporary, `${JSON.stringify({ ...seatsSaved(dir), [key]: entry }, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, path);
  } catch {
    /* Nothing kept on disk: the next process asks core itself. */
  }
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

// cm:edge contract -> core packages/core/src/issues/lease-holder.ts:boxSeats — a core serving no lease-seat door still takes a box's `forge-master-<its name>` and the same with the last dash-part off; the runner keeps that name as `device_name`
/** The seat an older core takes from the box this process runs on, read off the runner that placed
 *  it; null off a box. Retire once no served core lacks the door (forge ISS-2410). */
export const runnerSeat = () => {
  const dir = process.env.FORGE_RUNNER_CONFIG_DIR;
  if (!dir) return null;
  let text;
  try {
    text = readFileSync(join(dir, "config.toml"), "utf8");
  } catch {
    return null;
  }
  const name = /^[ \t]*device_name[ \t]*=[ \t]*"([^"\n]+)"/mu.exec(text)?.[1];
  if (!name) return null;
  const whole = name.toLowerCase().replace(/[^\w.:@+-]+/gu, "-");
  const stem = whole.replace(/-[^-]+$/u, "");
  return word(`forge-master-${stem || whole}`);
};
