/* Whom a park waits on rides the transition exactly as core names it, and the plugin refuses a value core would, before a credential is spent (ISS-1865). */
import assert from "node:assert/strict";
import test from "node:test";

import { ranAsync, tempHome } from "../../../fixtures.mjs";
import { trackerFor } from "../../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("waits-on").path;

const FORGE = new URL("../../../../bin/forge", import.meta.url).pathname;

const PARKING = {
  documentId: "waiting-uuid",
  issueId: "ISS-96",
  status: "awaiting_release",
  title: "the change a person may have to look at",
  description: "no mark here",
  plan: "Screen change: no.\nSchema coupling: no.\nUser-facing outcome: no.",
  acceptanceCriteria: "1. The first outcome.",
  releaseNotes: { section: "Fixed", userFacing: "it works" },
};
const state = {
  calls: [],
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: false } },
  answer: {
    forge_config: () => ({ config: state.config }),
    forge_issues: (args) => {
      if (args.action === "list") return { issues: [PARKING], returned: 1, hasMore: false };
      if (args.action === "get") return PARKING;
      if (args.action === "transition") {
        PARKING.status = args.data.status;
        return { ...PARKING };
      }
      return args.action === "update" ? Object.assign(PARKING, args.data) : { documentId: args.documentId, ...(args.data ?? {}) };
    },
    forge_comments: (args) => (args.action === "list"
      ? { comments: [], returned: 0, hasMore: false }
      : { documentId: "comment-1", authorDeviceId: "a-fake-device" }),
  },
};
const { tracker, env: ENV } = await trackerFor(state);
test.after(() => tracker.close());
await ranAsync(FORGE, ["claim", "ISS-96", "--unheld"], ENV);

const transitions = () => state.calls.filter((one) => one.args.action === "transition");
const parkedOn = (kind, ...extra) => {
  Object.assign(PARKING, { status: "awaiting_release" });
  state.calls.length = 0;
  return ranAsync(FORGE, ["advance", "ISS-96", "--park", kind, "--why", "the new column has to be looked at",
    "--evidence", "c8c3550", ...extra], ENV);
};

test("--waits-on and --who reach the transition body as core names them", async () => {
  const run = await parkedOn("screen-review", "--waits-on", "owner", "--who", "the product owner");
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.deepEqual(transitions().at(-1).args.data, {
    status: "needs_info", reason: "the new column has to be looked at", waitingKind: "needs_decision",
    waitsOn: "owner", who: "the product owner",
  });
});

test("a park with neither flag sends the body it always did", async () => {
  const run = await parkedOn("screen-review");
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.deepEqual(transitions().at(-1).args.data,
    { status: "needs_info", reason: "the new column has to be looked at", waitingKind: "needs_decision" });
});

test("an unknown --waits-on is refused by name with the five valid values, before anything is sent", async () => {
  const run = await parkedOn("screen-review", "--waits-on", "boss");
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /--waits-on is one of owner, ba, master, peer, person, not `boss`/u, run.stderr);
  assert.equal(transitions().length, 0, "nothing was sent");
});

test("--who without --waits-on is refused by name", async () => {
  const run = await parkedOn("screen-review", "--who", "someone");
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /--who .* rides --waits-on, which this call did not give/u, run.stderr);
  assert.equal(transitions().length, 0, "nothing was sent");
});

test("--waits-on on a park that lands in on_hold is refused rather than dropped", async () => {
  const run = await parkedOn("blocked", "--waits-on", "owner");
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /does not land there/u, run.stderr);
  assert.equal(transitions().length, 0, "nothing was sent");
});
