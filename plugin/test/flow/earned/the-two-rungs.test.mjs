/* The two rungs at the end of a run, each entered on one actor's half: every refusal `judgedOwed`
   makes is asked at `in_progress:release` and none of them at `awaiting_release`, and the other way round for
   `deployedOwed`. Composed back into one row, every case below goes red (ISS-1065). */
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { ranAsync, tempHome } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";
import { placeOf } from "../../../src/tracker/declared/issue-machine.mjs";

process.env.XDG_CONFIG_HOME = tempHome("the-two-rungs").path;
const { CHECKS, NO_NOTE, LADDER, JUDGED_AT, viewFrom } = await import("../../../src/flow/earned.mjs");
const { CLOSES_FROM } = await import("../../../src/flow/machine.mjs");
const { render } = await import("../../../src/flow/record/page.mjs");
const { statusKind } = await import("../../../src/tracker/rest.mjs");

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const ROOT = new URL("../../../../", import.meta.url).pathname;

let clock = 0;
const at = () => `2026-09-02T10:${String((clock += 1)).padStart(2, "0")}:00.000Z`;
/* Each carries an id, or the delivery credits nothing and the write after it is held again: what a
   session has been shown is keyed by the comment's own id. */
const comment = (body, extra = {}) => ({ documentId: `said-${clock}`, createdAt: at(), authorId: "agent", body, ...extra });
const recorded = (kind, fields, status = null) => comment(render(kind, fields, status));
const MERGED = "43b811e";
const mark = () => comment(`mark_merged target=master — merged to master at ${MERGED}; `
  + `reviewed head ${MERGED}; judged head ${MERGED}; landing moved nothing; landing wrote nothing`);
const CRITERIA = "1. The first outcome.";
const NO_SCREEN = "Screen change: no.\nSchema coupling: no.\nUser-facing outcome: no.";
const verdict = (fields = {}) => recorded("verdict",
  { criterion: "1 — The first outcome.", verdict: "pass", commit: MERGED, evidence: [MERGED], ...fields });
const verification = () => recorded("verification",
  { where: "the installed plugin", commit: MERGED, evidence: ["https://ci.example.test/9"] });

const NOTED = { section: "Fixed", title: "It works again", userFacing: "it works" };
/* The payloads are made inside, in the order they are read: an argument is evaluated first, so a
   record handed in would carry a stamp older than the ones it is meant to supersede. */
const whole = (issue = {}, made = () => []) => viewFrom(
  "the-uuid",
  { acceptanceCriteria: CRITERIA, plan: NO_SCREEN, complexity: "m", releaseNotes: NOTED, ...issue },
  [mark(), verdict(), verification(), ...made()],
);
const owed = (status, view) => CHECKS[status](view, "ISS-3").map((one) => one.what);

/* The record set both rungs are earned by, so a case removing one payload isolates one refusal. */
test("a record holding both halves earns both rungs, and each rung reads only its own", () => {
  const view = whole();
  assert.deepEqual(owed(JUDGED_AT, view), [], "the verdict is the whole of what the judging rung asks");
  assert.deepEqual(owed(CLOSES_FROM, view), [], "the verification and the note the whole of the other");
  assert.equal(JUDGED_AT, "in_progress:release");
  assert.equal(LADDER[LADDER.indexOf(JUDGED_AT) + 1], CLOSES_FROM, "and the deploying rung follows it");
  /* Over a record earning neither, so both lists are long: an item on both is a rung answering for
     an actor it is not waiting for, which is the whole of what the composed row did. */
  const bare = viewFrom("the-uuid", { acceptanceCriteria: CRITERIA, plan: NO_SCREEN, complexity: "m" }, [mark()]);
  const judging = new Set(owed(JUDGED_AT, bare));
  assert.ok(judging.size, "the judging rung asks something of a record earning neither half");
  assert.deepEqual(owed(CLOSES_FROM, bare).filter((one) => judging.has(one)), [],
    "and no item it asks for is asked at the deploying rung too");
});

test("the judging rung keeps every refusal about the verdicts, and asks nothing about the deploy", () => {
  const bare = viewFrom("the-uuid", { acceptanceCriteria: CRITERIA, plan: NO_SCREEN, complexity: "m" }, [mark()]);
  assert.deepEqual(owed(JUDGED_AT, bare), ["criterion 1 has no verdict"]);
  const other = viewFrom("the-uuid", { acceptanceCriteria: CRITERIA, plan: NO_SCREEN, complexity: "m" }, [mark(), verdict()]);
  assert.deepEqual(owed(JUDGED_AT, other), [],
    "an issue with no verification and no note earns the judging rung, neither being the judge's");
  const seen = whole({ plan: "Screen change: yes.\nSchema coupling: no.", attachments: [{ name: "run.txt" }] });
  assert.match(owed(JUDGED_AT, seen).join(" "), /cites no attachment/u,
    "a declared screen change is refused a verdict citing no attachment at this rung");
  const stale = whole({}, () => [verdict({ commit: "eee109e" })]);
  assert.match(owed(JUDGED_AT, stale).join(" "), /judged eee109e, and the merged commit is/u);
});

test("the deploying rung keeps every refusal about the deploy, and asks nothing about the verdicts", () => {
  const unjudged = viewFrom(
    "the-uuid",
    { acceptanceCriteria: CRITERIA, plan: NO_SCREEN, complexity: "m", releaseNotes: NOTED },
    [mark(), verification()],
  );
  assert.deepEqual(owed(CLOSES_FROM, unjudged), [],
    "an issue with no verdict at all earns the deploying rung, the verdicts being the other's");
  const nothing = viewFrom("the-uuid", { acceptanceCriteria: CRITERIA, plan: NO_SCREEN, complexity: "m" }, [mark(), verdict()]);
  assert.deepEqual(owed(CLOSES_FROM, nothing), [
    "no verification: where the change now runs, at which commit, and the evidence",
    NO_NOTE,
  ], "and both of its own payloads are named, not the first");
  const elsewhere = whole({}, () => [recorded("verification",
    { where: "the installed plugin", commit: "eee109e", evidence: ["https://ci.example.test/9"] })]);
  const deploys = viewFrom("the-uuid", elsewhere.issue, elsewhere.comments, null, { autoProd: true });
  assert.match(owed(CLOSES_FROM, deploys).join(" "), /nothing says the two are the same code/u,
    "a project deploying its own production is refused a verification of another commit here");
  assert.deepEqual(owed(JUDGED_AT, deploys), [],
    "and the judging rung says nothing about which commit the deployment reported");
});

/* The two rungs a lighter path once told apart here, and it no longer tells them apart at all: the
   note's waiver went when the tracker turned out to refuse a close without the field at every rung
   (ISS-1485), and the verdict was waived by nobody to begin with. */
test("a fix is asked for the note at the deploying rung and for a verdict at the judging one", () => {
  const fix = whole({ complexity: "s", releaseNotes: undefined });
  assert.deepEqual(owed(CLOSES_FROM, fix), [NO_NOTE],
    "the note is owed at a fix as at every other rung, and it is the only thing this record still lacks");
  const unjudged = viewFrom(
    "the-uuid",
    { acceptanceCriteria: CRITERIA, plan: NO_SCREEN, complexity: "s" },
    [mark(), verification()],
  );
  assert.deepEqual(owed(JUDGED_AT, unjudged), ["criterion 1 has no verdict"], "no rung buys a judgement");
});

test("the judging rung is a declared step, so it is neither retired nor written by nobody", () => {
  assert.equal(statusKind(JUDGED_AT).step, true);
  assert.equal(statusKind(JUDGED_AT).replacedBy, undefined, "no rung took it over");
  assert.equal(statusKind(JUDGED_AT).writtenByNobody, undefined, "and a run is what writes it");
});

/* Every surface a run reads before the refusal: one still naming the deploying rung as the rung a
   verdict earns sends a run to write its verdicts against a rung that does not ask for them. */
const tracked = (glob) => execFileSync("git", ["-C", ROOT, "ls-files", glob], { cwd: ROOT, encoding: "utf8" })
  .trim().split("\n").filter(Boolean);
/* Dropped before the split: a clause's field line carries a path and no sentence break closes it, so
   a proof case under `test/flow/verdicts/` lends `verdicts` to whatever claim follows. Matched on the
   shape and never on the tokens — a line merely holding `Proof:` beside a `·` is prose, and dropping
   it would hide the one instruction this sweep is for (ISS-1788). */
const FIELD_LINE = /^(?:- \*\*[A-Z]{2,3}-[\d-]+\*\* · Rev: \d|Rev: \d)[^\n]*$/gmu;
/* One sentence naming the deploying rung with a verdict and not the judging rung attributes the
   verdict to the rung that does not ask for it; naming both rungs is the boundary itself, which the
   flow part states in one breath on purpose, so the judging rung's presence tells them apart. */
const bothInOneSentence = (text) => String(text).replace(FIELD_LINE, "").split(/(?<=[.:|])\s|\n\n/u)
  .filter((one) => one.includes("awaiting_release") && /\bverdicts?\b/u.test(one)
    && !one.includes(JUDGED_AT));
const sweep = (glob) => tracked(glob)
  .filter((rel) => bothInOneSentence(readFileSync(new URL(`../../../../${rel}`, import.meta.url), "utf8")).length);

test("no served guide and no topic names the deploying rung with a verdict and no judging rung", () => {
  assert.deepEqual(sweep("plugin/guides/**/*.md"), []);
  assert.deepEqual(sweep("docs/**/*.md"), []);
  /* Watched failing: the sentence the split retired, read by the same reader. */
  assert.deepEqual(
    bothInOneSentence("A change claiming no behaviour change earns `awaiting_release` by the verdicts."),
    ["A change claiming no behaviour change earns `awaiting_release` by the verdicts."],
    "the reader matches nothing, so the sweep above proves nothing",
  );
  /* The line the reader drops is a field line and not a line carrying its words: prose holding both
     tokens is the instruction this sweep is for, and swallowing it would read green either way. */
  const prose = "At `awaiting_release`, write the verdicts · Proof: attach the evidence.";
  assert.deepEqual(bothInOneSentence(prose), ["At `awaiting_release`, write the verdicts · Proof:"],
    "a prose line holding `·` and `Proof:` is a claim, and dropping it hides the violation");
  assert.deepEqual(
    bothInOneSentence('- **AC-05-11-19** · Rev: 1 · Proof: plugin/test/flow/verdicts/independent.test.mjs "x"\n'
      + "  WHERE a project asks for an independent judgement, `awaiting_release` SHALL be refused until a\n"
      + "  record names where the change runs."),
    [],
    "while a clause's own field line lends its proof path's `verdicts` to no claim below it",
  );
});

const SHIPPED = {
  documentId: "two-rungs-uuid",
  issueId: "ISS-96",
  /* `in_progress:test` as the tracker holds it: in_progress at the test step. */
  status: "in_progress",
  workState: { step: "test" },
  title: "the change whose halves are judged apart",
  description: "no mark here",
  acceptanceCriteria: CRITERIA,
  plan: NO_SCREEN,
  complexity: "m",
  mergedAt: "2026-09-03T09:00:00.000Z",
  releaseNotes: NOTED,
};
const state = {
  calls: [],
  /* A project that releases itself, so the close this case walks to is a close no person is owed. */
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: true } },
  issues: [SHIPPED],
  comments: {
    "two-rungs-uuid": [mark(),
      recorded("review", { reviewer: "codex", commit: MERGED, outcome: "approved", finding: ["F1 accepted"] }),
      verdict(), verification()],
  },
  answer: {},
};
state.answer.forge_config = () => ({ config: state.config });
/* The writes are kept, or the lease this run takes does not read back and no advance is reached. */
state.answer.forge_issues = (args) => {
  if (args.action === "list") return { issues: state.issues, returned: state.issues.length, hasMore: false };
  if (args.action === "get") return SHIPPED;
  if (args.action === "update" || args.action === "transition") return Object.assign(SHIPPED, args.data);
  return { documentId: args.documentId, ...(args.data ?? {}) };
};
const { tracker, env: ENV } = await trackerFor(state);
test.after(() => tracker.close());
const statusNow = () => placeOf(SHIPPED.status, SHIPPED.workState?.step);
/* One id across the spawns, or each is a session the page has never been shown to and every write
   is held to deliver it again. */
const walking = (...argv) => ranAsync(FORGE, argv, { ...ENV, FORGE_SESSION_ID: "the-walk" });

test("the verb walks the test to the judging place, leaves the deploying one to a release, refuses the jump, and closes from the top", async () => {
  const jump = await walking("advance", "ISS-96", "--to", "closed");
  assert.equal(jump.status, 1, jump.stdout);
  assert.match(jump.stdout + jump.stderr,
    new RegExp(`is in_progress:test and ${JUDGED_AT} is next, not closed`, "u"));
  assert.equal(statusNow(), "in_progress:test", "and the refused jump moved nothing");
  /* The page this session has not been shown holds the first write to deliver it; the second takes. */
  const shown = await walking("claim", "ISS-96", "--unheld");
  assert.match(shown.stderr, /has not been shown/u, shown.stderr);
  const took = await walking("claim", "ISS-96", "--unheld");
  assert.equal(took.status, 0, took.stderr);
  const first = await walking("advance", "ISS-96");
  assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
  assert.equal(statusNow(), JUDGED_AT, first.stdout);
  const second = await walking("advance", "ISS-96");
  assert.equal(second.status, 1, `${second.stdout}${second.stderr}`);
  assert.match(second.stderr, /only a release moves an issue to `awaiting_release`/u, second.stderr);
  assert.equal(statusNow(), JUDGED_AT, "the move above the judging place is a release's, and none was sent (REQ-137 BC-2)");
  /* The release makes the move, as core's release batch does, and the close is read from there. */
  Object.assign(SHIPPED, { status: CLOSES_FROM, workState: null });
  const plainClose = await walking("advance", "ISS-96");
  assert.equal(plainClose.status, 1, plainClose.stdout);
  assert.equal(statusNow(), CLOSES_FROM, "a plain advance closes nothing no release carries (ISS-163)");
  const close = await walking("advance", "ISS-96", "--to", "closed", "--why", "no release carries it");
  assert.equal(close.status, 0, `${close.stdout}${close.stderr}`);
  assert.equal(statusNow(), "closed", "the close is the holder's once met in scope (forge ISS-1062)");
});
