/* A transition the tracker refuses is worded by the caller and not printed bare by the transport:
   where those words claim something about the issue's own status — `NO_OP: issue already in
   toStatus`, met on four projects, ISS-1422 — a run with nothing beside them reads the claim as true,
   and both statuses that disprove it are values the call holds. Spawned: a run acts on the whole
   line the verb printed. */
import assert from "node:assert/strict";
import test from "node:test";

import { ranAsync, tempHome } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";

const { AMBIGUOUS } = await import("../../../src/tracker/rest.mjs");
const { render } = await import("../../../src/flow/record/page.mjs");

process.env.XDG_CONFIG_HOME = tempHome("advance-refused-move").path;

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const NO_OP = "NO_OP: issue already in toStatus";
const HOLDER = "this-run";
/* A status this far up with an empty lease field is a refusal of its own, short of the move. */
const LEASE = { holder: HOLDER, agent: "claude-code_2-1-258_agent", pid: String(process.pid), renewedAt: new Date().toISOString(), minutes: 30 };
/* At `open` with its confirmation on the page, so the move up the ladder is one core serves a run:
   the one above the judging place is a release's alone (REQ-137 BC-2). */
const OPENED = { status: "open", workState: null };
const JUDGED = { status: "in_progress", workState: { step: "release" } };
const PARKED = {
  documentId: "parked-uuid",
  issueId: "ISS-99",
  ...OPENED,
  title: "the issue every route up the ladder refused",
  description: "no mark here",
  releaseNotes: { section: "Skip", userFacing: "-" },
  sessionContext: { lease: LEASE },
};
/* What `in_progress:plan` is earned by, on the page before the tracker's own answer is ever consulted. */
const CONFIRMED = [{ createdAt: "2026-09-04T10:00:00.000Z", authorId: "agent",
  body: render("confirmation", { where: ["a.mjs"], is: "it holds", finding: "holds" }) }];
const state = {
  calls: [],
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: true } },
  issues: [PARKED],
  comments: { "parked-uuid": CONFIRMED },
  answer: {},
};
state.answer.forge_config = () => ({ config: state.config });
state.answer.forge_issues = (args) => {
  if (args.action === "list") return { issues: [PARKED], returned: 1, hasMore: false };
  if (args.action === "get") return PARKED;
  if (args.action === "transition") {
    if (state.refuses) return { refused: state.refuses, ...(state.code ? { code: state.code } : {}) };
    PARKED.status = args.data.status;
    return { ...PARKED };
  }
  return Object.assign(PARKED, args.data ?? {});
};
const { tracker, env: ENV } = await trackerFor(state);
test.after(() => tracker.close());
const advance = (...argv) =>
  ranAsync(FORGE, ["advance", "ISS-99", ...argv], { ...ENV, FORGE_SESSION_ID: HOLDER });

test("a refused move names the status the issue holds and the status it was asked for, above what refused it", async () => {
  state.refuses = NO_OP;
  Object.assign(PARKED, OPENED);
  const run = await advance();
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr,
    /ISS-99 on project \S+ \(from [^)]*config\.json\) is open and the move to in_progress:plan was refused, so nothing was written\./u,
    "with the project the key was resolved in and where that came from (ISS-2910)");
  /* The envelope is the transport's: the framing adds nothing inside the words and leaves them last. */
  const under = run.stderr.split("What refused it:\n")[1] ?? "";
  assert.ok(under.trimEnd().endsWith(NO_OP), `the refusal goes under that line whole: ${run.stderr}`);
});

/* Core closes from awaiting_release only on its own release path, and its answer to a run's own set
   there is about the status alone (ISS-1992). `forge advance` offers no close, so a set is the one
   route that asks for one. */
const UNPLACED = "CLOSE_CRITERION_UNPLACED: criterion 2 is not met and names nowhere it goes";
test("a refused close from awaiting_release names the --unmet form, above the tracker's own words", async () => {
  state.refuses = UNPLACED;
  Object.assign(PARKED, { status: "awaiting_release", workState: null });
  const run = await advance("--set", "closed", "--why", "it shipped");
  assert.equal(run.status, 1, run.stdout);
  const [above, under = ""] = run.stderr.split("What refused it:\n");
  assert.match(above, /forge advance ISS-99 --unmet '\[\{"criterion":<n>,"to":\{"issue":"ISS-<n>"\}\}\]'/u, run.stderr);
  assert.ok(under.trimEnd().endsWith(UNPLACED), `the tracker's words stay last: ${run.stderr}`);
});

test("a move the tracker takes prints the pair it moved between and nothing about a refusal", async () => {
  state.refuses = null;
  Object.assign(PARKED, OPENED);
  const run = await advance();
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.match(run.stdout, /ISS-99 {2}open -> in_progress:plan/u, run.stdout);
  assert.doesNotMatch(run.stdout, /was refused/u, "and nothing of the refused path reaches a move that landed");
});

/* A project that enables `awaiting_release` and names no `closed` moves exactly as one that names
   neither — the control that killed four filings' reading — so nothing reads that key to decide what
   the next status is owed (ISS-1422). */
test("--owed answers the same whatever pipelineConfig.states holds", async () => {
  state.refuses = null;
  Object.assign(PARKED, OPENED);
  const bare = await advance("--owed");
  state.config.pipelineConfig = {
    autoProdDeploy: true,
    states: { open: { enabled: true, mode: "auto" }, needs_info: { enabled: true }, awaiting_release: { enabled: true } },
  };
  const configured = await advance("--owed");
  assert.equal(configured.stdout, bare.stdout, configured.stdout);
  assert.match(bare.stdout, /in_progress:plan is next/u, bare.stdout);
});

test("a move that neither landed nor failed claims nothing about the status and sends the run to read it", async () => {
  state.refuses = `Forge did not answer POST /api/issues/parked-uuid/transition: socket hang up\n${AMBIGUOUS}`;
  Object.assign(PARKED, OPENED);
  const run = await advance();
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /neither landed nor failed cleanly/u, run.stderr);
  assert.match(run.stderr, /forge issue ISS-99 --fields status/u, "the read that settles it comes first");
  assert.doesNotMatch(run.stderr, /nothing was written/u, "and nothing asserts a move the transport could not see");
});

/* The tracker's work-evidence refusal names fields and never a verb, so the line the verb prints ends
   on the capture that meets it, and the move stays refused with nothing written (ISS-2775). */
test("a move refused for want of work evidence ends on the capture of the issue it was sent for", async () => {
  state.refuses = "no branch, commit or code handoff is recorded for this issue";
  state.code = "NO_WORK_EVIDENCE";
  Object.assign(PARKED, OPENED);
  const before = state.calls.length;
  try {
    const run = await advance();
    assert.equal(run.status, 1, run.stdout);
    assert.match(run.stderr, /the move to in_progress:plan was refused, so nothing was written\./u, run.stderr);
    const under = run.stderr.split("What refused it:\n")[1] ?? "";
    assert.match(under, /^NO_WORK_EVIDENCE: no branch, commit or code handoff is recorded for this issue\n/u, under);
    assert.match(under, /`forge claim parked-uuid --pushed`/u, under);
    assert.equal(PARKED.status, "open", "the status the refusal left is the one it found");
    const wrote = state.calls.slice(before).filter((one) => one.method === "POST" && /comment/u.test(`${one.name} ${one.path}`));
    assert.deepEqual(wrote, [], "and no comment went up behind the refused move");
  } finally {
    state.code = null;
  }
});

/* REQ-137 BC-2: the move above the judging place is a release's, refused here before a credential is
   spent, by the plain advance, by --to and by --set, and none of them reaches the transition. */
test("a move to awaiting_release is refused naming the release, and no transition is sent", async () => {
  state.refuses = null;
  Object.assign(PARKED, JUDGED);
  try {
    for (const argv of [[], ["--to", "awaiting_release"], ["--set", "awaiting_release", "--why", "it landed"]]) {
      const before = state.calls.length;
      const run = await advance(...argv);
      assert.equal(run.status, 1, `${argv.join(" ")}: ${run.stdout}`);
      assert.match(run.stderr, /only a release moves an issue to `awaiting_release`: core refuses the move by hand AWAITING_RELEASE_BY_RELEASE_ONLY, so nothing was sent/u, run.stderr);
      assert.match(run.stderr, /forge release-batch start ISS-99/u, "and names the release that makes the move");
      const sent = state.calls.slice(before).filter((one) => /transition/u.test(`${one.name} ${one.path} ${JSON.stringify(one.args ?? {})}`));
      assert.deepEqual(sent, [], `${argv.join(" ") || "the plain advance"} sent a transition`);
      assert.equal(PARKED.status, "in_progress", "and the issue stays landed where it stood");
    }
  } finally {
    Object.assign(PARKED, OPENED);
  }
});
