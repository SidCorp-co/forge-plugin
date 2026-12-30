/* A release closes an issue only over the criteria some mark names (forge ISS-2383), so the verb sends
   the ones `--criteria` names and says, where it names none, that the release will hold the issue. */
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { git, ranAsync, tempHome, tempRoom } from "../../../fixtures.mjs";
import { trackerFor } from "../../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("record-merged-criteria").path;

const FORGE = new URL("../../../../bin/forge", import.meta.url).pathname;

const ROOM = tempRoom("record-merged-criteria-repo-");
spawnSync("git", ["init", "-q", "-b", "master", ROOM], { cwd: ROOM, encoding: "utf8" });
const committed = (text, message) => {
  writeFileSync(join(ROOM, "a.md"), text);
  git(ROOM, "add", "-A");
  git(ROOM, "commit", "-qm", message);
  return git(ROOM, "rev-parse", "HEAD").stdout.trim();
};
committed("zero\n", "base");
git(ROOM, "checkout", "-qb", "change");
const JUDGED = committed("one\n", "the change");
git(ROOM, "checkout", "-q", "master");
git(ROOM, "merge", "-q", "--no-ff", "-m", "merge the change", "change");
const AT = git(ROOM, "rev-parse", "HEAD").stdout.trim();

const ISSUE = { documentId: "criteria-uuid", issueId: "ISS-98", status: "in_progress", title: "a landing that built two criteria", complexity: "s" };

const state = {
  calls: [],
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: false } },
  comments: {},
  answer: {
    forge_config: () => ({ config: state.config }),
    forge_issues: (args) => {
      if (args.action === "list") return { issues: [ISSUE], returned: 1, hasMore: false };
      if (args.action === "get") return ISSUE;
      if (args.action === "update") return Object.assign(ISSUE, args.data);
      if (args.action === "mark_merged") return { ...ISSUE, action: "merged", claims: state.claims };
      if (args.action === "unmark") return { ...ISSUE, mergedAt: null };
      return { documentId: args.documentId, ...(args.data ?? {}) };
    },
    forge_comments: (args) => (args.action === "list"
      ? { comments: [], returned: 0, hasMore: false }
      : { documentId: "c-1" }),
  },
};
const { tracker, env: ENV } = await trackerFor(state, [ROOM]);
test.after(() => tracker.close());
await ranAsync(FORGE, ["claim", "ISS-98", "--unheld"], ENV, ROOM);

const marked = (...over) => {
  state.calls = [];
  return ranAsync(FORGE, ["record", "merged", "ISS-98", "--at", AT, "--reviewed", JUDGED,
    "--judged", JUDGED, "--wrote", "a.md", ...over], ENV, ROOM);
};
const sent = () => state.calls.find((one) => one.args.action === "mark_merged")?.args.data;

test("a mark naming criteria 1 and 2 sends them as `criteria`, and says what it claims", async () => {
  state.claims = { named: [1, 2], unclaimed: [], say: null };
  const run = await marked("--criteria", "1,2");
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.deepEqual(sent().criteria, [1, 2], "the criteria the landing built travel on the mark");
  assert.match(run.stdout, /ISS-98 {2}this landing claims c1, c2\./u);
  assert.doesNotMatch(run.stdout, /claims none/u);
});

test("a mark naming none sends no `criteria`, and says the release will hold the issue and which flag names them", async () => {
  state.claims = { named: [], unclaimed: [1, 2], say: "c1, c2 unjudged and claimed by no mark" };
  const run = await marked();
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
  assert.equal("criteria" in sent(), false, "nothing is claimed for the run");
  assert.match(run.stdout, /names no criterion it built, so it claims none/u);
  assert.match(run.stdout, /a release holds ISS-98 at `awaiting_release`/u, "the hold that follows");
  assert.match(run.stdout, /CLOSE_CRITERION_UNBUILT/u);
  assert.match(run.stdout, /--criteria/u, "and the flag to pass");
  assert.match(run.stdout, /c1, c2 unjudged and claimed by no mark/u, "core's own word beside it");
});

test("`--criteria` that is not criteria numbers is refused, and no mark is sent", async () => {
  for (const wrong of ["c1", "0", "1,1", ","]) {
    const run = await marked("--criteria", wrong);
    assert.equal(run.status, 1, `${wrong}: ${run.stdout}`);
    assert.match(run.stderr, /--criteria /u);
    assert.equal(sent(), undefined, `${wrong}: no mark went up`);
  }
});
