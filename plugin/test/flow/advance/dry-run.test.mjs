/* `forge advance --dry-run` (forge REQ-137 BC-3): the lane's move tried, every check run, nothing
   written. Spawned against a tracker that records every request, so "nothing written" is read off the
   requests the call made and not off what it printed. */
import assert from "node:assert/strict";
import test from "node:test";

import { ranAsync, tempHome } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";

const { render } = await import("../../../src/flow/record/page.mjs");

process.env.XDG_CONFIG_HOME = tempHome("advance-dry-run").path;

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const HOLDER = "this-run";
const LEASE = { holder: HOLDER, agent: "claude-code_2-1-258_agent", pid: String(process.pid), renewedAt: new Date().toISOString(), minutes: 30 };
const OTHER = { ...LEASE, holder: "another-run", pid: "1" };
const ISSUE = {
  documentId: "dry-uuid",
  issueId: "ISS-98",
  status: "open",
  title: "the move tried before it is made",
  description: "no mark here",
  sessionContext: { lease: LEASE },
};
const CONFIRMED = [{ createdAt: "2026-09-04T10:00:00.000Z", authorId: "agent",
  body: render("confirmation", { where: ["a.mjs"], is: "it holds", finding: "holds" }) }];
const state = {
  calls: [],
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: true } },
  issues: [ISSUE],
  comments: { "dry-uuid": CONFIRMED },
  answer: {},
};
state.answer.forge_config = () => ({ config: state.config });
state.answer.forge_issues = (args) => {
  if (args.action === "list") return { issues: [ISSUE], returned: 1, hasMore: false };
  if (args.action === "get") return ISSUE;
  if (args.action === "moves") return { moves: state.moves ?? [{ to: "in_progress" }, { to: "on_hold" }] };
  if (args.action === "transition") {
    ISSUE.status = args.data.status;
    return { ...ISSUE };
  }
  return Object.assign(ISSUE, args.data ?? {});
};
const { tracker, env: ENV } = await trackerFor(state);
test.after(() => tracker.close());
const advance = (...argv) => ranAsync(FORGE, ["advance", "ISS-98", ...argv], { ...ENV, FORGE_SESSION_ID: HOLDER });
const writesSince = (before) => state.calls.slice(before).filter((one) => one.method !== "GET");

test("a dry run tries the move to its last check, prints the calls it would send, and writes nothing", async () => {
  const before = state.calls.length;
  const run = await advance("--dry-run");
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.match(run.stdout, /^advance ISS-98 --dry-run: every check passed and nothing was written\. The call would:$/mu, run.stdout);
  assert.match(run.stdout, /renew the lease this run holds/u, "the lease the write would renew is read, not written");
  assert.match(run.stdout, /send the transition open -> in_progress: \{"status":"in_progress"\}/u, run.stdout);
  assert.match(run.stdout, /write the work step `plan`/u, run.stdout);
  assert.deepEqual(writesSince(before), [], "no request but a read reached the tracker");
  assert.equal(ISSUE.status, "open", "and the issue stands where it stood");
  const moved = await advance();
  assert.equal(moved.status, 0, `${moved.stdout}${moved.stderr}`);
  assert.equal(ISSUE.status, "in_progress", "the same call without the flag makes the move the dry run named");
  Object.assign(ISSUE, { status: "open", workState: null, sessionContext: { lease: LEASE } });
});

test("a dry run refuses where the move would be refused, and still writes nothing", async () => {
  const cases = [
    ["a move core does not serve", () => { state.moves = [{ to: "on_hold" }]; }, /core serves no move from open to in_progress/u],
    ["another run's lease", () => { ISSUE.sessionContext = { lease: OTHER }; }, /another-run/u],
    ["a record that does not earn the move", () => { state.comments["dry-uuid"] = []; }, /no confirmation/u],
  ];
  for (const [what, plant, said] of cases) {
    plant();
    const before = state.calls.length;
    try {
      const run = await advance("--dry-run");
      assert.equal(run.status, 1, `${what}: ${run.stdout}`);
      assert.match(`${run.stdout}${run.stderr}`, said, `${what}: ${run.stdout}${run.stderr}`);
      assert.deepEqual(writesSince(before), [], `${what}: a request that writes reached the tracker`);
    } finally {
      state.moves = null;
      ISSUE.sessionContext = { lease: LEASE };
      state.comments["dry-uuid"] = CONFIRMED;
    }
  }
});

test("a dry run rides the lane's move alone, and is refused beside every other form before any request", async () => {
  for (const [argv, said] of [
    [["--owed"], /--dry-run tries the move and --owed rehearses what it is owed/u],
    [["--park", "blocked", "--why", "w"], /a park is rehearsed by --owed/u],
    [["--set", "approved", "--why", "w"], /--set is no step of the lane and has no dry run/u],
    [["--next", "the build"], /--next is a line the move writes/u],
  ]) {
    const before = state.calls.length;
    const run = await advance("--dry-run", ...argv);
    assert.equal(run.status, 1, `${argv.join(" ")}: ${run.stdout}`);
    assert.match(run.stderr, said, run.stderr);
    assert.deepEqual(state.calls.slice(before), [], `${argv.join(" ")} reached the tracker before refusing`);
  }
});
