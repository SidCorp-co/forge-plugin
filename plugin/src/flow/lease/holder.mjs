/* What the record proves about the run behind a lease, which the clock never could: the recorded
   process id absent in the place that id was issued, and nothing the project calls a run's own work
   standing in the tree that lease was claimed in. docs/cli/the-dead-holder.md carries every why. */
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync, readlinkSync, statSync } from "node:fs";
import { basename, join } from "node:path";

import { gitEntryAt } from "../../git/checkout-at.mjs";
import { projectWorkPattern } from "../../resolve/settings.mjs";
import { runIdAt } from "../../resolve/session/run-id.mjs";

const BOOT = "/proc/sys/kernel/random/boot_id";
const NAMESPACE = "/proc/self/ns/pid";
const TABLE = "/proc";
const COMMAND = 120;

export const UNKNOWN = "unknown";

export const agentOf = () => process.env.AI_AGENT || UNKNOWN;

/** The host process every agent of a dispatched wave shares, and never the process doing the work. */
export const pidOf = () => process.env.CLAUDE_PID || UNKNOWN;

const SESSION_CHARS = 100;

let named = null;

/* The pane's tmux session where there is one, the Claude Code session id where there is not: core judges a shared holder per holder and session, and refuses a value outside 1..100 characters as malformed (forge ISS-1104). */
export const sessionNameOf = () => {
  if (named === null) {
    const pane = process.env.TMUX && process.env.TMUX_PANE
      ? spawnSync("tmux", ["display-message", "-p", "-t", process.env.TMUX_PANE, "#S"], { encoding: "utf8", timeout: 2000 })
      : null;
    const tmux = pane?.status === 0 ? pane.stdout.trim() : "";
    named = (tmux || String(process.env.CLAUDE_CODE_SESSION_ID ?? "").trim()).slice(0, SESSION_CHARS);
  }
  return named;
};

const read = (how, path) => {
  try {
    return how(path, "utf8").trim();
  } catch {
    return "";
  }
};

const answered = (how) => {
  try {
    return how();
  } catch {
    return null;
  }
};

let here = null;

export const placeOf = () => {
  if (here === null) {
    const boot = read(readFileSync, BOOT);
    const table = read(readlinkSync, NAMESPACE);
    here = boot && table ? `${boot} ${table}` : "";
  }
  return here;
};

/** Whether a lease was written from this call's own host process: the pid it records and the place
 *  that pid was issued in, both this call's. A pid alone names another process on another host,
 *  and a place this call cannot read places nothing (ISS-2205, ISS-3125). */
export const writtenHere = (lease) => pidOf() !== UNKNOWN && lease?.pid === pidOf()
  && Boolean(placeOf()) && lease?.place === placeOf();

const missing = (path) => {
  try {
    lstatSync(path);
    return false;
  } catch (error) {
    return error.code === "ENOENT" || error.code === "ENOTDIR";
  }
};

let standing = null;

export const treeHere = () => {
  if (standing === null) standing = gitEntryAt(process.cwd())?.tree ?? "";
  return standing;
};

const absent = (pid) => {
  const id = Number(pid);
  if (!Number.isInteger(id) || id < 1) return false;
  try {
    process.kill(id, 0);
    return false;
  } catch (error) {
    return error.code === "ESRCH";
  }
};

const parentOf = (pid) =>
  Number(/^PPid:\s*(\d+)$/mu.exec(answered(() => readFileSync(`${TABLE}/${pid}/status`, "utf8")) ?? "")?.[1]) || 0;

const chainOf = (pid) => {
  const seen = [];
  for (let at = pid; at > 1 && !seen.includes(at); at = parentOf(at)) seen.push(at);
  return seen;
};

/* The bound on this call's own work, never a qualification of what is found: reparented work has no host. */
const anothersCall = (pid, below) => !chainOf(pid).some((one) => below.has(one));

const lineOf = (pid) => {
  const line = answered(() => readFileSync(`${TABLE}/${pid}/cmdline`, "utf8"));
  return (line ?? "").replaceAll("\0", " ").trim()
    || (answered(() => readFileSync(`${TABLE}/${pid}/comm`, "utf8")) ?? "").trim();
};

/* One stat of the entry per process and no more: both readings below walk every pid on the
   machine inside a hook's own clock, and each wants the same moment the row carries. */
const bornAt = (pid) => Date.parse(answered(() => statSync(`${TABLE}/${pid}`).ctime.toISOString()) ?? "");

const rowOf = (pid, said, born = bornAt(pid)) => ({
  pid,
  command: said.length > COMMAND ? `${said.slice(0, COMMAND)}…` : said,
  since: Number.isFinite(born) ? new Date(born).toISOString() : null,
});

/* Nothing declared reads as nothing found: every process instead refuses a run's own gate (ISS-1872). */
const declared = (tree) => {
  const said = projectWorkPattern(tree).value;
  return said ? new RegExp(said, "u") : null;
};

const within = (cwd, tree) => cwd === tree || cwd.startsWith(`${tree}/`);

/** Which tree a lease's work stands in: the one this call stands in where that tree mints the holder,
 *  else the checkout `treeHere` recorded on the lease — a name and not an identity across mount
 *  namespaces, so it counts only where the id beside its git directory is still this holder. */
export const treeOf = (lease, at = process.cwd()) => {
  const holder = lease?.holder;
  if (!holder) return null;
  if (runIdAt(at) === holder) return gitEntryAt(at)?.tree ?? null;
  const said = typeof lease.tree === "string" ? lease.tree : "";
  if (!said || !lease.place || lease.place !== placeOf() || runIdAt(said) !== holder) return null;
  return gitEntryAt(said)?.tree ?? null;
};

/** What became of the tree a lease records, read only where its place is this call's own: `gone`
 *  where that path is no longer a checkout's root, `reminted` where it now mints `id`, `held` where
 *  it still mints the lease's holder, and `null` where nothing here can say (ISS-3254). */
export const treeFate = (lease, id) => {
  const said = lease?.tree;
  if (!said || !lease.place || lease.place !== placeOf()) return null;
  /* Absence read off the error, never off a walk that turns every failure into none: a checkout this
     call may not look into is not one that has gone. */
  if (missing(said) || missing(join(said, ".git"))) return "gone";
  if (gitEntryAt(said)?.tree !== said) return null;
  const minted = runIdAt(said);
  if (minted && minted === lease.holder) return "held";
  return minted && minted === id ? "reminted" : null;
};

/** The declared work standing in that tree, none where the tree is idle or the project declares
 *  nothing, and `null` where the reading could not be made — no tree of the lease's own to read, or
 *  no host this call can place its own work against. An empty list says a tree was read. */
export const workUnder = (lease, at = process.cwd(), said = pidOf()) => workIn(treeOf(lease, at), said);

/** The same reading of a tree named by its path, which a tree re-minted for another run still needs. */
export const workIn = (tree, said = pidOf()) => {
  if (!tree) return null;
  const host = Number(said);
  const mine = chainOf(process.pid);
  const seat = Number.isInteger(host) && host >= 2 ? mine.indexOf(host) : -1;
  if (seat < 0) return null;
  const work = declared(tree);
  if (!work) return [];
  const table = answered(() => readdirSync(TABLE));
  /* A process table that would not enumerate is a reading that did not run, not an idle tree. */
  if (!table) return null;
  const ours = new Set(mine);
  const below = new Set(mine.slice(0, seat));
  const found = [];
  for (const name of table) {
    const pid = Number(name);
    if (!Number.isInteger(pid) || pid < 2 || ours.has(pid)) continue;
    const cwd = answered(() => readlinkSync(`${TABLE}/${pid}/cwd`));
    if (!cwd || !within(cwd, tree)) continue;
    const line = lineOf(pid);
    if (!line || !work.test(line) || !anothersCall(pid, below)) continue;
    found.push(rowOf(pid, line));
  }
  return found.sort((one, two) => String(one.since).localeCompare(String(two.since)));
};

/* The one walk both readings below take: every process this call is not itself part of, kept by
   whatever `keep` makes of it, narrowed to what began at or after `since` where one is given, and
   `null` where the table would not enumerate — which is not a turn that left nothing running. */
const walking = (mine, keep) => {
  const table = answered(() => readdirSync(TABLE));
  if (!table) return null;
  const found = [];
  for (const name of table) {
    const pid = Number(name);
    if (!Number.isInteger(pid) || pid < 2 || mine.has(pid)) continue;
    const row = keep(pid, bornAt(pid));
    if (row) found.push(row);
  }
  return found.sort((one, two) => String(one.since).localeCompare(String(two.since)));
};

/* The hooks that run as a turn ends, recognised by the command that starts them and never by when
   they began or whose child they are: the box's `forge-runner hook --event Stop` (or `SubagentStop`)
   and this plugin's own stop gate, read off the argument vector and, where a harness wraps a hook's
   command in a shell, off the words of that shell's `-c` line. A process standing below one is that
   hook's own work (forge ISS-2444). What this wrongly leaves out is a process the turn itself started
   under one of those command lines, the one shape no process table tells from the hook it spells. */
const TURN_ENDS = new Set(["Stop", "SubagentStop"]);
const SHELLS = new Set(["sh", "bash", "dash", "zsh"]);
const RUNNER = "forge-runner";
const EVENT = "--event";

const eventOf = (args) => {
  for (const [at, one] of args.entries()) {
    if (one === EVENT) return args[at + 1] ?? null;
    if (one.startsWith(`${EVENT}=`)) return one.slice(EVENT.length + 1);
  }
  return null;
};

const endsTurn = (words) => words.some((one, at) =>
  (basename(one) === RUNNER && words[at + 1] === "hook" && TURN_ENDS.has(eventOf(words.slice(at + 2))))
  || (one.endsWith("/hooks/gate.mjs") && words[at + 1] === "stop")
  || one.endsWith("/hooks/entries/turn/stop-check.mjs"));

/** Whether an argument vector is a hook that runs as a turn ends. A shell's `-c` line is split into
 *  words and any other argument is not, so a search for that text still standing is not a hook. */
export const stopHookLine = (argv) => {
  const [first, flag, line] = argv;
  const wrapped = SHELLS.has(basename(first ?? "")) && /^-[a-z]*c$/u.test(flag ?? "") && typeof line === "string";
  return endsTurn(wrapped ? [...argv, ...wordsTyped(line)] : argv);
};

/** Every process standing in `tree` that this call is not itself part of, nor a hook that runs as a
 *  turn ends or anything below one. Unlike `workUnder`, nothing here is filtered by what a
 *  project declares its own work to be: a process standing in a worktree is that run's whatever it
 *  is running, so it is read off `cwd` alone and never by guessing at a command line (ISS-1358).
 *  Outside a worktree `cwd` says nothing, which is `startedHere`'s half. */
export const standingIn = (tree, since = 0, chain = chainOf(process.pid)) => {
  const hooks = new Map();
  const hook = (pid) => {
    if (!hooks.has(pid)) hooks.set(pid, stopHookLine(argsOf(pid)));
    return hooks.get(pid);
  };
  return walking(new Set(chain), (pid, born) => {
    if (Number.isFinite(since) && since > 0 && !(born >= since)) return null;
    const cwd = answered(() => readlinkSync(`${TABLE}/${pid}/cwd`));
    if (!cwd || !within(cwd, tree)) return null;
    return chainOf(pid).some(hook) ? null : rowOf(pid, lineOf(pid), born);
  });
};

/* Under this a signature is a word rather than a job — `ls` sits inside `tools` — and matching on
   one would put another run's process in a refusal, which is worse than missing this turn's. */
const IDENTIFYING = 16;

/** A command line as the process table can be matched on, or nothing where it is too short to
 *  identify one. Two things change on the way and no others: a harness re-quotes what it was
 *  handed, and the shell's own punctuation stands where a blank could have. So quoting goes and
 *  those separators become blanks; punctuation inside an argument is part of it and stays, or
 *  `/tmp/job:other` would read as `/tmp/job`, and a blank at each end for the same reason. What
 *  this cannot tell apart is a separator quoted into an argument — a file named `job;other` reads
 *  as two words — the alternative being a shell parser inside a gate that runs at every stop. */
const QUOTING = /['"`\\]/gu;
/* One class, because the two readings below have to call the same characters separators: a word the
   signature ran together and the words this cut apart would otherwise disagree about where one ends. */
const SEPARATOR = "[\\s;|&()<>]";
/* What a dollar opens that a quote can hide inside. */
const OPENS = /[({]/u;
const BREAKS = new RegExp(`${SEPARATOR}+`, "gu");
const BREAK = new RegExp(SEPARATOR, "u");

const signed = (said) => {
  const words = String(said ?? "").replaceAll(QUOTING, "").replace(BREAKS, " ").trim();
  return words.length < IDENTIFYING ? "" : ` ${words} `;
};

/* The double quote that ends the argument standing at `at`: the first one a separator or the end of
   the text follows, since that is where a word ends. None, and the argument runs to the end. */
const closes = (said, at) => {
  for (let by = said.indexOf('"', at); by >= 0; by = said.indexOf('"', by + 1)) {
    if (by + 1 === said.length || BREAK.test(said[by + 1])) return by;
  }
  return said.length;
};

/* The words the shell would have cut out of what the turn typed, in one pass rather than a shell
   parser: a quote holds one word however many blanks are inside it, a backslash takes the character
   after it, and an unquoted separator ends one. An empty quoted word yields none, as an empty
   argument does below. A here-document's body is cut like any other text, so a command line written
   into one is still read as a command the turn ran — the shell feeds such a body to an interpreter
   as often as it writes it to a file, and telling those apart is the parser this refuses to be. */
const wordsTyped = (said) => {
  const words = [];
  let word = "";
  let quote = "";
  /* Whether a backslash escapes where we stand, and whether the character just read was the `$`
     that turns the apostrophe after it into a quote a backslash reaches inside. */
  let escapes = true;
  let dollar = false;
  const end = () => {
    if (word) words.push(word);
    word = "";
  };
  for (let at = 0; at < said.length; at += 1) {
    const one = said[at];
    /* Where it escapes, a backslash takes the character after it, and before a newline it takes the
       newline too: a command continued on the next line is one word list and not two. Inside a
       plain apostrophe it escapes nothing; inside `$'…'` it reaches even the apostrophe, which is
       what keeps that whole argument one word. */
    if (one === "\\" && escapes && at + 1 < said.length) {
      at += 1;
      if (said[at] !== "\n") word += said[at];
      dollar = false;
    } else if (quote) {
      /* Inside a double quote the character that closes the argument is free to sit inside a
         substitution or an expansion, and nothing short of a shell reads where those end. So the
         walk stops taking the next quote for the close and takes the next one a separator follows,
         a closing quote being the end of a word where one inside a substitution is not. It can
         still land either side of the real close, and the bound that holds is not this rule but
         the arm below, which asks the signature as well: a word cut wrong leaves a match the
         signature already made, and never makes one. */
      if (quote === '"' && (one === "`" || (one === "$" && OPENS.test(said[at + 1] ?? "")))) {
        const end = closes(said, at);
        word += said.slice(at, end);
        at = end - 1;
      } else if (one === quote) {
        quote = "";
        escapes = true;
      } else {
        word += one;
      }
      dollar = false;
    } else if (one === "'" || one === '"') {
      quote = one;
      escapes = one === '"' || dollar;
      dollar = false;
    } else if (BREAK.test(one)) {
      end();
      dollar = false;
    } else {
      word += one;
      dollar = one === "$";
    }
  }
  end();
  return words;
};

/* The argument boundaries the kernel keeps, which the joined line loses. `comm` where there is no
   command line, as `lineOf` does, and it is one word — every kernel thread is, and the floor above
   drops them all. */
const argsOf = (pid) => {
  const said = (answered(() => readFileSync(`${TABLE}/${pid}/cmdline`, "utf8")) ?? "").split("\0").filter(Boolean);
  if (said.length) return said;
  const comm = (answered(() => readFileSync(`${TABLE}/${pid}/comm`, "utf8")) ?? "").trim();
  return comm ? [comm] : [];
};

/* Three shapes this leaves unsettled, stated rather than promised away. A command a wrapper execs
   out of a quoted argument fills one word exactly as a reader's pattern does, so a wait launched
   that way is read as text and is not found — every route `forge hooks --how polling` names types
   its words unquoted and keeps its attribution. A line of one word is the same shape quoted or not,
   so a process whose whole line is a single word the turn merely named is still read as this
   turn's. And a word joined across a continuation inside it is one word here and two to the
   signature, which the arm below asks for as well, so a command typed that way is not found either
   — as it was not before this narrowing. */
const partOf = (argv, words) =>
  argv.length > 0 && words.some((one, at) => argv.every((two, by) => words[at + by] === two));

/* Either way round, because a wrapper's line holds the whole command and a leaf left by a shell
   that exited holds a part of it — `npm run check` out of the line that put it in the background. The second way round then asks a second thing, that the process's own arguments
   stand as consecutive *words* the turn typed and not merely somewhere inside its text: a line cut
   out by a shell was words, and one handed to something whole was an argument, which is what a
   reader of the process table or an echo into a note does with another run's line (ISS-2062). Both
   and not either, so what matches here is always a subset of what the signature alone matched. */
const sameJob = (own, one) =>
  own.sign.includes(one.sign) || (one.sign.includes(own.sign) && partOf(own.argv, one.words));

/** Every process still standing that this turn started, matched by the calls the turn itself made
 *  rather than by where the process stands: a wait needs no `cd`, so it keeps the session's working
 *  directory, which for a delegated run is the checkout its worktree was cut from and not the
 *  worktree; and two runs sharing one host share that directory, their ancestry and their
 *  environment, so only the turn's own record tells one's process from the other's (ISS-2051).
 *
 *  Each call is `{ said, from, to }` — the command, and the window the turn's own records put
 *  around the moment it made that call. What makes a command and a process one job is the predicate
 *  above, on the signature the shell a harness wraps a command in carries whole and on the words a
 *  leaf that shell left stands as; the window is what then tells two runs that ran the *same*
 *  command apart, each having begun its own inside its own call. Two runs that began the identical
 *  command inside the one window are the residue no process table can split, and this names both
 *  rather than guessing between them. */
export const startedHere = (calls, mine = new Set(chainOf(process.pid))) => {
  const wanted = [];
  for (const one of calls ?? []) {
    const sign = signed(one?.said);
    if (!sign) continue;
    wanted.push({
      said: one.said,
      sign,
      words: wordsTyped(String(one.said ?? "")),
      from: Number.isFinite(one?.from) ? one.from : 0,
      to: Number.isFinite(one?.to) ? one.to : Infinity,
    });
  }
  if (!wanted.length) return [];
  return walking(mine, (pid, born) => {
    if (!Number.isFinite(born)) return null;
    const argv = argsOf(pid);
    const own = { argv, sign: signed(argv.join(" ")) };
    if (!own.sign) return null;
    const hit = wanted.find((one) => born >= one.from && born <= one.to && sameJob(own, one));
    /* The command the turn typed and never the process's own line: where the process is the shell
       a harness wrapped that command in, its line is the harness's preamble, and where it is the
       leaf that shell left, its line is a fragment. Both are answered by what was asked for. */
    return hit ? rowOf(pid, hit.said, born) : null;
  });
};

/* Both halves or neither: the recorded id is the host a wave shares and a host exits while the
   release it started keeps running, so its absence proves the run gone only where that run's tree
   holds none of its declared work. A reading that could not be made is not one that found nothing,
   and leaves the lease to its duration (ISS-1903). */
export const holderGone = (lease, at = placeOf(), { asserted = false } = {}) => {
  if (!lease?.place || lease.place !== at || !absent(lease.pid)) return false;
  if (asserted) return true;
  const work = workUnder(lease);
  return work !== null && work.length === 0;
};

export const holderGoneSaid = (lease, at = process.cwd(), { asserted = false } = {}) =>
  `Process id ${lease.pid}, which that lease records as the host its holder ran under, is not `
  + `running where the lease was taken — the same kernel boot and the same process table this call `
  + `stands in — and ${asserted
    ? "you have established that no run is under this lease"
    : `nothing this project calls a run's own work is standing in ${treeOf(lease, at) ?? "that lease's own tree"}`}`
  + `, so the run behind it is gone.`;
