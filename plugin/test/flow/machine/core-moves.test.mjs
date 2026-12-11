/* A status move is one core serves from where the issue stands: the issue's standing names its legal
   moves (`GET /api/projects/:id/issues/standing/:key`, `moves`), so the ladder's move is read against
   that list before anything is sent, and one core does not serve is refused here naming the moves it
   does. A move core serves goes out in its words: the status, then the work step. */
import assert from "node:assert/strict";
import test from "node:test";

import { ranAsync, tempHome } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";
import { render } from "../../../src/flow/record/page.mjs";

process.env.XDG_CONFIG_HOME = tempHome("core-moves").path;

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const HOLDER = "this-run";
const LEASE = { holder: HOLDER, agent: "claude-code_2-1-258_agent", pid: String(process.pid), renewedAt: new Date().toISOString(), minutes: 30 };
const ISSUE = {
  documentId: "approved-uuid",
  issueId: "ISS-91",
  projectId: "00000000-0000-4000-8000-000000000004",
  status: "approved",
  title: "a change built on a branch",
  description: "no mark here",
  complexity: "s",
  sessionContext: { lease: LEASE, worklog: { branch: "iss-91-the-work" } },
};
const state = {
  calls: [],
  issues: [ISSUE],
  comments: {},
  answer: {},
  served: [],
  core: { criteria: [], retired: [] },
};
state.answer["forge_issues.criteria"] = () => state.core;
state.answer.forge_issues = (args) => {
  if (args.action === "list") return { issues: [ISSUE], returned: 1, hasMore: false };
  if (args.action === "moves") return { key: args.key, status: ISSUE.status, moves: state.served.map((to) => ({ to })) };
  if (args.action === "get") return args.documentId === ISSUE.documentId ? ISSUE : {};
  if (args.action === "transition") return Object.assign(ISSUE, { status: args.data.status });
  if (args.action === "update" && args.data?.workState && state.noStep) {
    return { refused: "BAD_REQUEST: The field workState is not one this call takes. No fields to update." };
  }
  if (args.action === "update") return Object.assign(ISSUE, args.data);
  return { documentId: args.documentId, ...(args.data ?? {}) };
};
const { tracker, env: ENV } = await trackerFor(state);
test.after(() => tracker.close());
const forge = (...argv) => ranAsync(FORGE, argv, { ...ENV, FORGE_SESSION_ID: HOLDER });
const sent = (action) => state.calls.filter((one) => one.name === "forge_issues" && one.args.action === action);

test("a move core does not serve from where the issue stands is refused before it is sent, naming what core serves", async () => {
  Object.assign(ISSUE, { status: "approved" });
  state.served = ["needs_info", "on_hold", "dropped"];
  state.calls = [];
  const run = await forge("advance", "ISS-91");
  assert.equal(run.status, 1, `${run.stdout}${run.stderr}`);
  assert.equal(sent("moves").length, 1, "the legal moves were read off core's standing of the issue");
  assert.equal(sent("transition").length, 0, "and the move core does not serve was never sent");
  assert.match(run.stderr, /needs_info, on_hold, dropped/u, "the refusal names the moves core serves");
  assert.match(run.stderr, /in_progress/u, "and the move that was asked for");
  assert.equal(ISSUE.status, "approved");
});

test("a move core serves goes out in its words: the status, then the work step", async () => {
  Object.assign(ISSUE, { status: "approved", workState: null });
  state.served = ["in_progress", "needs_info", "on_hold", "dropped"];
  state.calls = [];
  const run = await forge("advance", "ISS-91");
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  const [moved] = sent("transition");
  assert.equal(moved?.args.data.status, "in_progress", "the transition names a status core holds");
  const stepped = sent("update").find((one) => one.args.data.workState);
  assert.deepEqual(stepped?.args.data.workState, { step: "build" }, "and the step is core's work step");
  assert.match(run.stdout, /approved -> in_progress:build/u, "the reply names the place in core's words");
  assert.doesNotMatch(run.stdout + run.stderr, /\b(confirmed|developed|testing)\b/u, "and no legacy status");
});

/* A tracker taking no `workState` refused the step after the move landed, and the transport printed its refusal bare, so the run could not tell the move had landed (FB-57, ISS-84). */
test("a step the tracker refuses after the move landed is framed by the status the move landed at", async () => {
  Object.assign(ISSUE, { status: "approved", workState: null });
  state.served = ["in_progress", "needs_info", "on_hold", "dropped"];
  state.noStep = true;
  state.calls = [];
  const run = await forge("advance", "ISS-91");
  state.noStep = false;
  assert.equal(run.status, 1, `${run.stdout}${run.stderr}`);
  assert.equal(ISSUE.status, "in_progress", "the move landed");
  assert.match(run.stderr, /ISS-91 on .* moved from approved to in_progress, and the work step `build`/u, run.stderr);
  assert.match(run.stderr, /workState is not a field the tracker's update route takes/u, run.stderr);
  assert.doesNotMatch(run.stderr.split("\n")[0], /^BAD_REQUEST/u, "and it does not open on the bare transport line");
});

test("where core's criteria read is refused at approved, advance does not walk to the build and names what it could not confirm", async () => {
  Object.assign(ISSUE, { status: "approved", workState: null });
  state.served = ["in_progress", "needs_info", "on_hold", "dropped"];
  state.core = { refused: "the criteria read failed" };
  state.calls = [];
  const run = await forge("advance", "ISS-91");
  state.core = { criteria: [], retired: [] };
  assert.equal(run.status, 1, `${run.stdout}${run.stderr}`);
  assert.equal(sent("transition").length, 0, "no move to the build was sent");
  assert.equal(ISSUE.status, "approved", "the issue stays at approved");
  const said = `${run.stdout}${run.stderr}`;
  assert.match(said, /core's criteria read was refused \(.*the criteria read failed\), so the criteria core holds cannot be confirmed/u, said);
  assert.match(said, /cannot be confirmed before the build/u, said);
});

test("where the tracker serves no criteria route and the issue field holds numbered criteria, advance walks past approved (ISS-152)", async () => {
  const kept = ISSUE.acceptanceCriteria;
  Object.assign(ISSUE, { status: "approved", workState: null, acceptanceCriteria: "1. first\n2. second" });
  state.served = ["in_progress", "needs_info", "on_hold", "dropped"];
  state.core = { refused: "ROUTE_ABSENT: No route answers GET /api/issues/<uuid>/criteria." };
  state.calls = [];
  const run = await forge("advance", "ISS-91");
  state.core = { criteria: [], retired: [] };
  ISSUE.acceptanceCriteria = kept;
  assert.equal(sent("transition").length, 1, `${run.stdout}${run.stderr}`);
  assert.equal(ISSUE.status, "in_progress", "the move landed");
});

test("an eligible merged issue on a tracker with no work step is not left at the plan, and the walk goes on past approved", async () => {
  Object.assign(ISSUE, { status: "approved", workState: undefined, mergedAt: "2026-12-07T10:00:00.000Z" });
  state.served = ["in_progress", "needs_info", "on_hold", "dropped"];
  state.calls = [];
  const first = await forge("advance", "ISS-91");
  assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
  assert.equal(ISSUE.status, "in_progress", "the move landed");
  const second = await forge("advance", "ISS-91", "--owed");
  assert.equal(second.status, 0, `${second.stdout}${second.stderr}`);
  assert.match(second.stdout, /ISS-91 is in_progress:build; in_progress:test is next/u, second.stdout);
  assert.doesNotMatch(second.stdout + second.stderr, /in_progress:plan|approved is next/u, "no walk back to the plan, nor to approved");
});

/* A tracker with no workState column refused the step after the move landed, so the next read put the issue back at the plan and advance walked it to approved again (ISS-151). */
test("a tracker holding no work step walks an eligible issue from approved to in_progress:test with no workState write", async () => {
  const kept = ISSUE.sessionContext;
  const SHA = "9e24c2af0000000000000000000000000000abcd";
  const comment = (body) => ({ createdAt: new Date().toISOString(), authorId: "agent", body });
  state.comments[ISSUE.documentId] = [
    comment(render("review", { reviewer: "codex", commit: SHA, outcome: "approved" })),
    comment(`mark_merged target=base — at ${SHA}`),
  ];
  Object.assign(ISSUE, { status: "approved", workState: undefined, mergedAt: "2026-12-07T10:00:00.000Z",
    sessionContext: { lease: LEASE, worklog: { branch: "iss-91-the-work" } } });
  state.served = ["in_progress", "needs_info", "on_hold", "dropped"];
  state.calls = [];
  try {
    const first = await forge("advance", "ISS-91");
    assert.equal(first.status, 0, `${first.stdout}${first.stderr}`);
    assert.equal(ISSUE.status, "in_progress", "the first move landed");
    assert.equal(ISSUE.sessionContext?.worklog?.step, "build", "and the build is recorded in the lease");
    const second = await forge("advance", "ISS-91");
    assert.equal(second.status, 0, `${second.stdout}${second.stderr}`);
    assert.equal(ISSUE.sessionContext?.worklog?.step, "test", "the test step is recorded in the lease");
    const read = await forge("issue", "ISS-91");
    assert.match(read.stdout, /in_progress:test/u, read.stdout);
    assert.equal(sent("update").filter((one) => one.args.data.workState).length, 0, "no workState was sent across either move");
    assert.equal(sent("transition").length, 1, "only the build move was a status transition; the test step rides the lease");
  } finally {
    ISSUE.sessionContext = kept;
    delete state.comments[ISSUE.documentId];
  }
});
