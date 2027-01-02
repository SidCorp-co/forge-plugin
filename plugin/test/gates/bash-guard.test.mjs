/* The event on stdin and the decision on stdout, as Claude Code calls it. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";

import { appendedLine } from "../../src/refusal.mjs";
import { agentRefusal, callHook, cleanRepo, dirtyRepo, homeEnv, projectRoom, tempRoom } from "../fixtures.mjs";
import { assertRouteFirst } from "../fixtures/route-first.mjs";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "hooks", "entries", "bash-guard.mjs");
const HOME = homeEnv("bash-guard");

/* The git rules stand down on a clean tree, so the fixtures bring their own dirty one. */
const DIRTY = dirtyRepo();
/* The session travels, because one rule here is about what the call before this one in it did, and
   another is about what this one was already shown. It is handed over in the environment as well as
   on the event: the stamps key on the event's id and the shown ledger on the id the run was handed,
   which outranks it, so a case naming only one of the two would have the gate keyed on neither. */
const decideIn = (session, command, tool = "Bash") => {
  const env = { ...HOME, FORGE_SESSION_ID: session };
  const run = callHook(HOOK, { session_id: session, tool_name: tool, tool_input: { command }, cwd: DIRTY }, env);
  assert.equal(run.status, 0, run.stderr);
  if (!run.stdout.trim()) return { allowed: true, taught: "" };
  const answer = JSON.parse(run.stdout).hookSpecificOutput;
  return { allowed: answer.permissionDecision !== "deny", reason: answer.permissionDecisionReason, taught: answer.additionalContext ?? "" };
};

const decide = (command) => decideIn(randomUUID(), command);

/* A teaching lets the call run and says the route on the same channel a refusal would have used. */
const taughtBy = (command, session = randomUUID()) => {
  const run = decideIn(session, command);
  assert.equal(run.allowed, true, `${command} was refused, and it is taught: ${run.reason}`);
  return run.taught;
};

/* Assembled: the guard reads this suite's own command line when a shell writes the file. */
const STAGE_ALL = `git ${"add"} -A`;
const BY_NAME = `pk${"ill"} -f node`;
const SPAWNING = `sub${"process"}.run`;

test("the command itself is refused, and the refusal names the rule and a way out", () => {
  const { allowed, reason } = decide(`${STAGE_ALL} && git commit -m done`);
  assert.equal(allowed, false);
  assert.match(reason, /stages everything in the tree/u);
  assert.match(reason, /^Refused — stage the paths you changed/u);
  assert.match(reason, /forge hooks --how bash-guard/u);
  assert.equal(decide(BY_NAME).allowed, false, "selects by name, so it is not the pid you meant");
});

/* ISS-2380, FB-1820: a pattern mistyped into `ssh HOST 'pkill -f …'` killed another project's test job on a shared box. ssh hands its words past the destination to the remote shell as one command, so a kill by name there is the same act as one typed here, and is refused in the same words. */
test("a kill by name ssh hands the remote shell is refused as a local one is", () => {
  const [kill] = BY_NAME.split(" ");
  const every = `kill${"all"} node`;
  /* The gate's own words: a compound command is also told nothing in it ran, which is the harness's line and not the rule's. */
  const own = (reason) => reason?.split("\n\n").filter((part) => !appendedLine(part)).join("\n\n");
  const local = own(decide(BY_NAME).reason);
  const remote = {
    "single quotes": `ssh box '${BY_NAME}'`,
    "double quotes": `ssh box "${BY_NAME}"`,
    unquoted: `ssh box ${BY_NAME}`,
    "options before the host": `ssh -p 22 u@box '${BY_NAME}'`,
    "a cluster ending in a value letter": `ssh -tp 22 -i ~/.ssh/k -o BatchMode=yes u@box '${BY_NAME}'`,
    "an attached value": `ssh -p22 -lroot box '${BY_NAME}'`,
    "an option after the host": `ssh box -t '${BY_NAME}'`,
    "a pathed ssh behind sudo": `sudo /usr/bin/ssh box '${BY_NAME}'`,
    killall: `ssh box '${every}'`,
    "after cd and &&": `ssh box 'cd /srv/app && ${BY_NAME}'`,
    "after cd and ;": `ssh box "cd /srv/app; ${BY_NAME}"`,
    "behind sudo": `ssh box 'sudo ${BY_NAME}'`,
    "behind sudo with its options": `ssh box sudo -u app ${BY_NAME}`,
    "inside bash -c": `ssh box "bash -c '${BY_NAME}'"`,
    "inside sh -c": `ssh box 'sh -c "${kill} -f node"'`,
    "a hop further": `ssh jump "ssh box '${BY_NAME}'"`,
    "ssh behind timeout": `timeout 10 ssh box '${BY_NAME}'`,
    "ssh behind nice": `nice ssh box '${BY_NAME}'`,
    "behind timeout": `ssh box 'timeout 10 ${BY_NAME}'`,
    "behind nice with its adjustment": `ssh box "nice -n 10 ${every}"`,
    "after a local command": `cd /tmp && ssh box '${BY_NAME}'`,
  };
  const missed = Object.entries(remote).filter(([, command]) => own(decide(command).reason) !== local).map(([label]) => label);
  assert.deepEqual(missed, [], "each is refused, in the words a local one is");
});

test("an ssh command that only names a kill by name stays allowed, and a remote git is not judged by this tree", () => {
  const [kill] = BY_NAME.split(" ");
  for (const command of [`ssh box 'grep ${kill} file'`, `ssh box grep ${kill} file`, `ssh box "echo ${BY_NAME}"`, `ssh -o ${kill}=x box ls`, `ssh ${kill}`, `echo ssh box '${BY_NAME}'`]) {
    assert.ok(decide(command).allowed, `${command} only mentions it`);
  }
  const reset = `git ${"reset"} --hard`;
  assert.equal(decide(reset).allowed, false, "the tree this suite stands in has uncommitted work");
  for (const command of [`ssh box '${reset}'`, `ssh box "cd /srv && ${reset}"`, `ssh box ${reset}`]) {
    assert.deepEqual(decide(command), { allowed: true, taught: "" }, `${command} resets the remote tree, not this one`);
  }
});

test("a kill by name typed here, or in a shell's -c body here, is refused as it was", () => {
  const [kill] = BY_NAME.split(" ");
  for (const command of [BY_NAME, `kill${"all"} node`, `bash -c '${BY_NAME}'`, `sh -c "${kill} -f node"`, `cd /tmp && ${BY_NAME}`, `sudo ${BY_NAME}`]) {
    assert.equal(decide(command).allowed, false, command);
  }
});

/* ISS-182: timeout and nice run the program after them as sudo does, so a kill by name behind either, its options and timeout's duration read past, is the same act and refused in the same words. ISS-189: setsid, ionice and stdbuf likewise, each read through because its row of the wrappers' table says so, here and over ssh. */
test("a kill by name behind timeout, nice, setsid, ionice or stdbuf is refused in the words a bare one is", () => {
  const every = `kill${"all"} node`;
  const own = (reason) => reason?.split("\n\n").filter((part) => !appendedLine(part)).join("\n\n");
  const local = own(decide(BY_NAME).reason);
  const wrapped = [
    `timeout 10 ${BY_NAME}`, `timeout -s KILL 5 ${every}`, `timeout --signal=TERM -k 2 --preserve-status 30s ${BY_NAME}`,
    `timeout --foreground -v --kill-after=1 1m ${every}`, `timeout -- 10 ${BY_NAME}`,
    `nice ${BY_NAME}`, `nice -n 10 ${every}`, `nice -n10 ${BY_NAME}`, `nice -5 ${every}`, `nice --adjustment=3 ${BY_NAME}`,
    `sudo nice -n 5 timeout 10 ${BY_NAME}`,
    `setsid ${BY_NAME}`, `setsid -w -f ${every}`, `stdbuf -oL ${BY_NAME}`, `stdbuf -i 0 --output=L -e L ${every}`,
    `ionice -c3 ${BY_NAME}`, `ionice -c 2 -n 7 ${every}`, `ionice --class=idle ${BY_NAME}`, `setsid stdbuf -oL ionice -c3 ${BY_NAME}`,
    `ssh box 'setsid ${BY_NAME}'`, `ssh box "stdbuf -oL ${every}"`, `ssh box ionice -c3 ${BY_NAME}`, `setsid ssh box '${BY_NAME}'`,
  ];
  const missed = wrapped.filter((command) => own(decide(command).reason) !== local);
  assert.deepEqual(missed, [], "each is refused, in the words a bare one is");
  for (const command of [`timeout 10 grep ${BY_NAME.split(" ")[0]} file`, "nice make", "timeout 5 nice -n 2 make test",
    `setsid grep ${BY_NAME.split(" ")[0]} file`, "stdbuf -oL make test", "ionice -c3 make", "setsid -f node server.mjs", `ssh box 'stdbuf -oL tail -f log'`]) {
    assert.ok(decide(command).allowed, `${command} kills nothing by name`);
  }
});

/* AC-10-5-2. The call is still refused, because a session shown nothing cannot tell a block from a
   pass; what it is spared is a paragraph it has already read this session. Nothing about the command
   is lost with it — the cause, the instead and the topic are the rule's, not the call's. */
test("a rule this session already read in full is refused again in one line", () => {
  const session = randomUUID();
  const first = decideIn(session, `${STAGE_ALL} && git commit -m done`);
  assert.equal(first.allowed, false);
  assert.match(first.reason, /stages everything in the tree/u, "the first refusal is the whole paragraph");
  const again = decideIn(session, `${STAGE_ALL} && git commit -m again`);
  assert.equal(again.allowed, false, "the second call is refused just the same");
  assert.equal(again.reason.split("\n").length, 1, "and its reason is one line");
  assert.match(again.reason, /^Refused again/u, "which still reads as a refusal");
  assert.match(again.reason, /forge hooks --how bash-guard/u, "and names where the reason and escape are");
  const other = decideIn(randomUUID(), `${STAGE_ALL} && git commit -m fresh`);
  assert.match(other.reason, /stages everything in the tree/u, "another session is owed the whole of it");
});

/* As the harness calls a subagent's hook. */
const WAVE_HOME = homeEnv("bash-guard-wave");
const asAgent = (agent, command, { cwd = DIRTY, session = "the-dispatcher" } = {}) =>
  agentRefusal(HOOK, { session, agent, tool_name: "Bash", tool_input: { command }, cwd }, WAVE_HOME);

/* AC-10-5-5, through the hook. Every sighting on ISS-1028 was this: a sibling of one wave was told it
   had read a paragraph only another agent of the wave was shown, and so never learned the rule. */
test("an agent is shown a rule's whole paragraph that only a sibling agent of its session read", () => {
  const session = randomUUID();
  const first = asAgent("agent-one", `${STAGE_ALL} && git commit -m one`, { session });
  assert.match(first, /stages everything in the tree/u, "the first agent reads the paragraph");
  const sibling = asAgent("agent-two", `${STAGE_ALL} && git commit -m two`, { session });
  assert.match(sibling, /stages everything in the tree/u, "and so does its sibling, which never saw it");
  assert.doesNotMatch(sibling, /^Refused again/u, "with no claim that it was already shown");
});

/* The tree's own id is the other key a run fell to, and a dispatcher and a resumed run share a tree. */
test("two agents standing in one tree that names one run are each shown the paragraph", () => {
  const tree = dirtyRepo();
  writeFileSync(join(tree, ".git", "forge-run-id"), `iss-1-${randomUUID().slice(0, 8)}\n`);
  const session = randomUUID();
  const first = asAgent("in-tree-one", `${STAGE_ALL} && git commit -m one`, { session, cwd: tree });
  assert.match(first, /stages everything in the tree/u);
  const second = asAgent("in-tree-two", `${STAGE_ALL} && git commit -m two`, { session, cwd: tree });
  assert.match(second, /stages everything in the tree/u, "the tree's id discharges nothing for another agent");
});

/* AC-10-5-2's line, and what it now carries: the span that tripped the rule, the rule's own instead
   and its name, so the repeat is acted on without a read of the page (ISS-1028). */
test("the one-line repeat quotes the span refused, the rule's instead and its cause", () => {
  const session = randomUUID();
  asAgent("repeater", `cd ${DIRTY} && ${STAGE_ALL} && git commit -m one`, { session });
  const again = asAgent("repeater", `echo hi && ${STAGE_ALL}  &&  git status`, { session });
  const line = again.split("\n");
  assert.equal(line.length, 1, "one line");
  assert.match(again, /^Refused again — /u, "which reads as a refusal");
  assert.ok(again.includes(`\`${STAGE_ALL}\``), `the span that tripped it is quoted: ${again}`);
  assert.ok(again.includes("stage the paths you changed, explicitly."), "the rule's instead is carried");
  assert.ok(again.includes("`forge hooks --how bash-guard` (cause: bash-guard/stage-everything)"),
    "and the page and the rule are named");
});

/* AC-10-5-6: a new doubt makes the same rule no whole repeat, and only the cause already read is cut. */
test("a rule refused again with a new doubt keeps its instead and its route, and drops the cause it already gave", () => {
  const session = randomUUID();
  assert.match(asAgent("doubter", "git reset --hard", { session }), /discards every uncommitted change in the tree/u);
  const again = asAgent("doubter", 'cd "$ELSEWHERE" && git reset --hard', { session });
  assert.match(again, /^Refused — reset the specific paths.* cannot be read from the command/u, again);
  assert.ok(again.includes("How: `forge hooks --how bash-guard` (cause: bash-guard/reset-hard)"), `the route: ${again}`);
  assert.doesNotMatch(again, /discards every uncommitted change/u, "the cause it already read is the part cut");
});

/* One home across these cases, because the ledger lives in it: a fresh one per call would owe every
   paragraph again and the repeat this rule is about could not happen. Sessions keep them apart. */
const FILING_HOME = homeEnv("bash-guard-filing");

/* The project a hook stands in, for the key the filing line resolves off: a checkout, because a
   directory belonging to none belongs to no project either, and its record under the one home
   these cases hand the hook. */
const inProject = (channel) =>
  projectRoom(tempRoom(`bash-guard-${channel}-`), FILING_HOME.XDG_CONFIG_HOME,
    { slug: "a-project", feedback: { plugin: channel } });

const BUGS = inProject("bugs");
const OFF = inProject("off");

const refusedIn = (room, session, command) => {
  const env = { ...FILING_HOME, FORGE_SESSION_ID: session };
  const run = callHook(HOOK, { session_id: session, tool_name: tool(), tool_input: { command }, cwd: DIRTY }, env, room);
  assert.equal(run.status, 0, run.stderr);
  assert.ok(run.stdout.trim(), `nothing was refused, so there is no refusal to read: ${command}`);
  return JSON.parse(run.stdout).hookSpecificOutput.permissionDecisionReason;
};

const tool = () => "Bash";
const FILES_IT = /`forge feedback <note\.md> --title "<one line>"` files it\./u;

/* AC-02-8-6. Before this the refusal read the same whatever the key said, so a project that closed
   the channel was told to file through a verb its own key refuses. */
test("a refusal ends with the filing line where the project's key leaves a route", () => {
  const said = refusedIn(BUGS, randomUUID(), STAGE_ALL);
  assert.match(said, /stages everything in the tree/u, "the rule's own paragraph is still the refusal");
  assert.match(said, FILES_IT, "and it ends by naming the verb that files a defect in this plugin");
  assert.match(said.trimEnd().split("\n").at(-1), FILES_IT, "as the last line of it");
});

test("the same refusal under a closed channel ends where it ended before", () => {
  const said = refusedIn(OFF, randomUUID(), STAGE_ALL);
  assert.match(said, /stages everything in the tree/u, "the rule is refused just the same");
  assert.doesNotMatch(said, /forge feedback/u, "and no route is offered that the key refuses");
  assert.match(said.trimEnd().split("\n").at(-1), /forge hooks --how bash-guard/u, "the How line is the end");
});

/* The ledger and not a second rule: AC-10-5-2 refuses a rule already shown in one line, and a line
   appended to every refusal would make that two. */
test("a session is told where to file once, so a repeat stays the one line it was", () => {
  const session = randomUUID();
  assert.match(refusedIn(BUGS, session, STAGE_ALL), FILES_IT, "the first refusal of the session carries it");
  const again = refusedIn(BUGS, session, `${STAGE_ALL} .`);
  assert.equal(again.split("\n").length, 1, "the second is one line");
  assert.doesNotMatch(again, /forge feedback/u, "and carries no filing line to make it two");
});

/* The filing line is said once per reader too, and the reader is the transcript, as for the paragraph. */
test("the filing line reaches a subagent that a sibling agent of its session was told it before", () => {
  const session = randomUUID();
  const refused = (agent) => agentRefusal(HOOK,
    { session, agent, tool_name: "Bash", tool_input: { command: STAGE_ALL }, cwd: DIRTY }, FILING_HOME, BUGS);
  assert.match(refused("files-first"), FILES_IT, "the first agent is told where to file");
  assert.match(refused("files-second"), FILES_IT, "and so is its sibling");
});

/* Twice in one session a heredoc was refused for holding the command in a *string literal*. */
test("a literal inside a program is data, and the line that ran it is not", () => {
  assert.ok(decide(`python3 - <<'PY'\nt = t.replace("${STAGE_ALL}", "x")\nPY`).allowed);
  const three = "'".repeat(3);
  assert.ok(
    decide(`python3 - <<'PY'\nt = t.replace(${three}the hook's ${STAGE_ALL} line${three}, "x")\nPY`).allowed,
    "a triple quote read as three skews on the apostrophe inside it, baring the rest",
  );
  const esc = `\\${String.fromCharCode(39)}`;
  const skewed = `p = ['x${esc}y']\ns = s.replace(${three}\n${STAGE_ALL}\n${three}, 'z')`;
  assert.ok(
    decide(`python3 - <<'PY'\n${skewed}\nPY`).allowed,
    "an escape ends a literal early, and every literal after it pairs wrong",
  );
  assert.equal(decide(`echo 'notes' > /tmp/x && ${STAGE_ALL}`).allowed, false, "outside a body it runs");
  assert.equal(decide(`bash -c "${STAGE_ALL}"`).allowed, false, "the operator's line keeps its quotes");
  assert.equal(
    decide(`python3 - <<'PY'\n${SPAWNING}("${STAGE_ALL}", shell=True)\nPY`).allowed,
    false,
    "a body that can reach a shell keeps every literal",
  );
  assert.equal(
    decide(`bash -c 'python3 - <<PY\n${SPAWNING}("${STAGE_ALL}", shell=True)\nPY'`).allowed,
    false,
    "and so does one a -c body feeds its interpreter",
  );
  assert.equal(decide(`eval "${STAGE_ALL}"`).allowed, false, "eval runs its argument");
  assert.equal(
    decide(`python3 -c 'import os; os.system("${STAGE_ALL}")'`).allowed,
    false,
    "and a -c body reaching a shell is the same as a heredoc that does",
  );
  assert.ok(decide(`python3 -c 'x = "${STAGE_ALL}"'`).allowed, "while a -c body that cannot is data");
  const bs = String.fromCharCode(92);
  assert.equal(
    decide(`python3 -c "import os; os.system(${bs}"${STAGE_ALL}${bs}")"`).allowed,
    false,
    "a body quoting with escapes hands the same command over",
  );
  const joined = `python3 -c "import os; os.system(${bs}"git reset --${bs}\nhard${bs}")"`;
  assert.equal(decide(joined).allowed, false, "a backslash-newline joins the line, as the shell does");
});

/* It refused this session's own consult, whose intent named the flag in an echo argument. A rule
   quoted for a program that is not a shell is data, and which program owns it is what `starts` says. */
test("a rule named in an argument is not a run", () => {
  assert.ok(decide(`echo "the note names ${STAGE_ALL} in prose" | forge codex consult`).allowed);
  assert.ok(decide(`grep -n "${BY_NAME}" plugin/hooks/entries/bash-guard.mjs`).allowed, "and a search for it");
  for (const runner of ["sudo", "exec", "true && exec", "(exec", "A=1 exec", "if true; then exec", "sudo exec", "ls | xargs exec"]) assert.equal(decide(`${runner} git reset --hard HEAD`).allowed, false, `${runner} still runs what follows`);
  for (const one of ["docker exec -it ctr", "podman exec ctr", "kubectl exec pod --", "echo exec"]) assert.ok(decide(`${one} git reset --hard`).allowed, `${one}: an exec another program takes as its argument starts nothing`);
  assert.equal(decide("sudo -u root git reset --hard").allowed, false, "past the runner's own options");
  assert.equal(decide("exec -a alias git reset --hard").allowed, false, "past an exec's own options");
  const two = String.fromCharCode(34);
  assert.equal(
    decide(`sudo -u ${two}domain user${two} git reset --hard`).allowed,
    false,
    "and past one whose value holds a space",
  );
  assert.equal(decide("/usr/bin/git reset --hard").allowed, false, "a path names the same program");
  const inner = `${two}domain ${String.fromCharCode(92)}${two}user name${String.fromCharCode(92)}${two}${two}`;
  assert.equal(decide(`sudo -u ${inner} git reset --hard`).allowed, false, "an escape inside that value");
  assert.equal(decide(`${two}git${two} reset --hard`).allowed, false, "a quoted program is the program");
  assert.equal(decide(`${two}/usr/bin/git${two} reset --hard`).allowed, false, "quoted and pathed both");
  const half = `${String.fromCharCode(39)}/usr/bin${String.fromCharCode(39)}/git`;
  assert.equal(decide(`${half} reset --hard`).allowed, false, "a token quoted in part is one program");
  const three = '"'.repeat(3);
  assert.equal(
    decide(`python3 - <<'PY'\n${SPAWNING}(${three}git reset --hard${three}, shell=True)\nPY`).allowed,
    false,
    "and a payload quoted three deep is the same command",
  );
  const kill = BY_NAME.split(" ")[0];
  assert.equal(decide(`pgrep -f node | xargs ${kill}`).allowed, false, "and so does xargs");
  assert.equal(decide(`pgrep -f node | xargs -I {} ${kill} {}`).allowed, false, "with a placeholder too");
  const held = `xargs -I ${String.fromCharCode(34)}{}${String.fromCharCode(34)}`;
  assert.equal(decide(`pgrep -f node | ${held} ${kill}`).allowed, false, "a quoted placeholder as well");
});

/* Seven refusals in three days were `git add -A <paths>`, each told it staged the whole tree; a pathspec
   bounds `-A`. Only `.` — or `./` — is everything, and a redirect's operand is not a path. */
test("a pathspec bounds -A, and only the dot is everything", () => {
  const all = "git " + "add -A";
  assert.equal(decide(`${all} plugin docs`).allowed, true);
  assert.equal(decide(`${all} -- plugin`).allowed, true);
  assert.equal(decide(all).allowed, false);
  assert.equal(decide(`${all} .`).allowed, false);
  assert.equal(decide(`${all} ./`).allowed, false, "the same tree, spelled longer");
  assert.equal(decide("git " + "add .").allowed, false);
  assert.equal(decide(`${all} > /tmp/log`).allowed, false, "a redirect's operand is not a pathspec");
  assert.equal(decide(`${all} 2>&1`).allowed, false);
  assert.equal(decide(`${all}n`).allowed, true, "a dry run stages nothing");
  assert.equal(decide(`${all} --dry-run`).allowed, true);
  assert.equal(decide("git " + "add . -- -n").allowed, false, "after `--` a flag is a file name");
  assert.equal(decide(`${all} :/`).allowed, false, "pathspec magic for the root is the root");
});

/* AC-08-1-2. `--fix` takes nothing from the tree, so it is a way of working: the run goes ahead and
   the route to the judgement it skips is said once a session, beside the refusals it never joins. */
test("a --fix lint runs, taught to fix each finding at its source, once a session", () => {
  const session = randomUUID();
  const first = taughtBy("npx eslint --fix .", session);
  assert.match(first, /^Fix each finding at its source/u, first);
  assert.match(first, /the check is answered rather than the code/u, first);
  assert.equal(taughtBy("npx eslint --fix src", session), "", "said once a session");
  const both = decide(`npx eslint --fix . && git ${"reset"} --hard`);
  assert.equal(both.allowed, false, "a kernel shape beside it is still refused");
  assert.match(both.reason, /reset --hard discards/u, both.reason);
});

/* The shell removes a quote and keeps what is inside it, so a quoted flag is the flag. Four rules
   read the flag directly and missed all four of these until codex named them. */
test("a quoted flag is still the flag the rule is about", () => {
  const q = String.fromCharCode(34);
  assert.equal(decide(`git ${"add"} ${q}-A${q}`).allowed, false);
  assert.equal(decide(`git reset ${q}--hard${q}`).allowed, false);
  assert.equal(decide(`git ${q}stash${q}`).allowed, false);
  assert.match(taughtBy(`eslint ${q}--fix${q} .`), /Fix each finding at its source/u);
  assert.equal(decide(`git checkout -- ${q}file.txt${q}`).allowed, false);
});

/* Where the tree at stake is not the shell's, the cwd is the event's rather than this suite's dirty one. */
const from = (cwd, command) => {
  const session = randomUUID();
  const event = { session_id: session, tool_name: "Bash", tool_input: { command }, cwd };
  return callHook(HOOK, event, { ...HOME, FORGE_SESSION_ID: session }).stdout;
};

/* The dirty-tree check read the shell's cwd, so `git -C other stash` was judged by the wrong tree. */
test("a git aimed at another tree is judged by that tree", () => {
  const dirty = dirtyRepo();
  const clean = tempRoom("clean-repo-");
  spawnSync("git", ["init", "-q", clean], { cwd: dirname(clean) });
  assert.equal(from(dirty, `git -C ${clean} stash`).trim(), "", "a clean tree named from a dirty cwd has nothing to lose");
  assert.match(from(clean, `git -C ${dirty} stash`), /git stash silently reverts/u, "a dirty tree named from a clean cwd does");
});

/* A global's value may be quoted and hold a space, and a flag with no value must not eat `-C`. */
test("git's globals before the verb are read as git reads them", () => {
  const dirty = tempRoom("dirty tree-");
  spawnSync("git", ["init", "-q", dirty], { cwd: dirname(dirty) });
  writeFileSync(join(dirty, "a.txt"), "x\n");
  const clean = cleanRepo();
  assert.match(from(clean, `git -C "${dirty}" reset --hard`), /reset --hard discards/u, "a quoted tree with a space is the tree");
  assert.match(from(clean, `git --no-pager -C "${dirty}" stash`), /git stash silently/u, "a bare flag before -C does not eat it");
  assert.match(from(clean, `git -c core.pager=cat -C '${dirty}' stash`), /git stash silently/u);
  assert.equal(from(dirty, `git --no-pager -C ${clean} stash`).trim(), "", "and the named clean tree has nothing to lose");
});

/* Reading the stash reverts nothing, and refusing `${"stash"} list` cost the whole line it sat on. */
test("reading the stash is not reverting it", () => {
  const verb = "stash";
  assert.equal(decide(`git ${verb} list`).allowed, true);
  assert.equal(decide(`git ${verb} show -p`).allowed, true);
  assert.equal(decide(`git ${verb} push -m probe`).allowed, false);
  assert.equal(decide(`git ${verb}`).allowed, false);
});

/* `create` writes a commit object and stores it nowhere, yet the dirty-tree rule kept its own list
   of safe subcommands without it and refused it for reverting a tree it leaves alone (ISS-387). */
test("a stash that leaves the tree and the stack alone is allowed in a dirty tree", () => {
  const verb = "stash";
  assert.equal(decide(`git ${verb} create`).allowed, true);
  assert.equal(decide(`git ${verb} create "probe"`).allowed, true);
  for (const moves of ["", " push -m probe", " pop", " apply", " drop", " store abc123", " -q", " >out"]) {
    const said = decide(`git ${verb}${moves}`);
    assert.equal(said.allowed, false, `git ${verb}${moves} still moves the tree or the stack`);
    assert.match(said.reason, /silently reverts/u, `and git ${verb}${moves} says so`);
  }
});

/* One token elsewhere in a body turned every literal in it into a command: the escape names were one
   pattern for every language, and a python heredoc appending JavaScript test cases was refused for a
   verb inside its data, because that data also said `spawnSync` — which python cannot call (ISS-212). */
test("an escape another language has is data in a body that cannot call it", () => {
  const verb = "stash";
  const three = "'".repeat(3);
  const NODE_ESCAPE = `spawn${"Sync"}`;
  const PY_ESCAPE = `os.${"system"}`;
  const py = (line) =>
    `python3 - <<'PY'\nadded = r${three}\n  ${line}\n  assert.match(ran(\`cd sub && git ${verb}\`), /reverts/u);\n${three}\nopen("t.test.mjs", "a").write(added)\nPY`;
  const js = (line) =>
    `node - <<'JS'\nconst added = "  cd sub && git ${verb}";\n${line}\nappendFileSync("t.md", added);\nJS`;
  assert.ok(decide(py(`${NODE_ESCAPE}("git", ["init", "-q", clean]);`)).allowed, "the one call this was found by");
  assert.equal(decide(py(`${PY_ESCAPE}(cmd)`)).allowed, false, "while python's own escape still hands its literals over");
  assert.ok(decide(js(`const note = "${SPAWNING}";`)).allowed, "and the same the other way round");
  assert.equal(decide(js(`const cp = require("child_process");`)).allowed, false, "node's own still counting");
  assert.ok(decide(`python3 -c 'open("t","a").write("&& git ${verb}"); note = "${NODE_ESCAPE}"'`).allowed,
    "the -c route splits the same way, the runner being named there too");
  assert.equal(decide(`python3 -c 'import os; ${PY_ESCAPE}("git ${verb}")'`).allowed, false);
  assert.ok(decide(`node -e 'appendFileSync("t", "&& git ${verb}"); const note = "${SPAWNING}";'`).allowed);
  assert.equal(decide(`node -e '${NODE_ESCAPE}("git ${verb}")'`).allowed, false);
  assert.equal(
    decide(`perl - <<'PL'\nmy $x = "&& git ${verb}"; my $n = "${SPAWNING}"; print "$x$n";\nPL`).allowed,
    false,
    "a runner whose escapes nobody enumerated keeps every name: one refusal on doubt",
  );
});

/* The same names read a shell's body, where they belong to no language it speaks: one line saying
   `execSync` swapped the body for its literals and bought the verb under it a pass (ISS-239). */
test("a body a shell runs is commands, whatever names it happens to carry", () => {
  const verb = "stash";
  const NODE_ESCAPE = `exec${"Sync"}`;
  const body = (line) => `bash <<'SH'\n${line}git ${verb}\nSH`;
  assert.equal(decide(body("")).allowed, false, "the plain body");
  assert.equal(decide(body(`note=${NODE_ESCAPE}\n`)).allowed, false, "and one token more, which hands node nothing");
  assert.equal(decide(`sh <<'SH'\ngrep -rn ${SPAWNING} .\ngit checkout -- a.txt\nSH`).allowed, false);
  assert.equal(decide(`zsh <<'SH'\necho ${NODE_ESCAPE}\n${STAGE_ALL}\nSH`).allowed, false);
  assert.ok(decide(`bash <<'SH'\necho "git ${verb}"\nSH`).allowed, "while a literal there is still an argument");
  for (const shell of ["/bin/bash", "dash", "ash"]) {
    assert.equal(decide(`${shell} <<'SH'\ngit ${verb}\nSH`).allowed, false, `${shell} reads its stdin as commands too (ISS-2928)`);
  }
});

/* The stash stack is the repository's, not the worktree's: a push in one tree is what a pop in
   another takes. So the tree about to receive somebody else's work is clean by definition, which is
   the one state `needsDirtyTree` stands the rule down in. */
const sharedStack = () => {
  const room = tempRoom("shared-stack-");
  const git = (at, ...args) =>
    spawnSync("git", ["-C", at, "-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd: at, encoding: "utf8" });
  spawnSync("git", ["init", "-q", room], { cwd: dirname(room), encoding: "utf8" });
  writeFileSync(join(room, "tracked.txt"), "committed\n");
  git(room, "add", "tracked.txt");
  git(room, "commit", "-qm", "base");
  const second = join(tempRoom("shared-stack-out-"), "wt");
  const added = git(room, "worktree", "add", "-q", "-b", "second", second);
  assert.equal(added.status, 0, added.stderr);
  return { room, second };
};

test("a stash that moves a shared stack is refused in a clean worktree too", () => {
  const verb = "stash";
  const { room, second } = sharedStack();
  const refused = from(second, `git ${verb} pop`);
  assert.match(refused, /stack belongs to the repository/u, "the reason a clean tree is refused at all");
  assert.match(refused, /git worktree/u, "the first route out");
  assert.match(refused, /aside/u, "and the second");
  assert.equal(from(cleanRepo(), `git ${verb} pop`).trim(), "", "one worktree keeps today's reading");
  assert.equal(from(second, `git ${verb} list`).trim(), "", "reading the stack still moves nothing");
  assert.equal(from(second, `git ${verb} show -p`).trim(), "", "nor does showing one");
  assert.equal(from(second, `git ${verb} create`).trim(), "", "nor does a snapshot stored nowhere");
  assert.match(refused, /`git stash list`, `git stash show` and `git stash create` move nothing/u, "the route out names every form it allows");
  assert.match(from(cleanRepo(), `git -C ${room} ${verb} pop`), /stack belongs to the repository/u, "counted in the tree named");
  assert.match(from(DIRTY, `git ${verb}`), /silently reverts/u, "and a dirty single worktree reads as it did");
});

/* ISS-2501. The harness report follows a refusal by the name its How line gives it, so a rule
   reworded keeps its history; two rules sharing a name would be read as one cause there. */
test("every rule names its own cause on the How line, and the two under polling name two", () => {
  const said = (run) => run.reason ?? run.taught;
  const verb = "stash";
  const nap = `sl${"eep"}`;
  const reasons = {
    "lint-fix": said(decide("npx eslint --fix .")),
    "kill-by-name": decide(BY_NAME).reason,
    "stage-everything": decide(STAGE_ALL).reason,
    "shared-stash": JSON.parse(from(sharedStack().second, `git ${verb} pop`)).hookSpecificOutput.permissionDecisionReason,
    "stash-reverts": decide(`git ${verb}`).reason,
    "checkout-path": decide("git checkout -- tracked.txt").reason,
    "reset-hard": decide("git reset --hard").reason,
    "sleep-in-wait": said(decide(`until curl -sf localhost:3000; do ${nap} 5; done`)),
  };
  const session = randomUUID();
  decideIn(session, "tail -50 /tmp/ship.log");
  reasons["read-again"] = said(decideIn(session, "tail -50 /tmp/ship.log"));
  const named = Object.entries(reasons).map(([name, reason]) => {
    const how = reason.trimEnd().split("\n").findLast((line) => line.trim() && !appendedLine(line));
    const found = /^How: `forge hooks --how (\S+)` \(cause: bash-guard\/([\w-]+)\)$/u.exec(how);
    assert.ok(found, `${name}: the How line names no cause: ${how}`);
    assert.equal(found[2], name, `${name}: named ${found[2]}`);
    return [found[1], found[2]];
  });
  assert.equal(new Set(named.map(([, cause]) => cause)).size, named.length, "no two rules share a name");
  assert.deepEqual(named.filter(([topic]) => topic === "polling").map(([, cause]) => cause), ["sleep-in-wait", "read-again"],
    "and the two teachings under polling name two causes");
});

/* AC-07-3-4. One call per rule, each in a session of its own so each is the whole text; the marker
   is followed by the route in the same sentence, never standing alone as `Refused.`. A teaching
   carries no marker and leads with its route too. */
test("every refusal this gate writes leads with its route", () => {
  const stash = `git ${"stash"}`;
  const shown = (command, cwd = DIRTY) => JSON.parse(from(cwd, command)).hookSpecificOutput.permissionDecisionReason;
  const reasons = {
    "by name": shown(BY_NAME),
    "stage all": shown(`${STAGE_ALL} && git commit -m done`),
    "stash, dirty": shown(stash),
    "stash, shared": shown(`${stash} pop`, sharedStack().second),
    checkout: shown(`git ${"checkout"} -- tracked.txt`),
    reset: shown(`git ${"reset"} --hard`),
  };
  for (const [label, reason] of Object.entries(reasons)) {
    assert.match(reason, /^Refused — /u, label);
    assertRouteFirst(reason, label);
  }
  const session = randomUUID();
  decideIn(session, "tail -50 /tmp/ship.log");
  const taught = {
    "--fix": taughtBy(`npx eslint . --${"fix"}`),
    sleep: taughtBy(`until test -f /tmp/done; do ${"sleep"} 5; done`),
    "read again": taughtBy("tail -50 /tmp/ship.log", session),
  };
  for (const [label, text] of Object.entries(taught)) {
    assert.doesNotMatch(text, /^Refused/u, label);
    assertRouteFirst(text, label);
  }
});
