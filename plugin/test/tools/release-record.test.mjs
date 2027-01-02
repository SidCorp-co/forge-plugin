/* `forge release-batch` past status and clear: the reads a release is decided by, the writes that put
   one on the record, and what a refusal of one says. Spawned against a fakeTracker, every case reading
   the method, path and body its HTTP server received rather than what the verb meant to send
   (ISS-1992). */
import assert from "node:assert/strict";
import test, { after } from "node:test";

import { fakeTracker, projectRoom, ranAsync, tempRoom } from "../fixtures.mjs";
import { OWN } from "../fixtures/own-keys.mjs";

const FORGE = new URL("../../bin/forge", import.meta.url).pathname;
const RUN_ID = "cccccccc-0000-4000-8000-000000000003";
const ONE = "dddddddd-0000-4000-8000-000000000001";
const TWO = "eeeeeeee-0000-4000-8000-000000000002";
const SHA = "0ad77c2a5f00000000000000000000000000beef";
const ACCOUNT = "deployed by hand through the live Coolify binding, the batch being refused";

const state = {
  issues: [
    { documentId: ONE, issueId: "ISS-1", title: "one", status: "awaiting_release" },
    { documentId: TWO, issueId: "ISS-2", title: "two", status: "awaiting_release" },
  ],
  release: {},
  answer: {
    forge_release_batch: (args) => {
      const held = state.release[args.action];
      if (held === undefined) throw new Error(`release double asked for an action it does not know: ${args.action}`);
      return typeof held === "function" ? held(args) : held;
    },
  },
};

const tracker = await fakeTracker(state);
after(() => tracker.close());
const room = projectRoom(tempRoom("release-record-cwd-"), tracker.env.XDG_CONFIG_HOME, { slug: OWN.slug });

const ran = async (...argv) => {
  state.calls = [];
  const answer = await ranAsync(FORGE, ["release-batch", ...argv], tracker.env, room);
  const calls = (state.calls ?? []).map((one) => ({
    route: `${one.method} ${String(one.path).replace(/\/projects\/[^/]+\//u, "/projects/:id/")}`,
    args: one.args,
  }));
  const released = calls.filter((one) => /release-(batches|records|readiness)/u.test(one.route));
  return { ...answer, calls, released, routes: released.map((one) => one.route) };
};

const blocker = (code, message) => ({ code, message, httpStatus: 409, evaluated: true });

test("1. readiness prints each reason the tracker gives, by its code and the tracker's own sentence", async () => {
  state.release.readiness = { hasReleaseGate: true, releaseModel: "promote", warnings: [],
    blockers: [blocker("RELEASE_POOL_EMPTY", "No runner carries the release label."),
      blocker("RELEASE_RECORD_MISSING", "ISS-1 has no release note.")] };
  const run = await ran("readiness");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /blocked\s+2 reason\(s\)/u);
  assert.match(run.stdout, /^ {2}RELEASE_POOL_EMPTY: No runner carries the release label\.$/mu);
  assert.match(run.stdout, /^ {2}RELEASE_RECORD_MISSING: ISS-1 has no release note\.$/mu);
  assert.deepEqual(run.routes, ["GET /api/projects/:id/release-readiness"]);
});

test("2. readiness says in one line that nothing blocks a release where the tracker lists no reason", async () => {
  state.release.readiness = { hasReleaseGate: true, releaseModel: "promote", blockers: [], warnings: [] };
  const run = await ran("readiness");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^blocked\s+nothing: the tracker lists no reason a release would be refused now$/mu);
});

test("3. roster prints each waiting issue in the tracker's order, with its key, days waiting and the run holding it", async () => {
  state.release.roster = { gateStatus: "awaiting_release", currentVersion: "1.4.0", issues: [
    { id: TWO, displayId: "ISS-2", title: "two", waitingDays: 6, claimedByRunId: RUN_ID },
    { id: ONE, displayId: "ISS-1", title: "one", waitingDays: 2, claimedByRunId: null },
  ] };
  const run = await ran("roster");
  assert.equal(run.status, 0, run.stderr);
  const lines = run.stdout.split("\n").filter((line) => /^ {2}ISS-/u.test(line));
  assert.deepEqual(lines, [`  ISS-2  6 day(s)  two  held by run ${RUN_ID}`, "  ISS-1  2 day(s)  one"]);
  assert.deepEqual(run.routes, ["GET /api/projects/:id/release-batches/roster"]);
});

test("4. roster on a project with no release gate says it has none", async () => {
  state.release.roster = { gateStatus: null, issues: [] };
  const run = await ran("roster");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /gate\s+none: this project has no release gate/u);
});

const recorded = (extra = {}) => ({ runId: RUN_ID, commit: SHA, identity: SHA, readings: [],
  verification: "probed", closed: [ONE, TWO], failed: [], issues: [], ...extra });

test("5, 6. record sends the ids, the commit and the account to release-records and sends no transition", async () => {
  state.release.record = recorded();
  const run = await ran("record", "ISS-1", "ISS-2", "--commit", SHA, "--account", ACCOUNT);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.routes, ["POST /api/projects/:id/release-records"]);
  assert.deepEqual(run.released[0].args.data, { issueIds: [ONE, TWO], commit: SHA, account: ACCOUNT });
  const moves = run.calls.filter((one) => /transition|PATCH \/api\/issues/u.test(one.route));
  assert.deepEqual(moves, [], "the tracker closes them; this CLI moves no status");
});

test("7. record sends --provider-ref as the provider handle, and no handle without the flag", async () => {
  state.release.record = recorded();
  const given = await ran("record", "ISS-1", "--commit", SHA, "--account", ACCOUNT, "--provider-ref", "deploy-77");
  assert.equal(given.status, 0, given.stderr);
  assert.equal(given.released[0].args.data.providerRef, "deploy-77");
  const bare = await ran("record", "ISS-1", "--commit", SHA, "--account", ACCOUNT);
  assert.equal(bare.status, 0, bare.stderr);
  assert.ok(!("providerRef" in bare.released[0].args.data), JSON.stringify(bare.released[0].args.data));
});

test("8. a recorded release prints its run id, how the commit was verified, and each closed issue by key", async () => {
  state.release.record = recorded();
  const run = await ran("record", "ISS-1", "ISS-2", "--commit", SHA, "--account", ACCOUNT);
  assert.match(run.stdout, new RegExp(`^runId\\s+${RUN_ID}$`, "mu"));
  assert.match(run.stdout, new RegExp(`^verified\\s+probed: the deployment's probes read ${SHA}$`, "mu"));
  assert.match(run.stdout, /^closed\s+2 issue\(s\): ISS-1, ISS-2$/mu);
  state.release.record = recorded({ verification: "unverified", identity: null });
  const unverified = await ran("record", "ISS-1", "ISS-2", "--commit", SHA, "--account", ACCOUNT);
  assert.match(unverified.stdout, /^verified\s+unverified: the project declares no live verify probe/mu);
});

test("9. an issue the tracker could not close is printed by key with its reason, and the command exits non-zero", async () => {
  state.release.record = recorded({ closed: [ONE], failed: [{ id: TWO, reason: "TRANSITION_DENIED: held" }] });
  const run = await ran("record", "ISS-1", "ISS-2", "--commit", SHA, "--account", ACCOUNT);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /^closed\s+1 issue\(s\): ISS-1$/mu);
  assert.match(run.stderr, /^ {2}ISS-2: TRANSITION_DENIED: held$/mu);
});

test("10. record missing --commit, --account or every key is refused before any request", async () => {
  for (const [argv, owed] of [
    [["ISS-1", "--account", ACCOUNT], /--commit, the whole sha/u],
    [["ISS-1", "--commit", SHA], /--account, how the release was performed/u],
    [["--commit", SHA, "--account", ACCOUNT], /at least one issue key is owed/u],
  ]) {
    const run = await ran("record", ...argv);
    assert.equal(run.status, 1, argv.join(" "));
    assert.match(run.stderr, owed);
    assert.deepEqual(run.calls, [], `${argv.join(" ")} sent nothing`);
  }
});

test("10. a key named twice, and a flag given empty, are refused before any write rather than folded or dropped", async () => {
  for (const argv of [["record", "ISS-1", "ISS-1", "--commit", SHA, "--account", ACCOUNT],
    ["record", "ISS-1", "--commit", SHA, "--account", ACCOUNT, "--provider-ref", ""],
    ["finish", RUN_ID, "--commit", ""]]) {
    const run = await ran(...argv);
    assert.equal(run.status, 1, argv.join(" "));
    assert.match(run.stderr, /name the same issue|a value for --/u, run.stderr);
    assert.deepEqual(run.released, [], `${argv.join(" ")} wrote nothing`);
  }
});

/* The tracker's create body takes no re-cut key and derives one itself, so the flag is refused by name
   rather than sent to a strict schema or dropped. */
test("10b. --recut-of is refused by name before any write, saying the tracker derives the re-cut", async () => {
  for (const argv of [["start", "ISS-1", "--recut-of", "1.2.3"], ["start", "ISS-1", "--recut-of=1.2.3"]]) {
    const run = await ran(...argv);
    assert.equal(run.status, 1, argv.join(" "));
    assert.match(run.stderr, /--recut-of is no longer sent, and nothing was sent\. The tracker derives a re-cut/u, run.stderr);
    assert.deepEqual(run.calls, [], `${argv.join(" ")} sent nothing`);
  }
});

test("11. start with no key is refused before any request", async () => {
  const run = await ran("start");
  assert.equal(run.status, 1);
  assert.match(run.stderr, /at least one issue key is owed, and nothing was sent/u);
  assert.deepEqual(run.calls, []);
});

test("12. recorded reads a recorded release back and prints its commit, verification, account and issues", async () => {
  state.release.recorded = { runId: RUN_ID, projectId: "p", recordedAt: "2026-09-20T15:00:00.000Z", commit: SHA,
    identity: null, providerRef: null, account: ACCOUNT, readings: [], verification: "unverified",
    issues: [{ id: ONE, mergedAt: "2026-09-19T00:00:00.000Z", mergedCommitSha: SHA }] };
  const run = await ran("recorded", RUN_ID);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.routes, [`GET /api/projects/:id/release-records/${RUN_ID}`]);
  assert.match(run.stdout, new RegExp(`^commit\\s+${SHA}$`, "mu"));
  assert.match(run.stdout, /^verified\s+unverified:/mu);
  assert.match(run.stdout, new RegExp(`^account\\s+${ACCOUNT}$`, "mu"));
  assert.match(run.stdout, new RegExp(`^ {2}${ONE} {2}merged 2026-09-19`, "mu"));
});

test("13. start sends exactly the named issues' ids to batch create and prints the run id and the version", async () => {
  state.release.create = { runId: RUN_ID, jobId: "j", issueIds: [ONE], gateStatus: "awaiting_release",
    version: "1.5.0", ownerDeadlineAt: "2026-10-01T12:00:00.000Z" };
  const run = await ran("start", "ISS-1");
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.routes, ["POST /api/projects/:id/release-batches"]);
  assert.deepEqual(run.released[0].args.data, { issueIds: [ONE] });
  assert.match(run.stdout, new RegExp(`^runId\\s+${RUN_ID}$`, "mu"));
  assert.match(run.stdout, /^version\s+1\.5\.0$/mu);
});

test("13b. start forwards every field the cut body takes: version, name, summary, promotion and each change request", async () => {
  state.release.create = { runId: RUN_ID, jobId: "j", issueIds: [ONE], gateStatus: "awaiting_release", version: "1.15.0" };
  const run = await ran("start", "ISS-1", "--version", "1.15.0", "--name", "Owner cut", "--summary", "Two fixes.",
    "--promotion", "12", "--change-request", "7", "--change-request", "9");
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.released[0].args.data, { issueIds: [ONE], version: "1.15.0", name: "Owner cut",
    summary: "Two fixes.", promotion: { request: 12 }, changeRequests: [7, 9] });
  assert.match(run.stdout, /^version\s+1\.15\.0$/mu);
});

test("13c. start refuses a request number that is not whole, and a flag the cut body does not take, before anything is sent", async () => {
  for (const argv of [["--promotion", "twelve"], ["--change-request", "0"], ["--channel", "beta"]]) {
    const run = await ran("start", "ISS-1", ...argv);
    assert.notEqual(run.status, 0, `${argv.join(" ")} was taken`);
    assert.deepEqual(run.routes, [], `${argv.join(" ")} reached the tracker`);
    assert.ok(run.stderr.includes(argv[0]), run.stderr);
  }
});

test("13d. start forwards --bump, prints the step the cut chose and why, and names the run that works a batch queued no job (forge ISS-2352)", async () => {
  state.release.create = { runId: RUN_ID, jobId: null, issueIds: [ONE], gateStatus: "awaiting_release", version: "0.120.5",
    versionChoice: { step: "patch", why: "every issue in the roster is a fix: ISS-1 (bug)" },
    workedBy: { kind: "run", runId: "ffffffff-0000-4000-8000-00000000000f", sessionId: "s" }, ownerDeadlineAt: null };
  const run = await ran("start", "ISS-1", "--bump", "patch");
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.released[0].args.data, { issueIds: [ONE], bump: "patch" });
  assert.match(run.stdout, /^version\s+0\.120\.5$/mu);
  assert.match(run.stdout, /^chose\s+patch: every issue in the roster is a fix: ISS-1 \(bug\)$/mu);
  assert.match(run.stdout, /^worked by\s+run ffffffff-0000-4000-8000-00000000000f: no release job was queued; that run carries the batch$/mu);

  state.release.create = { ...state.release.create, alreadyWorking: true };
  const again = await ran("start", "ISS-1");
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /^already\s+this roster's release is already at work, so nothing was cut$/mu);
});

/* Core takes a master's cut while a builder run is open under it only from the seat its pane's gate
   exports, as `forge-runner api` sends it (forge ISS-2095); a cut naming none was refused (ISS-2435). */
test("13e. start from a master pane with a builder run open sends the pane's seat, and cuts where forge-runner api cuts (forge ISS-2435)", async () => {
  const cut = { runId: RUN_ID, jobId: "j", issueIds: [ONE], gateStatus: "awaiting_release", version: "1.5.1" };
  state.release.create = () => (state.calls.at(-1).seat === "lead" ? cut
    : { refused: "a call on the master's checkout credential naming no seat in x-forge-seat while 1 run(s) are open",
      status: 403, code: "PERMISSION_FORBIDDEN" });
  const from = async (seat) => {
    state.calls = [];
    const answer = await ranAsync(FORGE, ["release-batch", "start", "ISS-1"], { ...tracker.env, FORGE_SEAT: seat }, room);
    const sent = state.calls.find((one) => one.path.endsWith("/release-batches"));
    return { ...answer, seat: sent?.seat };
  };
  const lead = await from("lead");
  assert.equal(lead.status, 0, lead.stderr);
  assert.equal(lead.seat, "lead");
  assert.match(lead.stdout, new RegExp(`^runId\\s+${RUN_ID}$`, "mu"));
  assert.equal((await from(" subagent ")).seat, "subagent", "the seat is read trimmed, as the runner reads it");
  for (const unseated of ["", "master"]) {
    const run = await from(unseated);
    assert.equal(run.seat, null, `FORGE_SEAT=${unseated} sent a seat`);
    assert.notEqual(run.status, 0, `FORGE_SEAT=${unseated} cut`);
    assert.match(run.stderr, /PERMISSION_FORBIDDEN|naming no seat/u, run.stderr);
  }
});

test("14. finish sends the commit to that run's finish route and prints the state the tracker answered", async () => {
  state.release.finish = { runId: RUN_ID, finish: { state: "verifying", commit: SHA } };
  const run = await ran("finish", RUN_ID, "--commit", SHA);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.routes, [`POST /api/projects/:id/release-batches/${RUN_ID}/finish`]);
  assert.deepEqual(run.released[0].args.data, { commit: SHA });
  assert.match(run.stdout, /^finish\s+verifying$/mu);
});

test("15. finish without --commit sends a body carrying no commit", async () => {
  state.release.finish = { runId: RUN_ID, finish: { state: "accepted", commit: null } };
  const run = await ran("finish", RUN_ID);
  assert.equal(run.status, 0, run.stderr);
  assert.ok(!("commit" in (run.released[0].args.data ?? {})), JSON.stringify(run.released[0].args.data));
});

test("15a. finish sends --note as the run's account, and a finish without one carries none (forge ISS-1334)", async () => {
  state.release.finish = { runId: RUN_ID, finish: { state: "verifying", commit: SHA } };
  const run = await ran("finish", RUN_ID, "--commit", SHA, "--note", "Tagged v1.4.0; deployed and watched live.");
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.released[0].args.data, { commit: SHA, note: "Tagged v1.4.0; deployed and watched live." });
  assert.ok(!("note" in (await ran("finish", RUN_ID, "--commit", SHA)).released[0].args.data));
});

test("15b. finish and record send each --site as sites [{name, serves}], and a body without one carries none", async () => {
  state.release.finish = { runId: RUN_ID, finish: { state: "verifying", commit: SHA } };
  const finished = await ran("finish", RUN_ID, "--commit", SHA, "--site", "mail.sidcorp.co=1.4.0", "--site", "webmail=1.4.0");
  assert.equal(finished.status, 0, finished.stderr);
  assert.deepEqual(finished.released[0].args.data, { commit: SHA,
    sites: [{ name: "mail.sidcorp.co", serves: "1.4.0" }, { name: "webmail", serves: "1.4.0" }] });
  state.release.record = recorded();
  const recordedRun = await ran("record", "ISS-1", "--commit", SHA, "--account", ACCOUNT, "--site", "webmail=" + SHA);
  assert.equal(recordedRun.status, 0, recordedRun.stderr);
  assert.deepEqual(recordedRun.released[0].args.data.sites, [{ name: "webmail", serves: SHA }]);
  assert.ok(!("sites" in (await ran("finish", RUN_ID)).released[0].args.data));
});

test("15c. a --site with no name or nothing served, or one named twice, is refused before anything is sent", async () => {
  for (const site of [["webmail"], ["=1.4.0"], ["webmail="], ["webmail=1", "--site", "webmail=2"]]) {
    const run = await ran("finish", RUN_ID, "--site", ...site);
    assert.equal(run.status, 1, site.join(" "));
    assert.deepEqual(run.routes, [], `${site.join(" ")} reached the tracker`);
    assert.match(run.stderr, /--site/u);
  }
});

test("15d. RELEASE_SITE_NOT_SHIPPED is said as a release that has not shipped, with the deploy, confirm or abort route", async () => {
  state.release.finish = { refused: "webmail serves 1.3.0, not 1.4.0", code: "RELEASE_SITE_NOT_SHIPPED" };
  const run = await ran("finish", RUN_ID, "--site", "mail.sidcorp.co=1.4.0");
  assert.equal(run.status, 1);
  assert.match(run.stderr, /RELEASE_SITE_NOT_SHIPPED: webmail serves 1\.3\.0/u);
  assert.match(run.stderr, /deploy that site or press its confirm.*--site <name>=<serves>; or abort the release/su);
});

const STATE_ROUTE = `GET /api/projects/:id/release-batches/${RUN_ID}/state`;
const finishBlock = (stdout) => stdout.split("\n").filter((line) => /^(finish|closed|failed|refused) /u.test(line));
const RED = { state: "failed", commit: SHA, closed: null, failed: null,
  refusal: { code: "RELEASE_NOT_VERIFIED", reason: "the probe reads 1111111, not the commit named", live: "1111111" } };
const PART = { state: "finished", commit: SHA, closed: [ONE], failed: [{ id: TWO, reason: "the issue had moved off releasing" }],
  refusal: null };

test("ISS-2114 5. a finish still in flight exits 0 and names status <runId> as the read of its verdict", async () => {
  for (const inFlight of ["accepted", "verifying", "closing"]) {
    state.release.finish = { runId: RUN_ID, finish: { state: inFlight, commit: SHA } };
    const run = await ran("finish", RUN_ID, "--commit", SHA);
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, new RegExp(`nothing more needs to be sent\\. Read its verdict: forge release-batch status ${RUN_ID}$`, "mu"),
      inFlight);
  }
});

test("ISS-2114 6. a finish whose attempt ended failed exits non-zero with the refusal's code and reason", async () => {
  state.release.finish = { runId: RUN_ID, finish: RED };
  const run = await ran("finish", RUN_ID, "--commit", SHA);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^ {2}RELEASE_NOT_VERIFIED: the probe reads 1111111, not the commit named$/mu);
  assert.match(run.stdout, /^refused\s+RELEASE_NOT_VERIFIED: the probe reads 1111111, not the commit named$/mu);
});

test("ISS-2114 7, 8. a finished batch exits non-zero naming each issue it could not close, and 0 where it closed all", async () => {
  state.release.finish = { runId: RUN_ID, finish: PART };
  const partly = await ran("finish", RUN_ID, "--commit", SHA);
  assert.equal(partly.status, 1);
  assert.match(partly.stderr, new RegExp(`^ {2}${TWO}: the issue had moved off releasing$`, "mu"));
  state.release.finish = { runId: RUN_ID, finish: { ...PART, closed: [ONE, TWO], failed: [] } };
  const whole = await ran("finish", RUN_ID, "--commit", SHA);
  assert.equal(whole.status, 0, whole.stderr);
  assert.match(whole.stdout, new RegExp(`^closed\\s+${ONE}, ${TWO}$`, "mu"));
});

test("ISS-2114 1, 2. status <runId> asks that run's state alone, prints its finish record whole, and exits 0 on a red one", async () => {
  for (const finish of [RED, PART]) {
    state.release.state = { runId: RUN_ID, runStatus: "running", finish };
    const run = await ran("status", RUN_ID);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(run.routes, [STATE_ROUTE]);
    assert.match(run.stdout, /^status\s+running$/mu);
    assert.match(run.stdout, new RegExp(`^finish\\s+${finish.state}$`, "mu"));
  }
  assert.match((await ran("status", RUN_ID)).stdout, new RegExp(`^failed\\s+${TWO}: the issue had moved off releasing$`, "mu"));
  state.release.state = { runId: RUN_ID, runStatus: "running", finish: RED };
  assert.match((await ran("status", RUN_ID)).stdout,
    /^refused\s+RELEASE_NOT_VERIFIED: the probe reads 1111111, not the commit named$/mu);
  state.release.state = { runId: RUN_ID, runStatus: "completed", finish: { ...PART, failed: [] } };
  assert.match((await ran("status", RUN_ID)).stdout, new RegExp(`^closed\\s+${ONE}$`, "mu"));
});

test("ISS-2114 3. status <runId> on a run no finish was sent for prints its status and says none was asked for", async () => {
  state.release.state = { runId: RUN_ID, runStatus: "running", finish: null };
  const run = await ran("status", RUN_ID);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^status\s+running$/mu);
  assert.match(run.stdout, /^finish\s+none asked for: no finish has been sent for this run$/mu);
});

test("ISS-2114 4. bare status prints the active run's finish record in the lines status <runId> prints", async () => {
  state.release.state = { runId: RUN_ID, runStatus: "running", finish: PART };
  state.release.active = { runId: RUN_ID, issueIds: [ONE, TWO], startedAt: "2026-10-01T00:00:00.000Z" };
  const bare = await ran();
  const byId = await ran("status", RUN_ID);
  assert.equal(bare.status, 0, bare.stderr);
  assert.ok(finishBlock(bare.stdout).length >= 3, bare.stdout);
  assert.deepEqual(finishBlock(bare.stdout), finishBlock(byId.stdout));
});

test("ISS-2114 1. status -h is a help request, never a runId: it prints status's usage and sends nothing", async () => {
  const run = await ran("status", "-h");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^Usage: forge release-batch \[status \[<runId>\]\]$/mu);
  assert.deepEqual(run.calls, []);
});

test("16. a refused write prints the first reason and every alsoBlocking one, and names readiness", async () => {
  state.release.record = { refused: "No runner carries the release label.", code: "RELEASE_POOL_EMPTY",
    details: { alsoBlocking: [blocker("RELEASE_RECORD_MISSING", "ISS-2 has no release note.")] } };
  const run = await ran("record", "ISS-1", "ISS-2", "--commit", SHA, "--account", ACCOUNT);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /RELEASE_POOL_EMPTY: No runner carries the release label\./u);
  assert.match(run.stderr, /^ {2}RELEASE_RECORD_MISSING: ISS-2 has no release note\.$/mu);
  assert.match(run.stderr, /forge release-batch readiness/u);
});

test("16. a refused read says what the tracker answered and points at no release route", async () => {
  state.release.recorded = { refused: "no release record under this id on this project", code: "NOT_FOUND" };
  const run = await ran("recorded", RUN_ID);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /NOT_FOUND: no release record under this id on this project/u);
  assert.doesNotMatch(run.stderr, /readiness/u, run.stderr);
});

test("18. a flag a subcommand does not declare is refused before any request", async () => {
  for (const argv of [["record", "ISS-1", "--commit", SHA, "--account", ACCOUNT, "--force", "x"],
    ["finish", RUN_ID, "--reason", "x"], ["roster", "--limit", "3"], ["readiness", "--all", "x"]]) {
    const run = await ran(...argv);
    assert.equal(run.status, 1, argv.join(" "));
    assert.deepEqual(run.calls, [], `${argv.join(" ")} sent nothing`);
  }
});

test("19. -h lists every subcommand beside status and clear", async () => {
  const run = await ran("-h");
  assert.equal(run.status, 0, run.stderr);
  for (const sub of ["status", "readiness", "roster", "start", "finish", "record", "recorded", "clear"]) {
    assert.match(run.stdout, new RegExp(`^ {2}${sub}\\b`, "mu"), sub);
  }
});
