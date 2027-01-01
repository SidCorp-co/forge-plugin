/* An issue whose stored record once took a test credential: every write re-sends that record. The
   lease write that re-sends it carries no deploy credential to guard and is not read against the
   bindings (FB-36), so the copy goes unflagged, and the route that takes it off is `forge issue
   --redact`. A credential a caller freshly supplies anywhere else is still refused. Spawned, because
   the refusal and the lines are what a developer reads (ISS-1380, FB-36). */
import assert from "node:assert/strict";
import test from "node:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { fakeTracker, neutralRoom, projectRecord, ranAsync, tempHome } from "../../fixtures.mjs";

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const ROOT = neutralRoom();
const ISSUE = "33333333-3333-4333-8333-333333333333";
const PASSWORD = "correct-horse-battery";
const USERNAME = "qa-admin";
const SESSION = "redact-run";

/* The shape sid-desk ISS-64 was met in: review feedback a run wrote in August, quoting the login. */
const sealed = () => ({
  reviewFeedback: ["the list renders", `signed in as ${USERNAME} with ${PASSWORD}, the form saved`, USERNAME],
  worklog: { branch: "iss-1" },
});

const held = { documentId: ISSUE, issueId: "ISS-1", status: "open", title: "one", sessionContext: sealed() };

/* Key-order-blind, as the tracker's jsonb comparison is. */
const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
};

/* The tracker's own compare-and-set: a write conditional on a field that has moved is refused. `race`
   is another run's write landing just before this one, which only the precondition can catch. */
const updated = (args) => {
  if (state.race) {
    held.sessionContext = { ...held.sessionContext, raced: state.race };
    state.race = null;
  }
  const expected = args.expect?.sessionContext;
  if (args.expect && canonical(expected ?? null) !== canonical(held.sessionContext ?? null)) {
    return { refused: "the stored sessionContext no longer matches expect", code: "SESSION_CONTEXT_MISMATCH" };
  }
  return Object.assign(held, structuredClone(args.data));
};

const state = {
  issues: [held],
  comments: { [ISSUE]: [] },
  answer: {
    forge_issues: (args) => {
      if (args.action === "list") return { issues: [held], returned: 1, hasMore: false };
      if (args.action === "get") return structuredClone(held);
      if (args.action === "update") return updated(args);
      if (args.action === "transition") return Object.assign(held, args.data);
      return { documentId: args.documentId, ...(args.data ?? {}) };
    },
    forge_config: () => ({ config: { baseBranch: "master", pipelineConfig: { autoProdDeploy: true } } }),
    "forge_projects.get": () => ({ project: { environments: {
      preview: { url: "https://beta.example.test" },
      testCredentials: [{ label: "Administrator", username: USERNAME, password: PASSWORD }],
    } } }),
  },
};

const tracker = await fakeTracker(state);
test.after(() => tracker.close());
projectRecord(ROOT, tracker.env.XDG_CONFIG_HOME, { slug: "forge-plugin" });
const env = { ...tracker.env, FORGE_SESSION_ID: SESSION };
const ask = (...argv) => ranAsync(FORGE, argv, env, ROOT);

const updates = () => (state.calls ?? []).filter((one) => one.name === "forge_issues" && one.args?.action === "update");
const created = () => (state.calls ?? []).filter((one) => one.name === "forge_comments" && one.args?.action === "create");
const fresh = (context = sealed()) => {
  held.sessionContext = context;
  held.status = "open";
  state.calls = [];
};
const note = (text) => {
  const path = join(tempHome("redact-note").path, "note.md");
  writeFileSync(path, text);
  return path;
};
const STORED_LINE = /^ISS-1: sessionContext\.reviewFeedback\.1 carries this project's test credentials · password as the tracker already stores it\. This write re-sent the stored copy unchanged and added nothing to it, so it went\./mu;

/* A comment is a finder's write and takes no lease, so it never re-sent the record: a record is the
   write whose renewal does, and the one sid-desk ISS-64 was refused on. The lease write re-sends the
   stored copy and is not guarded, so it goes and nothing is said of the copy (FB-36). */
test("a record on an issue whose stored record holds a credential is sent, the lease write unguarded", async () => {
  fresh();
  const run = await ask("record", "decision", "ISS-1", "--none", "nothing ambiguous here");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(created().length, 1, "the record went up");
  assert.ok(updates().some((one) => JSON.stringify(one.args.data.sessionContext ?? {}).includes(PASSWORD)),
    "and the lease write that re-sent the stored copy went too");
  assert.doesNotMatch(run.stderr, STORED_LINE, "the lease write does not pass the guard, so no copy is named");
  assert.doesNotMatch(run.stderr, /The stored copy is taken off with/u, "nor the route to take it off on every write");
  assert.doesNotMatch(run.stderr, /Take the value out/u, "no caller is told to remove what is not in their input");
});

test("a status move on such an issue is sent as well", async () => {
  fresh();
  const moved = await ask("advance", "ISS-1", "--set", "approved", "--why", "the plan was agreed outside the tracker");
  assert.equal(moved.status, 0, moved.stderr);
  assert.equal(held.status, "approved", "the status moved");
  assert.ok(updates().some((one) => JSON.stringify(one.args.data.sessionContext ?? {}).includes(PASSWORD)),
    "through a renewal that re-sent the stored copy");
});

test("a credential the caller supplied on such an issue is refused, as it is anywhere", async () => {
  fresh();
  const run = await ask("comment", "ISS-1", note(`Signed in with ${PASSWORD} again.\n`));
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /carries this project's test credentials · password, at body/u);
  assert.match(run.stderr, /Take the value out and say where it is read instead:\n {2}forge doctor --credentials/u);
  assert.equal(created().length, 0, "nothing was posted");
});

test("--redact masks every credential in the stored sessionContext and leaves the rest as it was", async () => {
  fresh();
  const run = await ask("issue", "ISS-1", "--redact");
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(held.sessionContext.reviewFeedback,
    ["the list renders", "signed in as qa-admin with [withheld], the form saved", "[withheld]"],
    "a short value is masked where the string is it and a long one wherever it sits: the guard's own edge");
  assert.deepEqual(held.sessionContext.worklog, { branch: "iss-1" }, "every other value stays");
  const stored = JSON.stringify(held.sessionContext);
  assert.ok(!stored.includes(PASSWORD) && !stored.includes(`"${USERNAME}"`), "a read back finds no credential the guard refuses");
  assert.match(run.stdout, /^ISS-1 {2}sessionContext\.reviewFeedback\.1 redacted: it carried this project's test credentials · password$/mu);
  assert.match(run.stdout, /^ISS-1 {2}sessionContext\.reviewFeedback\.2 redacted: it carried this project's test credentials · username$/mu);
  assert.match(run.stdout, /An earlier copy the tracker may keep is out of this CLI's reach, and a copy in a comment or in the description is not rewritten by this flag\./u);
  const [correction] = created();
  assert.ok(correction, "a correction went up");
  assert.match(correction.args.data.body,
    /moved: sessionContext\.reviewFeedback\.1, sessionContext\.reviewFeedback\.2 redacted to `\[withheld\]` by `forge issue --redact`/u);
  assert.doesNotMatch(correction.args.data.body, new RegExp(PASSWORD, "u"));
  assert.match(correction.args.data.body, /why: it carried this project's test credentials · password, test credentials · username, a copy an earlier write put into the stored field/u);
  assert.doesNotMatch(correction.args.data.body, /echoed nowhere/u, "the record says the copy was taken in, which is why it is being taken off");
});

test("--redact on a stored record carrying no credential writes nothing and says so", async () => {
  fresh({ reviewFeedback: ["the list renders"] });
  const run = await ask("issue", "ISS-1", "--redact");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^ISS-1's sessionContext carries none of this project's test credentials, so nothing was written\.$/mu);
  assert.equal(updates().length, 0);
  assert.equal(created().length, 0);
});

test("--redact is refused while another run's live lease holds the issue, and writes nothing", async () => {
  fresh({ ...sealed(), lease: { holder: "another-run", agent: "claude", renewedAt: new Date().toISOString(), minutes: 60 } });
  const run = await ask("issue", "ISS-1", "--redact");
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /another-run/u, "the refusal names the lease");
  assert.equal(updates().length, 0);
  assert.ok(JSON.stringify(held.sessionContext).includes(PASSWORD), "the field is as it was");
});

test("doctor --credentials names where the credentials are stored and the route off an issue", async () => {
  const run = await ask("doctor", "project", "--credentials");
  assert.match(run.stdout, /test credentials\s+below, printed once {2}← the tracker's project detail/u, run.stdout);
  assert.match(run.stdout, /copied onto an issue\s+a copy an issue's stored sessionContext carries is taken off with forge issue <ref> --redact/u);
});

/* The lease read before the write cannot see a write that lands between the two; the precondition the
   redaction's write carries is what refuses to write over it. */
test("--redact writes over nothing another write landed first: the precondition refuses it", async () => {
  fresh();
  const run = await ask("issue", "ISS-1", "--redact");
  assert.equal(run.status, 0, run.stderr);
  fresh();
  state.race = "another run";
  const raced = await ask("issue", "ISS-1", "--redact");
  assert.equal(raced.status, 1, raced.stdout);
  assert.match(raced.stderr, /SESSION_CONTEXT_MISMATCH|did not read back as written/u, raced.stderr);
  assert.equal(held.sessionContext.raced, "another run", "the write that landed first stands");
  assert.ok(JSON.stringify(held.sessionContext).includes(PASSWORD), "and nothing of the redaction went over it");
  assert.equal(created().length, 0, "nor a correction claiming it did");
});

test("--redact beside --set, an edge flag or --why is refused, and nothing is sent", async () => {
  for (const beside of [["--set", "title=x"], ["--blocks", "ISS-2"], ["--unlink", "ISS-2"], ["--why", "because"]]) {
    fresh();
    const run = await ask("issue", "ISS-1", "--redact", ...beside);
    assert.equal(run.status, 1, `${beside[0]}: ${run.stdout}`);
    assert.match(run.stderr, /Nothing was sent\./u, beside[0]);
    assert.equal((state.calls ?? []).length, 0, `${beside[0]} reached the tracker`);
  }
});
