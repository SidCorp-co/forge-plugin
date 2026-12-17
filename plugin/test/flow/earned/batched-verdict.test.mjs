/* Judging is the call-heavy phase: 4.3 verdict writes a run here and one per criterion on sid-erp,
   each carrying the same commit and the same evidence name (ISS-289). One write carries a block per
   criterion, and every rule below is a way that could stop reading back as the writes it replaces. */
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { ranAsync, tempHome, tempRoom } from "../../fixtures.mjs";
import { trackerFor } from "../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("batched-verdict").path;
const { blocksIn } = await import("../../../src/flow/record/record.mjs");
const { parse, parseAll, render } = await import("../../../src/flow/record/page.mjs");
const { SHAPES } = await import("../../../src/flow/machine.mjs");
/* Every case here asks the judging half of the one place after `in_progress:test`, which is the half a verdict earns: its deploying half asks for a verification and a note, and no case here is about either (ISS-1022). */
const { judgedOwed, viewFrom } = await import("../../../src/flow/earned.mjs");
const { CONTRACT } = await import("../../../src/guides/contract.mjs");

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const CRITERIA = "1. The first outcome.\n2. The second outcome.\n3. The third outcome.";

let clock = 0;
const at = () => `2026-09-05T10:${String((clock += 1)).padStart(2, "0")}:00.000Z`;
const comment = (body) => ({ createdAt: at(), authorId: "agent", body });
const verdictOf = (number, verdict = "pass", extra = {}) =>
  ({ criterion: `${number} — text`, verdict, commit: COMMIT, evidence: [COMMIT], ...extra });

test("one write carries a block per criterion, and each block reads back as its own record", () => {
  const body = render("verdict", [
    verdictOf(1), verdictOf(2, "fail", { why: "it sorted by id" }), verdictOf(3, "skipped", { why: "no screen here" }),
  ]);
  assert.equal(body.match(/^criterion: /gmu).length, 3, "one keyed line opens each block");
  assert.equal(body.match(/^```forge-record$/gmu).length, 1, "and the blocks travel in one payload");
  const read = parseAll(body);
  assert.deepEqual(read.map((one) => one.fields.verdict), ["pass", "fail", "skipped"]);
  assert.deepEqual(read.map((one) => one.fields.criterion), ["1 — text", "2 — text", "3 — text"]);
  assert.deepEqual(read.map((one) => one.fields.evidence), [[COMMIT], [COMMIT], [COMMIT]],
    "each block carries the citation, so none of them reads as a record with no evidence");
  assert.equal(read[0].fields.why, undefined, "and a value one block carries is not the next block's");
  assert.equal(read[1].fields.why, "it sorted by id");
});

/* The claim every other rule here rests on: a block is what a single write already makes, so a
   record on the tracker today reads back off this build exactly as it did off the one that wrote it. */
test("a write naming one criterion renders byte for byte what a single write renders", () => {
  const one = verdictOf(1);
  assert.equal(render("verdict", one), [
    "## Verdict", "", "```forge-record",
    "criterion: 1 — text", "verdict: pass", `commit: ${COMMIT}`, `evidence: ${COMMIT}`,
    "```", "", `\`forge-record: verdict · contract ${CONTRACT}\``,
  ].join("\n"));
  assert.equal(render("verdict", [one]), render("verdict", one), "one block or a bare payload, one form");
  assert.deepEqual(parseAll(render("verdict", one)), [parse(render("verdict", one))]);
  const older = "## Verdict\n\n- **Criterion:** 1 — text\n- **Verdict:** pass\n- **Commit:** 43b811e\n"
    + "- **Evidence:** 43b811e\n\n`forge-record: verdict · contract 1`";
  assert.deepEqual(parseAll(older).map((held) => held.fields.criterion), ["1 — text"],
    "and the older bullet form still reads as the one record it is");
});

test("a shape whose payload carries blocks carries no stamp", () => {
  for (const [kind, shape] of Object.entries(SHAPES)) {
    if (shape.per) assert.equal(shape.stamp, undefined, `${kind} renders its stamp last, inside its last block`);
  }
  assert.equal(SHAPES.verdict.per, "criterion", "and the verdict is the kind that carries them");
  assert.deepEqual(blocksIn(["--verdict", "pass"], undefined), [["--verdict", "pass"]], "no key, one block");
  assert.deepEqual(blocksIn(["--commit", "c", "--criterion", "1", "--criterion", "2", "--verdict", "fail"], "criterion"),
    [["--commit", "c", "--criterion", "1"], ["--commit", "c", "--criterion", "2", "--verdict", "fail"]],
    "and what stands before the first is every block's");
});

/* `blocksIn` never lets a single-valued flag stand both shared and in a block, so the reader is the only
   thing answering for a record written by hand — which the record page's rule is also written for (ISS-307). */
test("a block's own value of a single-valued flag replaces the shared one, and a repeatable flag adds to it", () => {
  const body = [
    "## Verdict", "", "```forge-record",
    "verdict: pass", `commit: ${COMMIT}`, "evidence: run.txt",
    "criterion: 1 — text",
    "criterion: 2 — text", "verdict: fail", "why: it sorted by id", "evidence: two.txt",
    "```", "", `\`forge-record: verdict · contract ${CONTRACT}\``,
  ].join("\n");
  const read = parseAll(body);
  assert.deepEqual(read.map((one) => one.fields.verdict), ["pass", "fail"],
    "the shared value stands where a block names none, and loses to the block that names its own");
  assert.deepEqual(read.map((one) => one.fields.commit), [COMMIT, COMMIT], "a flag no block names is still every block's");
  assert.deepEqual(read.map((one) => one.fields.evidence), [["run.txt"], ["run.txt", "two.txt"]],
    "and a repeatable flag adds to the shared values rather than replacing them");
  assert.equal(read[0].fields.why, undefined, "the block that gave no reason reads with none");
});

/* Nothing is shared where no block opens, so the precedence above reaches no payload it was not written
   for: a key repeated in a bare payload is the author's own repeat and reads as it has always read. */
test("a payload opening no block hands a repeated single-valued key on as it read it", () => {
  const fenced = [
    "## Verdict", "", "```forge-record",
    "verdict: pass", "verdict: fail", `commit: ${COMMIT}`,
    "```", "", `\`forge-record: verdict · contract ${CONTRACT}\``,
  ].join("\n");
  assert.deepEqual(parseAll(fenced).map((one) => one.fields.verdict), ["pass"], "the fenced form keeps the first");
  const older = `## Verdict\n\n- **Verdict:** pass\n- **Verdict:** fail\n- **Commit:** ${COMMIT}\n\n`
    + "`forge-record: verdict · contract 1`";
  assert.deepEqual(parseAll(older).map((one) => one.fields.verdict), ["pass"], "and so does the older bullet form");
});

/* The reading the whole change turns on: what a batched comment earns is what the same verdicts
   earn written one at a time, through one reader and with no second copy of the rule. */
test("advance earns tested from a batched write exactly as from one write per criterion", () => {
  const issue = {
    acceptanceCriteria: CRITERIA, mergedAt: "2026-09-05T13:49:51.777Z", attachments: [],
  };
  const mark = comment(`mark_merged target=base — merged to master at ${COMMIT}`);
  const three = [verdictOf(1), verdictOf(2), verdictOf(3)];
  const batched = viewFrom("the-uuid", issue, [mark, comment(render("verdict", three))]);
  const singly = viewFrom("the-uuid", issue, [mark, ...three.map((one) => comment(render("verdict", [one])))]);
  assert.deepEqual(judgedOwed(batched, "ISS-7"), [], "the batched write earns it");
  assert.deepEqual(judgedOwed(batched, "ISS-7"), judgedOwed(singly, "ISS-7"), "and the two read alike");
  const mixed = [verdictOf(1), verdictOf(2, "fail", { why: "sorted by id" }), verdictOf(3)];
  const failing = judgedOwed(viewFrom("the-uuid", issue, [mark, comment(render("verdict", mixed))]), "ISS-7");
  assert.deepEqual(failing.map((one) => one.what), ["criterion 2 failed its verdict"],
    "and one failing block in a batch fails on its own");
  const short = viewFrom("the-uuid", issue, [mark, comment(render("verdict", [verdictOf(1), verdictOf(2)]))]);
  assert.deepEqual(judgedOwed(short, "ISS-7").map((one) => one.what), ["criterion 3 has no verdict"]);
});

/* A list of fourteen commands is fourteen writes: the owed item is the surface the batched form is
   read off, so it names the set and carries the one write that answers it. */
test("several criteria with no verdict are one owed item carrying one write", () => {
  const issue = {
    acceptanceCriteria: CRITERIA, mergedAt: "2026-09-05T13:49:51.777Z", attachments: [],
  };
  const mark = comment(`mark_merged target=base — merged to master at ${COMMIT}`);
  const none = judgedOwed(viewFrom("the-uuid", issue, [mark]), "ISS-7");
  assert.deepEqual(none.map((one) => one.what), ["criteria 1, 2, 3 have no verdict"]);
  assert.equal(none[0].command, `forge record verdict ISS-7 --commit ${COMMIT} --evidence <attachment|url|sha>`
    + " --verdict <pass|fail|skipped|short> --criterion 1 --criterion 2 --criterion 3");
  const one = judgedOwed(viewFrom("the-uuid", issue, [mark, comment(render("verdict", [verdictOf(1), verdictOf(2)]))]), "ISS-7");
  assert.deepEqual(one.map((held) => held.what), ["criterion 3 has no verdict"], "and one owed criterion reads as it did");
  assert.match(one[0].command, /--criterion 3 --verdict <pass\|fail\|skipped\|short> --commit 0123456789abcdef0123456789abcdef01234567/u);
});

/* Spawned from here down: the count of writes is the whole point, and only the tracker counts them. */
const judging = {
  documentId: "judging-uuid",
  issueId: "ISS-7",
  status: "in_progress",
  workState: { step: "test" },
  title: "the change being judged",
  description: "no mark here",
  acceptanceCriteria: CRITERIA,
  mergedAt: "2026-09-05T13:49:51.777Z",
  attachments: [],
};
const state = { calls: [], issues: [judging], comments: { "judging-uuid": [] }, answer: {} };
state.answer.forge_issues = (args) => {
  if (args.action === "list") return { issues: state.issues, returned: state.issues.length, hasMore: false };
  if (args.action === "get") return judging;
  if (args.action === "update") return Object.assign(judging, args.data);
  return { documentId: args.documentId, ...(args.data ?? {}) };
};
/* The fixture keeps what it is posted: a report assembled from comments the stub forgot would say
   every criterion is owed however the write went. */
state.answer.forge_comments = (args) => {
  if (args.action === "list") {
    const held = state.comments[args.filters?.issue] ?? [];
    return { comments: held, returned: held.length, hasMore: false };
  }
  const held = (state.comments[args.data?.issue] ??= []);
  const id = `comment-${held.length}`;
  held.push({ documentId: id, createdAt: at(), body: args.data?.body });
  return { documentId: id };
};
const { tracker, env: ENV } = await trackerFor(state);
/* The sink first: the tracker's close throws for a route no case reached, which is every run of a
   subset that sends no file, and a throw ahead of the sink's close left it listening and the file
   hung rather than exiting (ISS-476). */
after(() => {
  sink.close();
  tracker.close();
});

const sink = createServer((request, response) => {
  request.resume();
  request.on("end", () => {
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ id: "up", name: "n", url: "/api/attachments/up/download" }));
  });
});
await new Promise((ready) => sink.listen(0, "127.0.0.1", ready));
state.answer.forge_uploads = (args) =>
  ({ uploadUrl: `http://127.0.0.1:${sink.address().port}/put/${args?.data?.name ?? "unnamed"}` });

const room = tempRoom("batched-verdict-files-");
/* Pinned rather than read off whatever session the run carries: the comment-delivery hold keys by
   it, and where it resolves empty the second claim is held too. */
const env = { ...ENV, FORGE_SESSION_ID: "batched-verdict-session" };
const ask = (...argv) => ranAsync(FORGE, argv, env);
const posted = () => (state.comments["judging-uuid"] ?? []).length;
const uploads = () => state.calls.filter((one) => one.name === "forge_uploads").length;

state.comments["judging-uuid"].push({
  documentId: "the-mark",
  createdAt: at(),
  body: `mark_merged target=base — merged to master at ${COMMIT}`,
});
/* In a hook and never in the module body: a throw here is reported as a failing test and `after()`
   still closes both servers, where the same throw above aborts the body, leaves the two listening
   and hangs the file with the no-output signature of any other stall (ISS-298). The mark is a
   comment this session has not been shown, so the first claim is held and the second is the one
   that takes the lease; that the hold fired is issue-read-first's to test and not this file's. */
before(async () => {
  await ask("claim", "ISS-7", "--unheld");
  const claimed = await ask("claim", "ISS-7", "--unheld");
  assert.equal(claimed.status, 0, `the lease every write needs: ${claimed.stderr}`);
});

test("three criteria are judged in one write, and the report prints each one", async () => {
  const before = posted();
  const run = await ask("record", "verdict", "ISS-7", "--evidence", COMMIT, "--verdict", "pass",
    "--criterion", "1", "--criterion", "2", "--criterion", "3");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(posted() - before, 1, "one comment for three criteria");
  assert.equal(run.stdout.match(/^criterion: /gmu).length, 3, run.stdout);
  assert.match(run.stdout, /^criterion: 1 — The first outcome\.$/mu, "each block quotes the criterion it judged");
  assert.equal(run.stderr.match(/from the merged mark's note/gu).length, 1,
    "and the line saying where the commit came from is said once, not once per block");
  const report = await ask("resume", "ISS-7", "--report");
  assert.equal(report.stdout.match(/^Verdict {2}\(/gmu).length, 3, report.stdout);
  assert.match(report.stdout, /^ {2}Criterion: 3 — The third outcome\.$/mu);
  assert.match(report.stdout, /^Every criterion has/mu);
});

test("one write mixes a pass and a fail, and each criterion keeps its own verdict", async () => {
  const run = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT,
    "--criterion", "1", "--verdict", "pass",
    "--criterion", "2", "--verdict", "fail", "--why", "the list came back sorted by id");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^criterion: 1 — The first outcome\.\nverdict: pass$/mu);
  assert.match(run.stdout, /^criterion: 2 — The second outcome\.\nverdict: fail$/mu);
  assert.match(run.stdout, /^why: the list came back sorted by id$/mu);
  const report = await ask("resume", "ISS-7", "--report");
  assert.match(report.stdout, /Criterion: 2 — The second outcome\.\n {2}Verdict: fail/u, report.stdout);
  assert.match(report.stdout, /Criterion: 1 — The first outcome\.\n {2}Verdict: pass/u, "and the pass beside it");
  const owed = await ask("advance", "ISS-7", "--owed");
  assert.match(owed.stdout, /criterion 2 failed its verdict/u, "which the entry check reads as one verdict of two");
});

test("a criterion named twice in one write is refused, and nothing is posted", async () => {
  const before = posted();
  const run = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT,
    "--criterion", "2", "--verdict", "pass", "--criterion", "2", "--verdict", "fail");
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /This write names criterion 2 twice/u);
  assert.match(run.stderr, /replace the first with nothing on the record saying so/u, "and what the second costs");
  assert.equal(posted(), before, "refused before the write");
  /* By the number the reader keys by, never by the digits typed: `01` and `1` are one criterion to
     everything downstream, and two blocks of them would have quoted the same line twice. */
  const padded = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT,
    "--criterion", "2", "--verdict", "pass", "--criterion", "02", "--verdict", "fail");
  assert.equal(padded.status, 1, padded.stdout);
  assert.match(padded.stderr, /This write names criterion 2 twice/u);
  assert.equal(posted(), before, "and neither block was written");
});

/* A shared citation is the run every criterion is proved by; a block's own is the one criterion that
   needed a run of its own, and it cites both rather than losing the set. */
test("a block's own value replaces a shared single flag and adds to a shared repeatable one", async () => {
  const run = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT,
    "--verdict", "pass",
    "--criterion", "1",
    "--criterion", "3", "--verdict", "skipped", "--why", "no screen to look at", "--evidence", "9a4d36d");
  assert.equal(run.status, 0, run.stderr);
  const read = parseAll(run.stdout);
  assert.deepEqual(read.map((one) => one.fields.verdict), ["pass", "skipped"], "the shared verdict, then the block's own");
  assert.deepEqual(read[0].fields.evidence, [COMMIT], "the shared citation alone where the block adds none");
  assert.deepEqual(read[1].fields.evidence, [COMMIT, "9a4d36d"], "and both where it does");
});

/* The shared prefix rides in front of every block, so a block naming its own single flag hands the
   parser that flag twice — and since ISS-930 the parser refuses a name it has already bound. The
   shared occurrence comes out for a flag the block replaces, and only for that one, so a caller
   naming it twice inside one block is still asking twice and is still refused. */
test("a flag named twice inside one block is refused, where replacing the shared one is not", async () => {
  const before = posted();
  const twice = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT,
    "--verdict", "pass",
    "--criterion", "1", "--verdict", "skipped", "--verdict", "fail");
  assert.equal(twice.status, 1, twice.stdout);
  assert.match(twice.stderr, /--verdict was given twice, `skipped` and then `fail`/u, twice.stderr);
  assert.equal(posted(), before, "and nothing was written");

  const replaced = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT,
    "--verdict", "pass",
    "--criterion", "1", "--verdict", "skipped", "--why", "no screen to look at");
  assert.equal(replaced.status, 0, replaced.stderr);
  assert.deepEqual(parseAll(replaced.stdout).map((one) => one.fields.verdict), ["skipped"],
    "the block's own value, with the shared one taken out rather than refused");
});

/* Taking the shared occurrence out is what lets a block replace it, and a pair is what may be taken
   out: a shared flag with nothing after it is a syntax error, and a block's own value must not erase
   one the parser was going to answer. */
test("a shared flag with no value is refused for that, even where a block replaces it", async () => {
  const before = posted();
  const run = await ask("record", "verdict", "ISS-7", "--verdict",
    "--criterion", "1", "--verdict", "pass", "--commit", COMMIT, "--evidence", COMMIT);
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /record verdict: --verdict was given no value/u, run.stderr);
  assert.doesNotMatch(run.stderr, /given twice/u, "and not as a repeat, which is the nearer mistake here");
  assert.equal(posted(), before, "nothing was written");
});

/* One document answering two criteria was the loop: attached under one name, cited by both, and a
   second PUT of the same base name would resolve to two documents (ISS-55). */
test("a file two criteria cite goes up once, under the one name both of them carry", async () => {
  const path = join(room, "judged-run.txt");
  writeFileSync(path, "344 pass, 0 fail\n");
  const before = uploads();
  const run = await ask("record", "verdict", "ISS-7", "--commit", COMMIT,
    "--criterion", "1", "--verdict", "pass", "--evidence", path,
    "--criterion", "3", "--verdict", "pass", "--evidence", path);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(uploads() - before, 1, "one slot minted for one file");
  assert.equal(run.stdout.match(/^evidence: judged-run\.txt$/gmu).length, 2,
    "and both criteria cite the name it went up under");
});

/* A write refused once per colliding path cost one round of a twelve-block command each (ISS-476):
   the walk that finds the first collision goes on to find every other before anything is sent. */
test("every colliding path of one write is named in one refusal, and nothing is posted or sent", async () => {
  judging.attachments = [{ name: "first.txt" }, { name: "second.txt" }];
  mkdirSync(join(room, "again"), { recursive: true });
  const [first, second, third, twin] = [["first.txt"], ["second.txt"], ["third.txt"], ["again", "third.txt"]]
    .map((parts) => join(room, ...parts));
  for (const path of [first, second, third, twin]) writeFileSync(path, "a run's output\n");
  const [before, sent] = [posted(), uploads()];
  const run = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--verdict", "pass",
    "--criterion", "1", "--evidence", first,
    "--criterion", "2", "--evidence", second,
    "--criterion", "3", "--evidence", third, "--evidence", twin);
  judging.attachments = [];
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /^3 files on disk carry a name already on this issue/mu, run.stderr);
  for (const [path, name] of [[first, "first.txt"], [second, "second.txt"], [twin, "third.txt"]]) {
    assert.ok(run.stderr.includes(`\n  ${path}  --evidence ${name}\n`), `${path} and its citation: ${run.stderr}`);
  }
  assert.ok(!run.stderr.includes(`  ${third}  `), "the first file of a shared name is the one that goes up, not a collision");
  assert.equal(posted(), before, "no record was posted");
  assert.equal(uploads(), sent, "and no file was sent");
});

/* ISS-1858: the shared form writes three records, and the flag typed only after the last criterion is that
   criterion's alone, so the refusal names every block lacking it and where the shared flag goes. */
test("a verdict flag typed after the last criterion is refused by the blocks it leaves bare", async () => {
  const before = posted();
  const late = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT, "--verdict", "skipped",
    "--criterion", "1", "--criterion", "2", "--criterion", "3", "--why", "no screen here");
  assert.equal(late.status, 1, late.stdout);
  assert.match(late.stderr, /needs --why/u, late.stderr);
  assert.match(late.stderr, /missing on criterion 1, 2:/u, late.stderr);
  assert.match(late.stderr, /goes before the first --criterion/u, late.stderr);
  assert.equal(posted(), before, "and nothing was written");
  const shared = await ask("record", "verdict", "ISS-7", "--commit", COMMIT, "--evidence", COMMIT, "--verdict", "skipped",
    "--why", "no screen here", "--criterion", "1", "--criterion", "2", "--criterion", "3");
  assert.equal(shared.status, 0, shared.stderr);
  const read = parseAll(shared.stdout);
  assert.deepEqual(read.map((one) => one.fields.verdict), ["skipped", "skipped", "skipped"]);
  assert.deepEqual(read.map((one) => one.fields.why), Array(3).fill("no screen here"));
});
