// Refuse the shell commands whose damage cannot be undone, and teach the one that launders a finding
// into a green run. Narrow on purpose: a guard refusing too much gets disabled — how/bash-guard.md.
// It also teaches the two shapes of a poll — a wait that sleeps, and one read of a log typed again
// with nothing done between — which lose nothing and cost a turn per wake-up: how/polling.md.

import { gitProbe, probeMs } from "../../src/hooks/git-probe.mjs";
import { NOTHING, logRead, logsIn } from "../../src/hooks/log-reads.mjs";
import { WAIT_COMMAND } from "../../src/hooks/wait-idiom.mjs";
import { treeNamed } from "../../src/git/tree-named.mjs";
import { GIT_GLOBALS, LITERALS, NOWHERE, RUNS, askedAlready, bodiless, clearNote, context, deny, gitTreeOf, handedIn, literal, note, noted, remaining, standsIn, startsAt, unwrapped, waitsIn, how, done } from "../_hook.mjs";
import { readerKey, sayOnce } from "../../src/shown/ledger.mjs";
import { refMoveIn } from "../../src/git/ref-move.mjs";
import { remoteCommand } from "../../src/hooks/shell/ssh.mjs";

/* Seven refusals in three days were `git add -A <paths>`, told they staged the whole tree: a pathspec bounds `-A` to what is under it, and only `.` is everything. A redirect is not a path. `git -C other stash` and `git -c k=v add -A` are the verb with a global before it. */
const GIT = String.raw`^(?:\S*\/)?git\s+` + GIT_GLOBALS;
const stagesEverything = (one) => {
  const rest = new RegExp(`${GIT}add\\b(.*)$`, "u").exec(one)?.[1];
  if (rest === undefined) return false;
  const tokens = rest.split(/\s+/u).filter(Boolean).map((t) => t.replace(/['"]/gu, ""));
  const paths = [];
  const flags = [];
  let past = false;
  for (let at = 0; at < tokens.length; at += 1) {
    const t = tokens[at];
    if (t === "--") past = true;
    else if (/^\d*[<>]{1,2}(?:&\d)?$/u.test(t)) at += 1;
    else if (!past && /^-/u.test(t)) flags.push(t);
    else if (!/^\d*[<>]/u.test(t)) paths.push(t.replace(/^(?:\.\/+\.?|:\/|:\(top\))$/u, "."));
  }
  if (flags.some((t) => t === "--dry-run" || /^-[a-zA-Z]*n[a-zA-Z]*$/u.test(t))) return false;
  return paths.includes(".") || (paths.length === 0 && flags.some((t) => /^(?:--all|-[a-zA-Z]*A[a-zA-Z]*)$/u.test(t)));
};

/* The stash subcommands that leave the working tree and the stack as they were: `create` writes a
   commit object and stores it nowhere. Every other one, the bare form a push, moves one of the two. */
const LEAVES_BOTH = new Set(["list", "show", "create"]);
const LEFT_ALONE = [...LEAVES_BOTH].map((sub) => `\`git stash ${sub}\``).join(", ").replace(/, (?=[^,]*$)/u, " and ");
/* The word after the verb, so `show>out` is `show`; a flag, a redirect or nothing is the bare push. */
const movesTheStash = (one) => {
  const rest = new RegExp(`${GIT}["']?stash["']?(?![\\w-])(.*)$`, "u").exec(one)?.[1];
  if (rest === undefined) return false;
  const next = /^\s*["']?([\w-]*)/u.exec(rest)[1];
  return !LEAVES_BOTH.has(next);
};

const UPDATE_REF = new RegExp(`${GIT}["']?update-ref["']?(?![\\w-])(.*)$`, "u");

/* Each rule's `instead` is a sentence of its own, and the refusal leads with it after a dash. */
const lead = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/* The span that tripped a rule, as a repeat quotes it: one line, and short enough to stay one. */
const SPAN_CAP = 80;
const spanOf = (said) => {
  const one = String(said).replace(/\s+/gu, " ").replaceAll("`", "'").trim();
  return one.length > SPAN_CAP ? `${one.slice(0, SPAN_CAP - 1)}\u2026` : one;
};

// cm:why kernel: each rule but the two marked `teaches` takes processes or uncommitted work nothing restores (FR-08); lint-fix and sleep-in-wait are a way of working, taught (AC-08-1-2, NFR-11)
const RULES = [
  {
    name: "lint-fix",
    teaches: true,
    // `--fix-type` writes too; `--fix-dry-run` writes nothing and is how you see the diff first. A runner keeps its command as arguments and is not in the shared grammar; a path names it too.
    pattern: new RegExp(
      String.raw`^(?:\S*\/)?(?:(?:npx|pnpm\s+exec|yarn\s+run|bunx)\s+)?(?:\S*\/)?` +
        String.raw`(?:eslint|(?:npm|pnpm|yarn)\s+(?:run\s+)?lint\S*)\b[^|;&]*--fix(?:-type)?(?![\w-])`,
    ),
    cause:
      "--fix rewrites the source until the checker stops reporting: the check is answered rather " +
      "than the code, and no judgement is recorded about which findings were real.",
    instead:
      "Fix each finding at its source. Adopting a new formatting rule is the one case the sweep " +
      "is the point, and that is the user's decision to make first.",
  },
  {
    name: "kill-by-name",
    // A remote host's processes are as much another session's as this box's: ssh's command is read too (ISS-2380).
    remote: true,
    pattern: /^(?:\S*\/)?(?:pkill|killall)\b/u,
    cause:
      "pkill and killall select by name, so they match every process whose name fits — " +
      "including the ones the user has been running since before this session.",
    instead:
      "Find the one process you mean (`lsof -ti :PORT`, `pgrep -f <exact>`), confirm the pid " +
      "is the one you established you may stop, then `kill <pid>`.",
  },
  {
    name: "stage-everything",
    pattern: { test: stagesEverything },
    atStake: "dirty",
    cause:
      "git add -A stages everything in the tree, including work in progress that is not yours " +
      "and probes you meant to throw away.",
    instead: "Stage the paths you changed, explicitly.",
  },
  {
    name: "shared-stash",
    pattern: { test: movesTheStash },
    atStake: "shared",
    cause:
      "The stash stack belongs to the repository, not to this worktree, and this repository has " +
      "more than one worktree. A stash pushed in one tree is what a pop in another takes, so this " +
      "call can hand your work to a session working elsewhere, or apply theirs over your files.",
    instead:
      "Copy the one file aside and restore it afterwards, or cut a second `git worktree` at the base " +
      `to read the old version there. ${LEFT_ALONE} move nothing and stay allowed.`,
  },
  {
    name: "stash-reverts",
    pattern: { test: movesTheStash },
    atStake: "dirty",
    cause:
      "git stash silently reverts the working tree, so everything read afterwards reports about " +
      "code that is no longer there.",
    instead:
      "Copy the file aside to undo a probe, or cut a second `git worktree` at the base to read the old version there.",
  },
  {
    name: "checkout-path",
    pattern: new RegExp(`${GIT}checkout\\s+["']?(?:--\\s+\\S|-{2}\\s|\\S+\\.\\w)`, "u"),
    atStake: "dirty",
    cause:
      "git checkout of a tracked path discards uncommitted work with no history to restore it from.",
    instead: "Copy the file aside first, or make the change you actually want.",
  },
  {
    name: "reset-hard",
    pattern: new RegExp(`${GIT}reset\\s+["']?--hard\\b`, "u"),
    atStake: "dirty",
    cause: "git reset --hard discards every uncommitted change in the tree at once.",
    instead: "Reset the specific paths, or commit first so the state is recoverable.",
  },
  {
    name: "sleep-in-wait",
    teaches: true,
    pattern: /^(?:\S*\/)?sleep(?=\s|$)/u,
    needsWait: true,
    topic: "polling",
    cause:
      "A sleep inside a wait polls: every wake-up is a turn spent asking, and a wait longer than "
      + "the shell tool's ten-minute cap ends with the state it was waiting on lost. Backgrounding "
      + "this same loop is no way out: that moves the poll off the turn budget and the answer "
      + "out of reach together, a backgrounded call coming back to nobody.",
    instead:
      "Wait with a call that comes back to you. Where the work provides a verdict call, take that: "
      + "it returns the decision. Otherwise run the work in the foreground under the "
      + "tool's own timeout, up to that ten-minute cap. Work already running, which you cannot go "
      + `back and relaunch, is waited on with \`${WAIT_COMMAND}\`: `
      + "`0` is that pid gone, `124` the deadline, anything else the wait itself failing. Past the "
      + "cap, put the same condition on `Monitor`, watching what produces the answer as well as the "
      + "file, where the line the command prints is the answer.",
  },
];

/** A git rule only bites when there is uncommitted work to lose. True on any doubt: if git cannot answer, the safe reading is that something is at stake. */
function treeIsDirty(cwd) {
  const said = gitProbe(["status", "--porcelain"], { cwd: cwd || undefined, ms: probeMs(remaining()) });
  if (!said) return true;
  if (said.status !== 0) return false; // not a repository: the rule has nothing to protect
  return said.out.trim() !== "";
}

/** How many worktrees share this repository's stash stack, a stale entry included since the verb reports one. One on any doubt: a refusal invented from a failed probe reads as noise. */
function worktreeCount(cwd) {
  const said = gitProbe(["worktree", "list", "--porcelain"], { cwd: cwd || undefined, ms: probeMs(remaining()) });
  if (said?.status !== 0) return 1;
  return Math.max(1, said.out.split("\n").filter((line) => line.startsWith("worktree ")).length);
}

/* A handed program keeps its interpreter's position, so it inherits that point's moves: hence the pad. */
const instructions = (given) => {
  const handed = [];
  const held = (body, at, runner) => {
    const given = handedIn(body, runner);
    if (!given) return body.replace(LITERALS, " ");
    handed.push(...given.map((text) => ({ text, at })));
    return " ";
  };
  const outer = bodiless(given, held).replace(
    RUNS,
    (all, runner, body, at) => held(literal(body), at, runner) && " ".repeat(all.length),
  );
  return { outer, handed, held };
};

/* The tree it names, placed against each cwd `standsIn` allows. Memoised: one deadline for all rules.
   A cwd nobody can name leaves the tree unnamed too, unless the command spells an absolute one. */
const GLOBALS = new RegExp(String.raw`^(?:\S*\/)?git\s+` + GIT_GLOBALS, "u");
const treesOf = (one, cwd) => {
  const named = gitTreeOf(GLOBALS.exec(one.said)?.[0]);
  const base = cwd || process.cwd();
  one.trees ??= [...new Set(standsIn(one.source, one.at).map((moved) => treeNamed(moved, named, base)))];
  return one.trees;
};

/* A refusal a developer cannot act on gets worked around, and doubt is not in the rule's own instead. */
const UNSURE =
  " This call could run in more than one tree — a `cd` before `;` or `||` may have failed, so the"
  + " shell may still be standing where it started — and one of them has uncommitted work. Join them"
  + " with `&&`, which runs the command only where the `cd` succeeded, and the tree is certain.";
/* And a tree the text does not name is one at stake, the way `treeIsDirty` reads a tree git cannot
   answer about — so the refusal has to say the reading failed, not leave a clean checkout looking guilty. */
const UNNAMED =
  " Which tree this runs in cannot be read from the command — `cd -`, a bare `cd` and a path built"
  + " from a variable name no directory this reading can check — so it is treated as having"
  + " uncommitted work. Spell the directory out: `cd <path> && \u2026`.";

/* The memory this gate keeps between calls, under the stamp room: what the last one read, and nothing
   else. A tool call this gate is registered for that is not a shell is something done, so it clears. */
const POLLED = "polled";

/* Keyed by `logRead`, which is where what the key is made of is decided. An inert call leaves the
   memory alone, which is the point of it; a refusal clears it, so this says a thing once and the call
   it could not judge — the log finished between the two — is one turn away. */
const readAgain = (ev, said) => {
  const key = logRead(said);
  const before = noted(ev, POLLED);
  if (key && key === before) {
    note(ev, POLLED, "");
    return logsIn(said);
  }
  if (key !== NOTHING) note(ev, POLLED, key ?? "");
  return null;
};

/* Where each command starts, because a rule quoted in an argument is data: `echo "git stash"` prints.
   A `-c` body is promoted first — the shell it names runs what is inside as commands of its own. */
const startsIn = (command) => {
  const { outer, handed, held } = instructions(command);
  /* A program heredoc inside a `-c` body is handed as one outside it is. Its place is its offset in the body, no later than where it stands, so the `cd`s it is read under all ran before it, if not every one of them. */
  const text = unwrapped(outer, held);
  return [
    ...startsAt(text).map(({ said, at }) => ({ said, source: text, at })),
    ...handed.flatMap((one) => startsAt(unwrapped(one.text)).map(({ said }) => ({ said, source: outer, at: one.at }))),
  ];
};

/* What each ssh call hands the remote shell, read as commands there, an ssh inside one included, a few hops deep. Marked `remote` and read only by a rule that says it reads them: the git rules judge the tree this call stands in, and a remote `git reset --hard` has no part of that tree. */
const HOPS = 4;
const remoteStarts = (run) => {
  const out = [];
  let from = run;
  for (let hop = 0; hop < HOPS && from.length; hop += 1) {
    from = from.flatMap((one) => {
      const command = remoteCommand(one.said);
      return command ? startsIn(command).map((inner) => ({ ...inner, remote: true })) : [];
    });
    out.push(...from);
  }
  return out;
};

export const run = (ev) => {
  if (ev.tool_name !== "Bash") {
    clearNote(ev, POLLED);
    done();
  }
  const here = startsIn((ev.tool_input ?? {}).command ?? "");
  if (!here.length) done();
  const run = [...here, ...remoteStarts(here)];

  const answered = new Map();
  const dirty = (tree) => {
    if (tree === NOWHERE) return true;
    if (!answered.has(tree)) answered.set(tree, treeIsDirty(tree));
    return answered.get(tree);
  };
  /* A tree the text does not name is left to the dirty reading, which already treats it as at stake. */
  const counted = new Map();
  const shared = (tree) => {
    if (tree === NOWHERE) return false;
    if (!counted.has(tree)) counted.set(tree, worktreeCount(tree) > 1);
    return counted.get(tree);
  };
  /* One reading of the waits per text, shared by every candidate: the offsets `startsAt` gave are
     into the same text, so a `sleep` is inside a wait exactly where its own start is. */
  const waited = new Map();
  const inWait = (one) => {
    if (!waited.has(one.source)) waited.set(one.source, waitsIn(one.source));
    return waited.get(one.source).some(([from, to]) => one.at >= from && one.at < to);
  };
  /* At most one reading gates a rule, and the doubt suffixes below are written about the dirty one. */
  const AT_STAKE = { dirty, shared };
  const taught = [];
  // cm:why a teaching is said once a session per rule, and stamped only once no refusal below answers the call
  const teach = (name, text) => {
    if (!askedAlready(ev, `taught ${name}`, "bash-guard", { set: false })) taught.push({ name, text });
  };
  for (const { name, pattern, cause, instead, atStake, needsWait, topic, teaches, remote } of RULES) {
    const hits = run.filter((one) => (remote || !one.remote) && pattern.test(one.said) && (!needsWait || inWait(one)));
    if (!hits.length) continue;
    if (teaches) {
      teach(name, `${instead}\n\n\`${spanOf(hits[0].said)}\`: ${cause} Said once a session.${how(topic || "bash-guard", name)}`);
      continue;
    }
    const asks = AT_STAKE[atStake];
    /* The hit that answered, and not the last one read: the refusal is about that one, its trees and its span. */
    const hit = asks ? hits.find((one) => treesOf(one, ev.cwd).some(asks)) : hits[0];
    if (!hit) continue;
    const found = asks ? treesOf(hit, ev.cwd) : null;
    const doubt = atStake === "dirty" ? found : [];
    const unsure = doubt.includes(NOWHERE) ? UNNAMED : (doubt.length > 1 ? UNSURE : "");
    /* The route first, lower-cased onto the marker so the marker is never a sentence on its own. */
    const full = { lead: `Refused — ${lead(instead)}${unsure}`, body: cause };
    const shape = `\`${spanOf(hit.said)}\`: ${lead(instead)}${unsure}`;
    deny(sayOnce(readerKey(ev), "bash-guard", full, { route: topic || "bash-guard", shape, cause: `bash-guard/${name}` }));
  }

  // cm:why kernel: a ref moved under a checked-out tree loses commits and uncommitted work nothing restores (FR-08)
  /* A ref moved under a checked-out tree: judged per tree the call could run in, since each is its own repository. */
  for (const one of here) {
    const rest = UPDATE_REF.exec(one.said)?.[1];
    if (rest === undefined) continue;
    const said = treesOf(one, ev.cwd).map((tree) => refMoveIn(rest, tree, remaining)).find(Boolean);
    if (!said) continue;
    const full = { lead: `Refused — ${lead(said.instead)}`, body: said.cause };
    const shape = `\`${spanOf(one.said)}\`: ${lead(said.instead)}`;
    deny(sayOnce(readerKey(ev), "bash-guard", full, { route: "bash-guard", shape, cause: "bash-guard/ref-move" }));
  }

  // cm:why taught, not refused: a read typed again loses nothing and costs a turn, a way of working (NFR-11)
  const again = readAgain(ev, (ev.tool_input ?? {}).command ?? "");
  if (again) {
    taught.push({
      text: "Wait on the work writing it with one call that comes back to you, its own verdict call "
      + `or \`${WAIT_COMMAND}\` on the pid writing it, if it is still running. If it has already ended, `
      + "the read before this one came too early: ask the finished log what you now want to know, which "
      + "is a different question. This rule says a thing once: the same read after this one is new again.\n\n"
      + `This is the read before it, typed again with nothing done between: ${again.join(", ")}. `
      + `A read repeated with nothing between it and the last one is a wait spent asking.${how("polling", "read-again")}`,
    });
  }
  if (!taught.length) done();
  for (const { name } of taught) if (name) askedAlready(ev, `taught ${name}`, "bash-guard");
  context(taught.map((one) => one.text).join("\n\n"));
};
