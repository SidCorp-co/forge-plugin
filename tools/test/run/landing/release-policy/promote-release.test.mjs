/* The landing under a project that promotes to its live branch and deploys production on its own:
   nobody owes the release an act, and the release is still owed, by the batch the tracker cuts over
   landed work (ISS-2409), which is what moves it to `awaiting_release` (REQ-137 BC-2). So the walk
   stops at the judging rung and names the batch as what makes it live. Its own file because the policy is read once per process. */
import assert from "node:assert/strict";
import test from "node:test";

import {
  BASE, KEY,
  context, ctx, earning, issue, ready, rungsMoved, seeded, state, tracker, world,
} from "../fixture.mjs";

/* Before the first landing, the policy being memoised: production deploys on its own, and the move
   onto it is the release batch's. */
state.config = {
  baseBranch: BASE,
  releaseModel: "promote",
  liveBranch: "production",
  pipelineConfig: { autoProdDeploy: true },
};

const { landReady } = await import("../../../../run/land-ready.mjs");
const { Stop } = await import("../../../../checkout.mjs");
const { landingOf } = await import("../../../../../plugin/src/flow/landing/checkpoint.mjs");

test.after(() => tracker.close());


const ran = async (keys, work) => {
  const out = [];
  const kept = [console.log, console.error];
  console.log = (...said) => out.push(said.join(" "));
  console.error = (...said) => out.push(said.join(" "));
  try {
    await landReady({ flags: new Map(), words: keys }, ctx(work));
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    out.push(error.message);
  } finally {
    [console.log, console.error] = kept;
    process.exitCode = 0;
  }
  return out.join("\n");
};

const landing = () => landingOf(context());
const moves = rungsMoved;

test("a promotion the project deploys on its own rests at the judging rung for the release batch", async () => {
  const { work, head, base } = world({ base: "other" });
  seeded({ landing: ready(head, base), earned: earning(head) });
  const said = await ran([KEY], work);
  assert.equal(issue().status, "in_progress", `the walk stops below the release's rung (REQ-137 BC-2):\n${said}`);
  assert.deepEqual(moves(), ["in_progress:test", "in_progress:release"], `the walk stops at the judging rung:\n${said}`);
  assert.equal(landing().state, "done", `and nothing of the landing is left:\n${said}`);
  assert.match(said, new RegExp(`${KEY} rests at \`in_progress:release\`, landed`, "u"), said);
  assert.match(said, new RegExp(`The release is the release batch's: the promotion from ${BASE} to production is the release batch's`, "u"),
    `the rest names the batch the change waits for to go live:\n${said}`);
  assert.match(said, new RegExp(`forge advance ${KEY} --owed`, "u"), `and what that release will read:\n${said}`);
  assert.doesNotMatch(said, /--set closed/u, `a person's set is offered where nobody owes one:\n${said}`);
});
