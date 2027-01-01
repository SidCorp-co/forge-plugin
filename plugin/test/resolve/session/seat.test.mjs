/* A lease is written under a holder core places (forge ISS-2410, FB-1911): a box master's pane naming
   no run had every lease write refused LEASE_HOLDER_UNKNOWN, because the holder was its Claude Code
   session id. The tracker here refuses an unplaced holder as core does, so each case is red on a
   writer that sends the session id. */
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { ranAsync, tempHome } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";
import { sharedHolder, sharedHolderSaid } from "../../../src/flow/lease/dispatched.mjs";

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
const paneOn = async (seat, accepts, extra = {}) => {
  let context = null;
  const written = [];
  const state = { issues: [issue], comments: {}, answer: {}, seat };
  state.answer.forge_issues = (args) => {
    if (args.action === "list") return { issues: [issue], returned: 1, hasMore: false };
    if (args.action !== "update") return { ...issue, sessionContext: context };
    const holder = args.data?.sessionContext?.lease?.holder;
    if (holder && !accepts.includes(holder)) {
      return { refused: `the lease's holder \`${holder}\` names no declared open run, no open session and no `
        + "seat of the writer", status: 400, code: "LEASE_HOLDER_UNKNOWN" };
    }
    if (holder) written.push(holder);
    if (args.data && "sessionContext" in args.data) context = args.data.sessionContext;
    return { documentId: ISSUE, ...(args.data ?? {}) };
  };
  state.answer.forge_uploads = () => ({ id: "up-1", url: "/api/attachments/up/download" });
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
  return { state, run, attach, holders: () => [...new Set(written)] };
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

/* A seat is every session's on its box or account, so a lease matching it is said to be shared, in
   the seat's own words and not an inherited session's. */
test("a lease under this call's seat is said to be shared, as the seat", () => {
  assert.equal(sharedHolder({ holder: BOX }, { id: BOX, source: "seat" }), true);
  assert.equal(sharedHolder({ holder: "another" }, { id: BOX, source: "seat" }), false);
  assert.match(sharedHolderSaid("seat"), /seat core knows this token by/u);
  assert.doesNotMatch(sharedHolderSaid("seat"), /Claude Code session/u);
});
