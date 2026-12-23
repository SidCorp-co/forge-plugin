import assert from "node:assert/strict";
import test from "node:test";

import { ranAsync, tempRoom } from "../../../fixtures.mjs";
import { trackerFor } from "../../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempRoom("report-core-");

const FORGE = new URL("../../../../bin/forge", import.meta.url).pathname;

const probed = {
  documentId: "probed-uuid",
  issueId: "ISS-6",
  status: "in_progress",
  workState: { step: "release" },
  title: "the change judged through the verdict door",
  description: "no mark here",
  acceptanceCriteria: "1. The first outcome.\n2. The second outcome.",
};
const project = {
  calls: [],
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: false } },
  issues: [probed],
  comments: { "probed-uuid": [] },
  answer: {
    "forge_issues.criteria": () => ({ criteria: [{ n: 1, latest: { verdict: "pass" } }, { n: 2, latest: null }], retired: [] }),
    forge_config: () => ({ config: project.config }),
    forge_issues: (args) => (args.action === "list"
      ? { issues: project.issues, returned: 1, hasMore: false }
      : probed),
  },
};
const { tracker, env: ENV } = await trackerFor(project);
test.after(() => tracker.close());

test("the report counts a verdict core holds that no comment carries, as advance --owed does (ISS-171)", async () => {
  const run = await ranAsync(FORGE, ["resume", "ISS-6", "--report"], ENV);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^Owed: a verdict on criterion 2\.$/mu, run.stdout);
});
