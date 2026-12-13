/* ISS-150: a tracker that takes no intent field refuses a top-level comment naming it, in whichever
   shape its refusal comes (a code other than BAD_REQUEST, or the field-set wording), and the comment
   must still land without the field. Its own file, because the refusal is kept per tracker for the
   life of the configuration home, and comment.test.mjs needs that home to start without one. */
import assert from "node:assert/strict";
import test from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { ranAsync, tempHome, tempRoom } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("comment-intent").path;
const room = tempRoom("comment-intent-");
const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const MINE = "this-run";
const BODY = "The record names the field and not the file.";

const state = {
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: false } },
  issues: [{ documentId: "uuid-150", issueId: "ISS-150", status: "in_progress", title: "record question", description: "x" }],
  comments: { "uuid-150": [] },
  intentSent: [],
  asked: [],
  intentValue: false,
  refuseIntent: false,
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
      if (state.intentValue && args.data?.intent) {
        return { refused: "Invalid input", code: "VALIDATION_ERROR", status: 422,
          details: { formErrors: [], fieldErrors: { intent: ["invalid value"] } } };
      }
      if (state.refuseIntent && args.data?.intent) {
        return { refused: "The field intent is not one this call takes.", code: "VALIDATION_ERROR" };
      }
      const row = { documentId: `c-${state.comments["uuid-150"].length + 1}`, ...args.data };
      state.comments["uuid-150"] = [...state.comments["uuid-150"], row];
      return row;
    },
    forge_questions: (args) => {
      if (args.action === "ask") state.asked.push(args.data);
      return args.action === "ask" ? { id: `q-${state.asked.length}` } : { questions: [] };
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

/* ISS-150: a 422 that rejects the field's value does not say the field is unsupported, so it is neither
   retried without the field nor taught to the endpoint; the next process still sends the field. This
   runs first in the file, before any unknown-field refusal has taught the endpoint anything. */
test("a value the tracker rejects for intent is not retried without it, and is not taught", async () => {
  state.intentValue = true;
  state.intentSent = [];
  try {
    const run = await posted();
    assert.equal(run.status, 1, run.stdout);
    assert.deepEqual(state.intentSent, ["note"], "one create, with the field, and no retry without it");
    assert.equal(state.comments["uuid-150"].length, 0, "nothing was written");
    assert.match(run.stderr, /intent: invalid value/u, "the tracker's own words");
    state.intentSent = [];
    const fresh = await posted();
    assert.equal(fresh.status, 1, fresh.stdout);
    assert.deepEqual(state.intentSent, ["note"], "a fresh process still sends the field");
  } finally {
    state.intentValue = false;
  }
});

test("a refusal naming intent in another shape than BAD_REQUEST is read as the refusal of intent", async () => {
  state.refuseIntent = true;
  state.intentSent = [];
  try {
    const run = await posted();
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(state.intentSent, ["note", null], "refused once with the field, then sent without it");
    assert.equal(state.comments["uuid-150"].length, 1, "the comment is written once, on the second send");
    assert.equal(state.comments["uuid-150"][0].intent, undefined, "without the field the tracker refused");
    assert.match(run.stderr, /refused the intent field on this comment, so it was posted without one/u);
  } finally {
    state.refuseIntent = false;
  }
});

test("a later process sends no intent to that tracker, and is not refused it first", async () => {
  state.refuseIntent = true;
  state.intentSent = [];
  try {
    const run = await posted();
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(state.intentSent, [null], "one create, with no field, and no refused send first");
    assert.equal(state.comments["uuid-150"].length, 2, "and the second comment lands");
  } finally {
    state.refuseIntent = false;
  }
});

test("a question record on that tracker lands its comment without the field and then asks", async () => {
  state.refuseIntent = true;
  state.intentSent = [];
  state.asked = [];
  try {
    const before = state.comments["uuid-150"].length;
    const run = await ranAsync(FORGE, ["record", "question", "ISS-150", "--reading", "keep it -> nothing moves",
      "--reading", "rename it -> callers change", "--to", "master", "--recommend", "1"], env());
    assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
    assert.equal(state.comments["uuid-150"].length, before + 1, "the record is up");
    assert.deepEqual(state.intentSent, [null], "sent without the field");
    assert.equal(state.asked.length, 1, "and the question is asked once the record stands");
  } finally {
    state.refuseIntent = false;
  }
});
