/* The account's credentials, this CLI's cache and the run's own identity, kept outside every
   repository at 0600 from the moment the file exists. docs/cli/settings.md. */
import { randomUUID } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

import { reap } from "../rooms/reap.mjs";
import { underLock } from "./machine/file-lock.mjs";
import { BORROW_VAR, borrowPath, borrowing, isBorrowed, namesBorrowed, overlaid, refuseBorrowedWrite } from "./machine/borrowed.mjs";
import { idGrantedBy } from "./session/granted-id.mjs";
import { RUN_ID, RUN_ID_VAR, besideGit, runHeldWhere } from "./session/run-id.mjs";
import { homeIn } from "./session/run-home.mjs";
import { seatHeld, seatSaid } from "./session/seat.mjs";

export const configDir = (name) =>
  join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), name);

// cm:why forge-runner keeps its config under FORGE_RUNNER_CONFIG_DIR, else XDG_CONFIG_HOME/forge-runner (forge-runner sync.rs); a pane reads the same files its daemon wrote (ISS-176)
/** The runner's config directory, the one resolver its bindings and its device name are both read through. */
export const runnerConfigDir = () => process.env.FORGE_RUNNER_CONFIG_DIR || configDir("forge-runner");

export const configPath = () => join(configDir("forge"), "config.json");

/* Remembers THAT it ran, not what it returned: a truthiness memo re-runs on a valid null. */
export const once = (produce) => {
  let value;
  let ran = false;
  return (...args) => {
    if (!ran) {
      value = produce(...args);
      ran = true;
    }
    return value;
  };
};

export const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};

/* The home's own file as this process read it, which a write refreshes. Never what a reader sees under
   a borrow: merged onto that, a write would copy each borrowed credential into the home that borrows it. */
const ownConfig = once(() => readJson(configPath()) ?? {});

/** What every reader takes: the home's own file, and under a borrow the borrowed keys laid over it
 *  afresh at each call. */
export const userConfig = () => {
  const borrow = borrowing(configPath());
  return borrow ? overlaid(ownConfig(), borrow.values) : ownConfig();
};

/** The file a key was read from, which is what a report prints after its arrow (BR-08). */
export const configSource = (key) => {
  borrowing(configPath());
  return configSourceNamed(key);
};

/** The file `configSource` names, chosen as it chooses and never read, for a caller that may not end
 *  on the refusal a bad borrow raises and judges the file itself. */
export const configSourceNamed = (key) => {
  const borrow = borrowPath();
  return borrow && isBorrowed(key) ? borrow : configPath();
};

/** The line a probe borrows under: a home inside the run's scratch, and this machine's config named
 *  rather than copied. One source, so the workspace that makes the scratch and the brief that
 *  dispatches a run into it print the same route (ISS-2619). */
export const borrowRoute = (scratch) => `XDG_CONFIG_HOME=${homeIn(scratch)} ${BORROW_VAR}=${configSource("token")}`;

/* `w` sets the mode on create only, so a temp file left by a crashed run would keep its own. The temporary name carries the writer's pid: two processes sharing one would interleave a file the survivor then renames into place, and a writer killed before its rename leaves a file nothing reuses. The next write sweeps it, there being nothing else here that runs to clean up. */
const STRANDED_MS = 60_000;

/* The directory is shared with the config file and every other file kept here, so only this path's own temp files are judged. */
const sweepStranded = (path) => {
  const mine = basename(path);
  reap(dirname(path), STRANDED_MS, Date.now(), { only: (name) => name.startsWith(`${mine}.`) && name.endsWith(".tmp") });
};

export const writeJsonPrivate = (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`;
  sweepStranded(path);
  rmSync(temporary, { force: true });
  const handle = openSync(temporary, "w", 0o600);
  try {
    writeFileSync(handle, `${JSON.stringify(value, null, 2)}\n`);
  } finally {
    closeSync(handle);
  }
  renameSync(temporary, path);
};

/* A write merges onto the file as it stands at the write, under a lock beside it, and never onto this
   process's first read of it: `forge doctor` reads at its start, awaits its probes over the network
   and then records what they answered, and merged onto that first read its write erased every key
   another process saved in between — a machine's coolify route among them, with nothing saying so
   (ISS-2207). The lock is not strict, because a strict one never takes a dead holder's and one writer
   killed mid-write would then refuse every config write on the machine; it waits out the window a
   quiet holder is given instead, and only past it writes unguarded, leaving the trace that says so. */
export const QUIET_HOLDER_MS = 5_000;

/** `values` is what the write sets, or a function of the file as it stands under the lock returning
 *  that: a value built from what a key holds is built there, because built off this process's first
 *  read it put back a stale copy over an entry another process saved since (ISS-3126). The borrow
 *  refusal is judged on that same value and raised once the lock is released, a refusal exiting
 *  inside it leaving the lock behind. */
export const saveConfig = (values, settle = (held, given) => ({ ...held, ...given })) => {
  const borrow = borrowing(configPath());
  mkdirSync(configDir("forge"), { recursive: true });
  let refused = null;
  const written = underLock(`${configPath()}.lock`, () => {
    const held = readJson(configPath()) ?? {};
    const given = typeof values === "function" ? values(held) : values;
    if (borrow && namesBorrowed(given)) {
      refused = given;
      return null;
    }
    const merged = settle(held, given);
    writeJsonPrivate(configPath(), merged);
    const memo = ownConfig();
    for (const key of Object.keys(memo)) delete memo[key];
    Object.assign(memo, merged);
    return configPath();
  }, { waits: QUIET_HOLDER_MS });
  if (refused) refuseBorrowedWrite(refused, borrow.path, configPath());
  return written;
};

/* One key of the config holds an object, and a top-level merge writing one field of it from a bare object drops every sibling under the same key, which is how a login lost what a login before it had saved. Under the lock, a function is handed that object rather than the file. */
export const saveNested = (key, values) => saveConfig(
  (held) => ({ [key]: typeof values === "function" ? values(held[key] ?? {}) : values }),
  (held, given) => ({ ...held, [key]: { ...(held[key] ?? {}), ...given[key] } }),
);

/* Which run this is: the lease's holder and what a session has been shown are both keyed by it. */
export const sessionPath = () => join(configDir("forge"), "session.json");
const sessionSaved = () => readJson(sessionPath())?.session || null;

/* Where an id came from is half the answer, and this is the one place that says so: a second copy
   of this table is how two readers disagree about whose an id is (ISS-445). */
export const INHERITED = "inherited";

/* True of a master working alone as of one that dispatched a wave: the variable is the session's
   whichever it is, so what it costs is said without saying which. */
const INHERITED_MEANS =
  "the Claude Code session this call runs under, and every agent it dispatched carries the same "
  + "value, so an id matching it names that session and not one run";

/** Named without a command: what sets it is a project's business, and this plugin cannot see one. */
export const OWN_ID = `Give each run an id of its own in ${RUN_ID_VAR}.`;

/* Why a lease has this row, and where its value comes from: `session/seat.mjs`. */
export const SEAT = "seat";

const SEAT_MEANS =
  "the seat core knows this token by, one for its whole box or, bound to no box, its whole account, "
  + "so every session and agent writing under the token holds it and an id matching it names no one run";

/** The sources whose id is shared past one run, each said in its own words. */
export const SHARED_SOURCES = [INHERITED, SEAT];
export const sharedMeans = (source) => (source === SEAT ? SEAT_MEANS : INHERITED_MEANS);

/** A tree that names its own run, which is what a run standing in it holds instead of the wave's, and above it the id a run was handed rather than found, which outranks every tree. */
export const WORKTREE = "worktree";
export const ASKED = "asked";
const GRANTED = "granted";

/* The sources that name a run the caller declared: the id it was handed, a tree minted for it, an id a command grants. An inherited, saved, seat or minted one names a session, a box or a machine, which no tracker holds as a run. */
export const DECLARED_SOURCES = [GRANTED, ASKED, WORKTREE];

/* Ordered, first row holding an id wins. Each carries its own `said`, so a row added here needs no
   edit elsewhere; `environment` marks the two a process was handed rather than found, and `granted`
   is neither, being read off an event about a process that has not started. */
const SOURCES = [
  {
    source: GRANTED,
    read: (ev) => idGrantedBy(ev?.tool_input?.command),
    said: () => "FORGE_SESSION_ID — the command this call is judging grants it to the run inside it",
  },
  {
    source: ASKED,
    read: () => process.env.FORGE_SESSION_ID || null,
    said: () => "FORGE_SESSION_ID — this run says which run it is",
    environment: true,
  },
  {
    source: WORKTREE,
    read: (ev) => runHeldWhere(ev).id,
    said: (ev) => `${besideGit(runHeldWhere(ev).at, RUN_ID)} — the tree this write stands in names `
      + "its own run, so no variable had to be carried to it",
  },
  {
    source: SEAT,
    read: () => seatHeld(configDir("forge"), userConfig()),
    said: () => seatSaid(configDir("forge")),
    holding: true,
  },
  {
    source: INHERITED,
    read: () => process.env.CLAUDE_CODE_SESSION_ID || null,
    said: () => `CLAUDE_CODE_SESSION_ID — ${INHERITED_MEANS}. ${OWN_ID}`,
    environment: true,
  },
  {
    source: "event",
    read: (ev) => ev?.session_id || null,
    said: () => "the hook event this call is answering, which names the session that made it",
  },
  {
    source: "saved",
    read: sessionSaved,
    said: () => `${sessionPath()} — this machine's, kept across sessions`,
  },
];

/* Read without minting: a reader asking whose lease this is must not write a file to find out. An
   event outranks the saved id, which outlives a run and would credit one run's reading to another.
   The seat row is a holder's and never a session's: what a session was shown, its consults and its
   scratch stay keyed by the session, which the seat, one per box, would merge. */
export const sessionSourced = (ev = null, { holding = false } = {}) => {
  for (const row of SOURCES) {
    if (row.holding && !holding) continue;
    const id = row.read(ev);
    if (id) return { id, source: row.source, said: row.said(ev), environment: Boolean(row.environment) };
  }
  return { id: null, source: null, said: null, environment: false };
};

export const sessionAsked = () => {
  const { id, environment } = sessionSourced();
  return environment ? id : null;
};

/** The id a lease is written and read under: a session's own where it was handed one, else its seat. */
export const holderSourced = (ev = null) => sessionSourced(ev, { holding: true });

export const sessionHeld = () => holderSourced().id;

export const sessionOf = () => {
  const held = sessionHeld();
  if (held) return held;
  const minted = `machine-${randomUUID()}`;
  try {
    mkdirSync(configDir("forge"), { recursive: true });
    writeJsonPrivate(sessionPath(), { session: minted });
  } catch {
    /* An id that cannot be saved is a holder for this process alone, never a failed call. */
  }
  return minted;
};

export const MINTED = "minted";

/* No row above answered, said in a word: a blank meaning "nobody asked" reads like one a writer forgot. */
export const NO_SESSION = "none";

/* The id a write goes under and where it came from, in one answer, and the one source no row above reads: `sessionOf` saves what it mints, so a source asked for after it would say `saved` about an id that did not exist a call earlier. */
export const sessionWriting = () => {
  const held = holderSourced();
  return held.id ? { id: held.id, source: held.source } : { id: sessionOf(), source: MINTED };
};
