/* A failed verdict holds every place from the judging one to the close, which a fail reaches only
   moved out in --unmet (forge ISS-1062). The builder's records turn writes its
   verdicts after the landing has already entered `in_progress:release`, and a fail read by that rung
   alone was judged by nothing once the issue had passed it: ISS-2507 went on to `awaiting_release`
   with a failed criterion on its page (ISS-2511). */
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { ranAsync, tempHome } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("fail-holds").path;
const { render } = await import("../../../src/flow/record/page.mjs");
const { CHECKS, judgedOwed, viewFrom, correctedForm } = await import("../../../src/flow/earned.mjs");
const { foldedBody } = await import("../../../src/flow/earned/findings.mjs");

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const CRITERIA = "1. The first outcome.\n2. The second outcome.";
const HANDLE = "6bd04311";

let clock = 0;
const at = () => `2026-09-25T10:${String((clock += 1)).padStart(2, "0")}:00.000Z`;
const comment = (body, extra = {}) => ({ documentId: `c-${clock + 1}`, createdAt: at(), authorId: "agent", body, ...extra });
const mark = () => comment(`mark_merged target=base — merged to master at ${COMMIT}`);
const entered = (status, from) => comment(`**Moved to ${status}** — moved from \`${from}\``);
const verdict = (number, value, extra = {}) => comment(render("verdict", {
  criterion: `${number} — text`, verdict: value, commit: COMMIT, evidence: [COMMIT], ...extra,
}));
const pass = (number) => verdict(number, "pass");
const fail = (number) => verdict(number, "fail", { why: "35 test files against a ceiling of 30" });
const short = (number) => verdict(number, "short", { why: "one column rounds", filed: "ISS-9" });
const corrected = (number, why = "the criterion itself was wrong") => comment(render("correction", {
  moved: "the criterion as corrected", why, corrects: `criteria:${number}`,
}));
const ruling = (outcome) => comment(render("triage", { outcome, "would-have-caught": "a criterion naming the order" }, "0"));

const ISSUE = { acceptanceCriteria: CRITERIA, mergedAt: "2026-09-25T09:00:00.000Z", attachments: [] };
const owed = (status, comments, issue = {}) =>
  CHECKS[status](viewFrom("the-uuid", { ...ISSUE, ...issue }, comments), "ISS-7");
const naming = (status, comments, number, issue) =>
  owed(status, comments, issue).filter((one) => one.what.includes(`criterion ${number}`));

test("a whole fail standing on a criterion refuses awaiting_release, naming the criterion", () => {
  const page = [mark(), pass(1), fail(2)];
  for (const status of ["awaiting_release"]) {
    assert.deepEqual(naming(status, page, 2).map((one) => one.what), ["criterion 2 failed its verdict"],
      `${status} is refused on the failed criterion, by name`);
    assert.deepEqual(naming(status, page, 1), [], `${status}: and the passing criterion beside it is not named`);
  }
});

test("the item a failed verdict raises past the judging carries the verdict write for that criterion", () => {
  const page = [mark(), pass(1), fail(2)];
  for (const status of ["awaiting_release"]) {
    const [item] = naming(status, page, 2);
    assert.match(item?.command ?? "", /^forge record verdict ISS-7 --criterion 2 --verdict <pass\|fail\|skipped\|short> --commit 0123456789abcdef0123456789abcdef01234567 /u,
      `${status}: the one write that answers it, at the commit the mark names`);
  }
});

test("a fail written after the issue entered in_progress:release refuses awaiting_release as one written before it", () => {
  const earlier = [mark(), pass(1), fail(2), entered("in_progress", "in_progress")];
  const later = [mark(), pass(1), entered("in_progress", "in_progress"), fail(2)];
  const said = (page) => naming("awaiting_release", page, 2).map((one) => one.what);
  assert.deepEqual(said(later), ["criterion 2 failed its verdict"], "the records turn's own fail holds the rung");
  assert.deepEqual(said(later), said(earlier), "exactly as a fail the judging rung read");
});

test("a whole short verdict carrying its row does not hold awaiting_release", () => {
  const page = [mark(), pass(1), short(2)];
  assert.deepEqual(naming("awaiting_release", page, 2), [], "awaiting_release: the shortfall released the change");
});

test("a fail superseded by a later pass on the same criterion holds nothing past the judging", () => {
  assert.deepEqual(naming("awaiting_release", [mark(), pass(1), fail(2), pass(2)], 2), [],
    "the latest verdict is the one standing");
});

/* A fail written before a reopen's ruling would be named twice at the later rungs — once by
   failedOwed (which fires on `fail` alone, staleness or not) and once by judgedSince (the
   reopen's own reading) — so pastJudgingOwed leaves a stale number out of failedOwed's own set,
   naming it once, by judgedSince, instead: one criterion, one reason (codex review). The judging
   place itself is unaffected and unchanged: `verdictsOwed`'s own embedded fail check still runs beside
   `judgedSince` there, out of this fix's scope, so the two counts need not agree. */
test("a stale fail is named once, by the reopen route, not doubled with the fail route", () => {
  const staleFail = [mark(), fail(2), ruling("wrong-test")];
  for (const status of ["awaiting_release"]) {
    assert.deepEqual(naming(status, staleFail, 2).map((one) => one.what), [
      "the verdict on criterion 2 was written before this reopen's triage, and a reopen judges again",
    ], `${status}: named once, by the reopen route, not twice`);
  }
  assert.ok(judgedOwed(viewFrom("the-uuid", ISSUE, staleFail), "ISS-7")
    .filter((one) => one.what.includes("criterion 2")).length >= 1,
    "in_progress:release (out of this fix's scope, unchanged) still names it too, so the criterion is never left unheld anywhere");
});

/* A criterion the judgement proved wrong, not the code, is corrected in the open rather than left
   waiting on a verdict the code cannot make (ISS-2362). The need names that route beside the fresh
   verdict, and taking it — the number gone from the current criteria — clears the hold (ISS-2430). */
test("the need names both routes clear of a fail, and a recorded correction is what clears it", () => {
  const page = [mark(), pass(1), fail(2)];
  for (const status of ["awaiting_release"]) {
    const [item] = naming(status, page, 2);
    assert.match(item?.command ?? "",
      /^forge record verdict ISS-7 --criterion 2 --verdict <pass\|fail\|skipped\|short> --commit 0123456789abcdef0123456789abcdef01234567 /u,
      `${status}: the fresh verdict, checked against the known form independently of correctedForm`);
    assert.equal(item?.command, `${item.command.split("\n")[0]}\n  or, where the criterion itself was wrong: ${correctedForm("ISS-7", 2)}`,
      `${status}: the correction route is the exact string the shared correctedForm returns, beside the fresh verdict`);
  }
  const droppedField = { acceptanceCriteria: "1. The first outcome." };
  for (const status of ["awaiting_release"]) {
    assert.ok(naming(status, page, 2, droppedField).length,
      `${status}: the criteria field alone dropping the number is not a correction, so the old fail still holds`);
  }
  const withCorrection = [...page, corrected(2)];
  for (const status of ["awaiting_release"]) {
    assert.deepEqual(naming(status, withCorrection, 2, droppedField), [],
      `${status}: a recorded correction naming criterion 2 is what clears the old fail on that number`);
  }
});

test("a failed carrier of a folded finding is named by exactly one item past the judging", () => {
  const carried = { acceptanceCriteria: `1. The first outcome.\n2. Takes the name — finding ${HANDLE}.` };
  const folded = comment(foldedBody("the attach verb refuses a name", "## Outcome\n\nit takes it\n"),
    { documentId: `${HANDLE}-be5c-4f45-81fb-32e3c05c1886` });
  const page = [folded, mark(), pass(1), fail(2)];
  assert.deepEqual(naming("awaiting_release", page, 2, carried).map((one) => one.what), ["criterion 2 failed its verdict"],
    "one reading of the failed verdict, not a second for the finding it carries");
});

test("at in_progress:release a failed verdict raises the one item it always raised", () => {
  const items = owed("in_progress:release", [mark(), pass(1), fail(2)]).map((one) => one.what);
  assert.deepEqual(items, ["criterion 2 failed its verdict"], "the judging rung's refusal did not double");
});

/* Spawned from here down: whether a write moves the status is the tracker's to count. */
const held = {
  documentId: "held-uuid",
  issueId: "ISS-7",
  status: "awaiting_release",
  title: "the change past its judging",
  description: "no mark here",
  acceptanceCriteria: CRITERIA,
  mergedAt: "2026-09-25T09:00:00.000Z",
  attachments: [],
};
const state = { calls: [], issues: [held], comments: { "held-uuid": [mark(), pass(1), pass(2)] }, answer: {} };
state.answer.forge_issues = (args) => {
  if (args.action === "list") return { issues: state.issues, returned: state.issues.length, hasMore: false };
  if (args.action === "get") return held;
  if (args.action === "update") return Object.assign(held, args.data);
  return { documentId: args.documentId, ...(args.data ?? {}) };
};
state.answer.forge_comments = (args) => {
  if (args.action === "list") {
    const page = state.comments[args.filters?.issue] ?? [];
    return { comments: page, returned: page.length, hasMore: false };
  }
  const page = (state.comments[args.data?.issue] ??= []);
  const id = `comment-${page.length}`;
  page.push({ documentId: id, createdAt: at(), body: args.data?.body });
  return { documentId: id };
};
const { tracker, env: ENV } = await trackerFor(state);
after(() => tracker.close());
const env = { ...ENV, FORGE_SESSION_ID: "fail-holds-session" };
const ask = (...argv) => ranAsync(FORGE, argv, env);

/* The page carries comments this session has not been shown, so the first claim is held and the
   second takes the lease; that the hold fires is not this file's to test. */
before(async () => {
  await ask("claim", "ISS-7", "--unheld");
  const claimed = await ask("claim", "ISS-7", "--unheld");
  assert.equal(claimed.status, 0, `the lease every write needs: ${claimed.stderr}`);
});

test("an issue at awaiting_release keeps that status when a fail is written, and the close names that criterion", async () => {
  const run = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT,
    "--criterion", "2", "--verdict", "fail", "--why", "35 test files against a ceiling of 30");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(held.status, "awaiting_release", "the write moved the issue nowhere, down included");
  const moves = state.calls.filter((one) => one.name === "forge_issues" && one.args?.data?.status);
  assert.deepEqual(moves.map((one) => one.args.data.status), [], "and no status was sent at all");
  const next = await ask("advance", "ISS-7", "--owed");
  assert.match(`${next.stdout}${next.stderr}`, /criterion 2 failed its verdict/u, `${next.stdout}${next.stderr}`);
  assert.match(`${next.stdout}${next.stderr}`, /forge advance ISS-7 --unmet '/u, "and names the close that moves it out");
});

/* The fail is placed, so the shortfall is not this CLI's to hold: core judges whether --unmet placed it (forge ISS-1062). */
test("a plain close past the fail is refused before it is sent, and one placing it in --unmet is sent whole", async () => {
  const sent = () => state.calls.filter((one) => one.name === "forge_issues" && one.args?.data?.status === "closed");
  const plain = await ask("advance", "ISS-7", "--to", "closed", "--why", "no release carries it");
  assert.equal(plain.status, 1, plain.stdout);
  assert.match(`${plain.stdout}${plain.stderr}`, /criterion 2 failed its verdict/u, plain.stderr);
  assert.deepEqual(sent(), [], "the close was sent over a fail nothing placed");
  const unmet = [{ criterion: 2, to: { issue: "ISS-9" } }];
  const placed = await ask("advance", "ISS-7", "--to", "closed", "--why", "no release carries it", "--unmet", JSON.stringify(unmet));
  assert.equal(placed.status, 0, placed.stderr);
  assert.deepEqual(sent().map((one) => one.args.data), [{ status: "closed", unmet, reason: "no release carries it" }]);
});
