/* A verdict names a run only where the caller declared one: an id inherited from the Claude Code session, a
   saved one or a minted one names a session and no run, so sending it as `run` is refused VERDICT_RUN_UNKNOWN
   on every credential that holds none, a person's among them (ISS-1735). */
import assert from "node:assert/strict";
import test, { after } from "node:test";

import { projectRoom, ranAsync, tempHome, tempRoom } from "../../../fixtures.mjs";
import { OWN, trackerFor } from "../../../fixtures/own-project.mjs";

const HOME = tempHome("verdict-inherited-run");
process.env.XDG_CONFIG_HOME = HOME.path;
const AWAY = projectRoom(tempRoom("verdict-inherited-run-away-"), process.env.XDG_CONFIG_HOME, OWN);
process.chdir(AWAY);

const FORGE = new URL("../../../../bin/forge", import.meta.url).pathname;
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const PROBE = JSON.stringify({ kind: "request", request: { method: "GET", path: "/health", as: "anonymous" }, expect: { status: 200 } });
const issue = { documentId: "run-uuid", issueId: "ISS-78", status: "developed", title: "the change being judged",
  description: "no mark here", acceptanceCriteria: "1. The first outcome.", mergedAt: "2026-09-20T09:00:00.000Z", attachments: [] };
const second = { ...issue, documentId: "run-uuid-2", issueId: "ISS-79" };
const third = { ...issue, documentId: "run-uuid-3", issueId: "ISS-80" };
const state = { calls: [], answer: {}, verdictAnswer: { verdictId: "v-1", duplicate: false, criterion: 1, notCounted: null } };
state.answer.forge_issues = (args) => {
  const row = [issue, second, third].find((one) => one.documentId === args.documentId) ?? issue;
  if (args.action === "list") return { issues: [issue, second, third], returned: 3, hasMore: false };
  if (args.action === "get") return row;
  if (args.action === "update") return Object.assign(row, args.data);
  return { documentId: args.documentId, ...(args.data ?? {}) };
};
state.answer["forge_issues.criteria"] = () =>
  ({ criteria: [{ n: 1, class: "observable", probe: null, statement: "outcome 1", latest: null }], retired: [] });
state.answer["forge_issues.verdicts"] = () => state.verdictAnswer;
state.answer.forge_comments = (args) => (args.action === "list"
  ? { comments: [{ documentId: "the-mark", createdAt: "2026-09-20T10:00:00.000Z", body: `mark_merged target=base — merged to master at ${COMMIT}` }],
    returned: 1, hasMore: false }
  : { documentId: "comment-1" });
const { tracker, env: ENV } = await trackerFor(state, [AWAY]);
after(() => tracker.close());

const verdict = (env, key = "ISS-78") => ranAsync(FORGE, ["record", "verdict", key, "--criterion", "1", "--verdict", "skipped",
  "--why", "x", "--commit", COMMIT, "--probe", PROBE, "--without-clip", "no screen"], { ...ENV, ...env });
const posts = (from) => state.calls.slice(from).filter((one) => one.name === "forge_issues.verdicts");

/* The lease every write needs, taken under the id the verdict is then written by. */
const held = async (env, key = "ISS-78") => {
  await ranAsync(FORGE, ["claim", key, "--unheld"], { ...ENV, ...env });
  const claimed = await ranAsync(FORGE, ["claim", key, "--unheld"], { ...ENV, ...env });
  assert.equal(claimed.status, 0, claimed.stderr);
};

test("an id inherited from the Claude session is no run: the verdict is sent once, with none", async () => {
  state.answer["forge_issues.verdicts"] = (call) => (call.data?.run
    ? { refused: "VERDICT_RUN_UNKNOWN: Leave run out to act as yourself", status: 422 } : state.verdictAnswer);
  const inherited = { CLAUDE_CODE_SESSION_ID: "the-parent-claude-session", FORGE_SESSION_ID: "" };
  await held(inherited);
  const from = state.calls.length;
  const run = await verdict(inherited);
  assert.equal(run.status, 0, run.stderr);
  const sent = posts(from);
  assert.equal(sent.length, 1, "no refused first attempt");
  assert.equal(sent[0].args.data.run, undefined, "and no run in it");
});

test("a run the caller declared is still sent, and a refusal that stands names the step to take", async () => {
  state.answer["forge_issues.verdicts"] = () => ({ refused: "VERDICT_RUN_UNKNOWN: still no run", status: 422 });
  const declared = { FORGE_SESSION_ID: "the-qa-session" };
  await held(declared, "ISS-79");
  const from = state.calls.length;
  const run = await verdict(declared, "ISS-79");
  assert.equal(run.status, 1, run.stdout);
  assert.equal(posts(from)[0].args.data.run, "the-qa-session");
  assert.match(run.stderr, /env -u FORGE_SESSION_ID forge record verdict/u, run.stderr);
});

test("a verdict the tracker refuses renews no lease: no write reaches the issue's session field", async () => {
  state.answer["forge_issues.verdicts"] = () => ({ refused: "VERDICT_RUN_UNKNOWN: still no run", status: 422 });
  const declared = { FORGE_SESSION_ID: "the-refused-session" };
  await held(declared, "ISS-80");
  const from = state.calls.length;
  const run = await verdict(declared, "ISS-80");
  assert.equal(run.status, 1, run.stdout);
  const leaseWrites = state.calls.slice(from).filter((one) => one.name === "forge_issues" && one.args.action === "update");
  assert.deepEqual(leaseWrites, [], "a refused verdict renewed the lease");
  assert.match(run.stderr, /env -u FORGE_SESSION_ID forge record verdict/u, run.stderr);
});
