/* A reason over its route's cap went out and came back from core as a validation error naming no limit,
   the one cap declared being 10000 and read by no write (ISS-178, REQ-2 BC-5). Each route's cap is now
   core's own, counted as core counts it, and refused before the first write. */
import assert from "node:assert/strict";
import test from "node:test";

import { ranAsync, tempHome } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("reason-caps").path;
const { DECLARES, REASONS } = await import("../../../src/tracker/declared/declares.mjs");
const { ROUTES } = await import("../../../src/tracker/routes.mjs");
const { reasonRefusal, reasonsOver } = await import("../../../src/tracker/caps/reason-cap.mjs");

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;

/* The core constants, as forge-core origin/dev 3efc392097 holds them: the first two in
   `packages/contracts/src/reason-text.ts`, the review's in `packages/contracts/src/issue-review.ts`. */
const CORE = { REASON_PARAGRAPH_MAX: 2000, REASON_TEXT_MAX: 4000, "REVIEW_LIMITS.note": 400 };
const COPIES = {
  "forge_issues.transition": "REASON_PARAGRAPH_MAX",
  "forge_issues.unmark": "REASON_PARAGRAPH_MAX",
  "forge_issues.verdicts": "REASON_TEXT_MAX",
  "forge_issues.review": "REVIEW_LIMITS.note",
  "forge_release_batch.abort": "REASON_PARAGRAPH_MAX",
};
const MOVE = "forge_issues.transition";
const CAP = CORE.REASON_PARAGRAPH_MAX;
const SMILE = "\u{1F600}";

test("each route's reason cap is the core constant it copies, and no larger reason cap is declared", () => {
  const declared = Object.fromEntries(Object.entries(REASONS).map(([route, held]) => [route, [held.constant, held.cap]]));
  assert.deepEqual(declared, Object.fromEntries(Object.entries(COPIES).map(([route, name]) => [route, [name, CORE[name]]])));
  for (const route of Object.keys(REASONS)) assert.ok(ROUTES[route], `${route} is a route this CLI sends`);
  assert.equal(DECLARES.forge_issues.caps.reason, undefined, "the 10000 cap no write read is gone");
});

test("a reason is counted in UTF-16 units after trimming: the cap is sent, one unit over is refused with the cut", () => {
  assert.equal(reasonRefusal(MOVE, ` ${"a".repeat(CAP)}\n`), null, "exactly the cap, the trim not counted");
  assert.equal(reasonRefusal(MOVE, SMILE.repeat(CAP / 2)), null, "exactly the cap in emoji");
  const emoji = `${"a".repeat(CAP - 1)}${SMILE}`;
  assert.equal([...emoji].length, CAP, "at the cap in code points");
  const over = reasonRefusal(MOVE, emoji);
  assert.match(over, /--why is capped at 2000 characters/u, "the field and the limit");
  assert.match(over, /REASON_PARAGRAPH_MAX/u);
  assert.match(over, /this one is 2001: cut 1\. Nothing was sent\./u, "the length and how much to cut");
});

test("the transport measures every reason a payload carries, as the route counts it", () => {
  const review = reasonsOver("forge_issues.review", { criteria: [{ reason: "held" }, { reason: "x".repeat(401) }] });
  assert.match(review, /criteria\[1\]\.reason is capped at 400 characters .* this one is 401: cut 1\./u);
  const padded = ` ${"a".repeat(CAP)}`;
  assert.equal(reasonsOver(MOVE, { status: "on_hold", reason: padded }), null, "a move trims before it counts");
  assert.match(reasonsOver("forge_issues.unmark", { reason: padded }), /this one is 2001/u, "a merge removal does not");
});

const PARKING = {
  documentId: "parking-uuid",
  issueId: "ISS-97",
  status: "awaiting_release",
  title: "the change a person may have to look at",
  description: "no mark here",
  plan: "Screen change: no.\nSchema coupling: no.\nUser-facing outcome: no.",
  acceptanceCriteria: "1. The first outcome.",
};
const state = {
  calls: [],
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: false } },
  issues: [PARKING],
  comments: {},
  answer: {
    forge_config: () => ({ config: state.config }),
    forge_issues: (args) => {
      if (args.action === "list") return { issues: state.issues, returned: 1, hasMore: false };
      if (args.action === "get") return PARKING;
      if (args.action === "update") return Object.assign(PARKING, args.data);
      if (args.action === "transition") return Object.assign(PARKING, { status: args.data.status });
      return { documentId: args.documentId, ...(args.data ?? {}) };
    },
    forge_comments: (args) => {
      if (args.action === "list") return { comments: state.comments[args.filters?.issue] ?? [], returned: 0, hasMore: false };
      return { documentId: "comment-1" };
    },
  },
};

const writes = (from) => state.calls.slice(from).filter((one) => !["get", "list"].includes(one.args?.action));

test("a park whose --why is one unit over the move's cap sends nothing; one exactly at it is the move's reason", async () => {
  const { tracker, env } = await trackerFor(state);
  try {
    await ranAsync(FORGE, ["claim", "ISS-97", "--unheld"], env);
    const before = state.calls.length;
    const parked = (why) => ranAsync(FORGE, ["advance", "ISS-97", "--park", "screen-review", "--why", why,
      "--evidence", "c8c3550"], env);
    const over = await parked(`${"a".repeat(CAP - 1)}${SMILE}`);
    assert.equal(over.status, 1, over.stdout);
    assert.match(over.stderr, /--why is capped at 2000 characters .* this one is 2001: cut 1\./u, over.stderr);
    assert.deepEqual(writes(before), [], "no lease, record or move went out");
    const exact = `${"a".repeat(CAP - 2)}${SMILE}`;
    const run = await parked(exact);
    assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
    const moved = state.calls.filter((one) => one.args?.action === "transition").at(-1)?.args.data;
    assert.equal(moved?.reason, exact, "the reason at the cap is sent whole");
  } finally {
    tracker.close();
  }
});
