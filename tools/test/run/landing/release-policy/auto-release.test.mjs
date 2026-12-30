/* The landing under a project whose release owes a person nothing: it walks to the judging rung and
   rests there, the move to `awaiting_release` being a release's (REQ-137 BC-2). Its own file because the policy is read once per process
   and every other case here runs a branch deploying nothing, so they prove the other ceiling. */
import assert from "node:assert/strict";
import test from "node:test";

import {
  BASE, KEY,
  context, ctx, earning, issue, ready, rungsMoved, seeded, state, tracker, world,
} from "../fixture.mjs";

/* Before the first landing, the policy being memoised: the publication is the project's own. Not a
   promotion, whose automatic deploy still leaves the move onto the live branch to the release batch:
   that landing rests at the rung, `promote-release.test.mjs` (ISS-2409). */
state.config = {
  baseBranch: BASE,
  releaseModel: "publish",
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

test("a release the project makes without a person rests at the judging rung, and names the release's move", async () => {
  const { work, head, base } = world({ base: "other" });
  seeded({ landing: ready(head, base), earned: earning(head) });
  const said = await ran([KEY], work);
  /* The verification the fixture carries cites the head, not what shipped: the close reads that, and
     no landing walk does, the release's rung being a release's (REQ-137 BC-2). */
  assert.equal(issue().status, "in_progress", `the walk goes to the judging rung and no further:\n${said}`);
  assert.equal(landing().state, "done", `and nothing of the landing is left:\n${said}`);
  assert.deepEqual(moves(), ["in_progress:test", "in_progress:release"],
    `one move per rung of the tail, in the table's order, and no jump:\n${said}`);
  assert.match(said, /the checkpoint reads `done`/u, `so the landing says it is over:\n${said}`);
  assert.doesNotMatch(said, new RegExp(`forge claim ${KEY} --take`, "u"), `and names no take of a landing that is over:\n${said}`);
  assert.match(said, new RegExp(`${KEY} rests at \`in_progress:release\`, landed: the release that carries it moves it to \`awaiting_release\` and closes it`, "u"), said);
  assert.match(said, new RegExp(`forge advance ${KEY} --owed`, "u"), `naming what that release will read:\n${said}`);
  assert.doesNotMatch(said, /The release is/u, `a release made without a person owes nobody the act:\n${said}`);
});
