/* A lease is written under a holder core places (forge ISS-2410, FB-1911): a box master's pane naming
   no run had every lease write refused LEASE_HOLDER_UNKNOWN, because the holder was its Claude Code
   session id. The tracker here refuses an unplaced holder as core does, so each case is red on a
   writer that sends the session id. */
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { existsSync, mkdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { fakeTracker, projectRoom, ranAsync, tempHome, tempRoom } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";
import { sharedHolder, sharedHolderSaid } from "../../../src/flow/lease/dispatched.mjs";
import { DOOR, NEGATIVE_MS, seatHeld, seatKey } from "../../../src/resolve/session/seat.mjs";

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const ISSUE = "55555555-5555-4555-8555-555555555555";
const SESSION = "0d4c1e6a-claude-code-session";
const BOX = "forge-master-sid-xeon-1";
const ACCOUNT = "user:7f3e0c52";

const issue = { documentId: ISSUE, issueId: "ISS-698", status: "in_progress", title: "one", attachments: [] };

const room = tempHome("lease-seat");
const runner = join(room.path, "forge-runner");
mkdirSync(runner, { recursive: true });
writeFileSync(join(runner, "config.toml"), 'device_name = "sid-xeon-1-dev"\n\n[runner]\n');
const file = join(room.path, "evidence.txt");
writeFileSync(file, "evidence\n");

const closing = [];
after(() => closing.forEach((close) => close()));

/** A tracker of its own per case, so the seat one case keeps is never the next one's: `seat` is what
 *  the door answers, null for a core without it, and `accepts` the holders core places. */
const UPLOADS = { forge_uploads: () => ({ id: "up-1", url: "/api/attachments/up/download" }) };

const paneOn = async (seat, accepts, extra = {}, { held = null, answers = UPLOADS, shown = issue } = {}) => {
  let context = held;
  const written = [];
  const state = { issues: [shown], comments: {}, answer: {}, seat };
  state.answer.forge_issues = (args) => {
    if (args.action === "list") return { issues: [shown], returned: 1, hasMore: false };
    if (args.action !== "update") return { ...shown, sessionContext: context };
    const holder = args.data?.sessionContext?.lease?.holder;
    if (holder && !accepts.includes(holder)) {
      return { refused: `the lease's holder \`${holder}\` names no declared open run, no open session and no `
        + "seat of the writer", status: 400, code: "LEASE_HOLDER_UNKNOWN" };
    }
    if (holder) written.push(holder);
    if (args.data && "sessionContext" in args.data) context = args.data.sessionContext;
    return { documentId: ISSUE, ...(args.data ?? {}) };
  };
  Object.assign(state.answer, answers);
  const { tracker, env } = await trackerFor(state);
  closing.push(() => tracker.close());
  /* A case failing midway leaves no open server holding the file past its own report. */
  tracker.unref();
  /* A master's pane: the Claude Code session, and no run of its own. */
  const pane = { ...env, CLAUDE_CODE_SESSION_ID: SESSION, AI_AGENT: "a-test-agent", ...extra };
  const run = (...argv) => ranAsync(FORGE, argv, pane);
  const attach = async () => {
    const claimed = await run("claim", "ISS-698", "--unheld");
    assert.equal(claimed.status, 0, claimed.stderr);
    const attached = await run("attach", "issue", "ISS-698", file);
    assert.equal(attached.status, 0, attached.stderr);
  };
  return { state, run, attach, holders: () => [...new Set(written)], context: () => context, home: env.XDG_CONFIG_HOME };
};

test("a box master's attach with no run of its own writes the box's seat the door names (FB-1911)", async () => {
  const pane = await paneOn({ seat: null, box: true, seats: [BOX, `${BOX}-dev`] }, [BOX, `${BOX}-dev`]);
  await pane.attach();
  assert.deepEqual(pane.holders(), [BOX], "every lease write names the box's master seat");
  assert.equal(pane.state.seatAsked, 1, "asked once, then kept for the next process");
});

test("against a core with no door, a box pane writes the seat that core takes, read off the runner", async () => {
  const pane = await paneOn(null, [BOX, `${BOX}-dev`], { FORGE_RUNNER_CONFIG_DIR: runner });
  await pane.attach();
  assert.deepEqual(pane.holders(), [BOX]);
  assert.equal(pane.state.seatAsked, 1, "the no-door answer is kept for the next process, not asked again (ISS-187)");
});

test("off FORGE_RUNNER_CONFIG_DIR, the runner's seat is read from its default directory, as its bindings are (ISS-186)", async () => {
  const pane = await paneOn(null, [BOX, `${BOX}-dev`]);
  mkdirSync(join(pane.home, "forge-runner"), { recursive: true });
  writeFileSync(join(pane.home, "forge-runner", "config.toml"), 'device_name = "sid-xeon-1-dev"\n');
  await pane.attach();
  assert.deepEqual(pane.holders(), [BOX]);
});

test("a 404 that names no absent route places no seat and keeps none, the runner's included (ISS-186)", async () => {
  const pane = await paneOn(null, [SESSION], { FORGE_RUNNER_CONFIG_DIR: runner });
  pane.state.seatRefused = { status: 404, body: { code: "NOT_FOUND", message: "No project is named forge-plugin" } };
  await pane.attach();
  assert.deepEqual(pane.holders(), [SESSION], "the session id stays the holder; the box's seat is no older core's answer here");
  assert.equal(existsSync(join(pane.home, "forge", "lease-seat.json")), false, "nothing kept");
  assert.equal(pane.state.seatAsked, 2, "so each process asks again");
});

test("a caller bound to no box writes its account's seat", async () => {
  const pane = await paneOn({ seat: ACCOUNT, box: false, seats: [ACCOUNT] }, [ACCOUNT]);
  await pane.attach();
  assert.deepEqual(pane.holders(), [ACCOUNT]);
});

test("against a core with no door and off a box, the session id stays the holder, which that core takes", async () => {
  const pane = await paneOn(null, [SESSION]);
  await pane.attach();
  assert.deepEqual(pane.holders(), [SESSION]);
  assert.equal(pane.state.seatAsked, 1, "a machine that is no runner box is asked about once, not by each process (ISS-187)");
});

test("a negative answer is kept for its window and asked again after it, so a core that gains the door is heard (ISS-187)", async () => {
  const pane = await paneOn(null, [SESSION]);
  await pane.attach();
  assert.equal(pane.state.seatAsked, 1);
  const file = join(pane.home, "forge", "lease-seat.json");
  const kept = JSON.parse(readFileSync(file, "utf8"));
  for (const entry of Object.values(kept)) entry.at -= NEGATIVE_MS + 1000;
  writeFileSync(file, JSON.stringify(kept));
  pane.state.seat = { seat: ACCOUNT, box: false, seats: [ACCOUNT] };
  const report = await pane.run("doctor");
  assert.equal(pane.state.seatAsked, 2, "the window passed, so the next process asked again");
  assert.match(report.stdout, new RegExp(`lease holder\\s+${ACCOUNT}`, "u"), report.stdout);
});

test("record landed --dry-run sends no seat request and writes no seat file (ISS-187)", async () => {
  const lease = { holder: SESSION, agent: "a-test-agent", pid: 1, renewedAt: new Date().toISOString(), minutes: 60 };
  const pane = await paneOn({ seat: null, box: true, seats: [BOX] }, [BOX], {}, {
    held: { lease },
    answers: { forge_config: () => ({ config: { baseBranch: "master" } }) },
    shown: { ...issue, status: "open" },
  });
  const dry = await pane.run("record", "landed", "ISS-698", "--sha", "a".repeat(40), "--dry-run");
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /renewed: this run holds it/u, "the plan read the lease under the holder it holds");
  assert.equal(pane.state.seatAsked ?? 0, 0);
  assert.equal(existsSync(join(pane.home, "forge", "lease-seat.json")), false);
});

test("the seat file is written through the shared private writer, which sweeps a stranded temp file (ISS-187)", async () => {
  const pane = await paneOn({ seat: ACCOUNT, box: false, seats: [ACCOUNT] }, [ACCOUNT]);
  const stranded = join(pane.home, "forge", "lease-seat.json.424242.tmp");
  writeFileSync(stranded, "{}");
  const old = new Date(Date.now() - 10 * 60_000);
  utimesSync(stranded, old, old);
  await pane.attach();
  assert.equal(existsSync(stranded), false, "the writer's sweep took the stranded temp file");
  assert.equal(statSync(join(pane.home, "forge", "lease-seat.json")).mode & 0o777, 0o600);
});

test("a process reads the seat file once, however many holder reads it makes (ISS-187)", () => {
  const dir = tempRoom("seat-read-once-");
  const config = { url: "https://forge.example.test/mcp", token: "t-read-once" };
  const key = seatKey(config);
  writeFileSync(join(dir, "lease-seat.json"), JSON.stringify({ [key]: { seat: BOX, from: DOOR, at: Date.now() } }));
  assert.equal(seatHeld(dir, config), BOX);
  writeFileSync(join(dir, "lease-seat.json"), JSON.stringify({ [key]: { seat: ACCOUNT, from: DOOR, at: Date.now() } }));
  assert.equal(seatHeld(dir, config), BOX, "the second read is this process's first, not the file again");
});

test("a run that named itself writes its own id and asks no seat", async () => {
  const pane = await paneOn({ seat: null, box: true, seats: [BOX] }, ["iss-698-run"], { FORGE_SESSION_ID: "iss-698-run" });
  await pane.attach();
  assert.deepEqual(pane.holders(), ["iss-698-run"]);
  assert.equal(pane.state.seatAsked ?? 0, 0, "no request for a seat where a run id was handed in");
});

test("a process that never asked reads the kept seat as the lease's holder, so the lease is its own", async () => {
  const pane = await paneOn({ seat: null, box: true, seats: [BOX] }, [BOX]);
  await pane.attach();
  /* The door gone, the seat kept on disk is what the next process holds. */
  pane.state.seat = { seat: null, box: true, seats: ["forge-master-elsewhere"] };
  const again = await pane.run("claim", "ISS-698");
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(pane.holders(), [BOX]);
  assert.equal(pane.state.seatAsked, 1, "the kept answer is read, not asked again");
});

const PASSWORD = "correct-horse-battery";

test("a verb whose first lease write is none of the four that asked before reads the lease under the seat (ISS-186)", async () => {
  const lease = { holder: BOX, agent: "a-test-agent", pid: 1, renewedAt: new Date().toISOString(), minutes: 60 };
  const pane = await paneOn({ seat: null, box: true, seats: [BOX] }, [BOX], {}, {
    held: { lease, reviewFeedback: [`signed in with ${PASSWORD}`] },
    answers: {
      forge_config: () => ({ config: { baseBranch: "master" } }),
      "forge_projects.get": () => ({ project: { environments: {
        testCredentials: [{ label: "Administrator", username: "qa-admin", password: PASSWORD }],
      } } }),
    },
  });
  const redacted = await pane.run("issue", "ISS-698", "--redact");
  assert.equal(redacted.status, 0, redacted.stderr);
  assert.equal(pane.state.seatAsked, 1, "the redact's own lease read asked for the seat");
  assert.deepEqual(pane.holders(), [BOX], "the box's live lease read as this pane's own, and kept");
  assert.doesNotMatch(JSON.stringify(pane.context()), new RegExp(PASSWORD, "u"));
});

test("the report names the seat a lease would be written under, and where it came from (ISS-186)", async () => {
  const tracker = await fakeTracker({
    seat: { seat: null, box: true, seats: [BOX] },
    answer: {
      "forge_projects.list": () => ({ projects: [{ slug: "seat-fixture", id: "1e1c1a1e-0000-4000-8000-00000000005e" }] }),
    },
  });
  const cwd = projectRoom(tempRoom("doctor-seat-"), tracker.env.XDG_CONFIG_HOME, { slug: "seat-fixture" });
  const run = await ranAsync(FORGE, ["doctor"], { ...tracker.env, CLAUDE_CODE_SESSION_ID: SESSION }, cwd);
  tracker.close();
  assert.match(run.stdout, /\[ {2}ok {2}\] lease holder\s+forge-master-sid-xeon-1\s+← \S+lease-seat\.json — the seat core knows this token by/u,
    run.stdout);
  assert.match(run.stdout, new RegExp(`\\[ note \\] session id\\s+${SESSION}`, "u"), "the session row still names the session");
});

/* A seat is every session's on its box or account, so a lease matching it is said to be shared, in
   the seat's own words and not an inherited session's. */
test("a lease under this call's seat is said to be shared, as the seat", () => {
  assert.equal(sharedHolder({ holder: BOX }, { id: BOX, source: "seat" }), true);
  assert.equal(sharedHolder({ holder: "another" }, { id: BOX, source: "seat" }), false);
  assert.match(sharedHolderSaid("seat"), /seat core knows this token by/u);
  assert.doesNotMatch(sharedHolderSaid("seat"), /Claude Code session/u);
});
