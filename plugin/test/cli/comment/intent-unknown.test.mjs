/* ISS-150: a tracker may name the intent field as an unknown field rather than an unrecognised key.
   The comment must still land without the field, and a later process must send no field. Its own file,
   because the refusal is kept per tracker for the life of the configuration home, and
   intent.test.mjs needs that home to start without one. */
import assert from "node:assert/strict";
import test from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { ranAsync, tempHome, tempRoom } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("comment-intent-unknown").path;
const room = tempRoom("comment-intent-unknown-");
const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const MINE = "this-run";
const BODY = "The record names the field and not the file.";

const state = {
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: false } },
  issues: [{ documentId: "uuid-150", issueId: "ISS-150", status: "in_progress", title: "record question", description: "x" }],
  comments: { "uuid-150": [] },
  intentSent: [],
  answer: {
    forge_config: () => ({ config: state.config }),
    forge_issues: (args) => {
      if (args.action === "list") return { issues: state.issues, returned: state.issues.length, hasMore: false };
      if (args.action === "update") state.issues[0] = { ...state.issues[0], ...args.data };
      return state.issues[0];
    },
    forge_comments: (args) => {
      if (args.action === "list") {
        const rows = state.comments["uuid-150"];
        return { comments: rows, returned: rows.length, limit: rows.length, hasMore: false };
      }
      state.intentSent.push(args.data?.intent ?? null);
      if (args.data?.intent) {
        return { refused: 'Unknown field "intent"', code: "BAD_REQUEST", status: 400 };
      }
      const row = { documentId: `c-${state.comments["uuid-150"].length + 1}`, ...args.data };
      state.comments["uuid-150"] = [...state.comments["uuid-150"], row];
      return row;
    },
  },
};

const { tracker, env: base } = await trackerFor(state);
test.after(() => tracker.close());

const env = () => ({ ...base, AI_AGENT: "a-test-agent", CLAUDE_PID: "4242", FORGE_SESSION_ID: MINE });

const bodyAt = () => {
  const path = join(room, "body.md");
  writeFileSync(path, `${BODY}\n`);
  return path;
};

const posted = () => ranAsync(FORGE, ["comment", "ISS-150", bodyAt()], env());

test('a refusal saying Unknown field "intent" is read as the refusal of intent, and taught', async () => {
  state.intentSent = [];
  const run = await posted();
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(state.intentSent, ["note", null], "refused once with the field, then sent without it");
  assert.equal(state.comments["uuid-150"].length, 1, "the comment is written once, on the second send");
  state.intentSent = [];
  const fresh = await posted();
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.deepEqual(state.intentSent, [null], "a later process sends no field to that tracker");
});
