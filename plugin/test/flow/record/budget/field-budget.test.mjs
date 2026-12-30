/* Core screens every field of a `forge-record` block at 400 characters, and a run learned the number
   only by failing: 9 of 250 `forge record` calls in the Agenfold sessions of 2026-10-30/31 came back
   `the 'moved' field is 765 characters over its 400-character budget`. The budget is printed on the
   row of every field it caps, and a value over it is refused here, before any request, naming the
   field, its length and the limit. */
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";

import { neutralRoom, ranAsync, tempHome } from "../../../fixtures.mjs";
import { trackerFor } from "../../../fixtures/own-project.mjs";

process.env.XDG_CONFIG_HOME = tempHome("field-budget").path;
const { KINDS } = await import("../../../../src/flow/record/record-rows.mjs");
const { SHAPES } = await import("../../../../src/flow/machine.mjs");

const FORGE = new URL("../../../../bin/forge", import.meta.url).pathname;
const ask = (...argv) => spawnSync(FORGE, argv, { encoding: "utf8", cwd: neutralRoom(), env: process.env });

const state = { calls: [], issues: [], comments: {}, answer: {} };
const { tracker, env: ENV } = await trackerFor(state);
test.after(() => tracker.close());

/* A kind written as a record block, as against one the verb writes to a field of the issue. */
const FENCED = KINDS.filter((kind) => SHAPES[kind]);

test("every record kind's help prints the budget beside each field a person types", () => {
  for (const kind of FENCED) {
    const run = ask("record", kind, "-h");
    assert.equal(run.status, 0, `${kind}: ${run.stderr}`);
    assert.match(run.stdout, /\(400\)/u, `record ${kind} -h prints no budget:\n${run.stdout}`);
    assert.match(run.stdout, /400 code points/u, `record ${kind} -h does not say what the number is`);
  }
});

/* The two other verbs that write a capped field print theirs too, read off the one table the write
   is measured against, so the number a run drafts to is the number it is refused at. */
test("comment and issue print the caps their writes are measured against", () => {
  const comment = ask("comment", "-h");
  assert.match(comment.stdout, /64000 UTF-16 units/u, `forge comment -h:\n${comment.stdout}`);
  const issue = ask("issue", "-h");
  assert.match(issue.stdout, /title\(500\)/u, `forge issue -h:\n${issue.stdout}`);
  assert.match(issue.stdout, /description\(100000\)/u);
});

test("a field over its budget is refused before any request, naming the field, its length and the limit", async () => {
  state.calls = [];
  const moved = "m".repeat(765);
  const run = await ranAsync(FORGE, ["record", "correction", "ISS-3", "--moved", moved, "--why", "a reason",
    "--corrects", "plan"], ENV);
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /--moved/u, "the field is named");
  assert.match(run.stderr, /765/u, "with its length");
  assert.match(run.stderr, /400/u, "and the limit");
  assert.deepEqual(state.calls, [], "and nothing was sent");
});

test("a repeated field is measured value by value", async () => {
  state.calls = [];
  const run = await ranAsync(FORGE, ["record", "decision", "ISS-3",
    "--decision", "read it | it holds | revert", "--decision", `${"d".repeat(420)} | it holds | revert`], ENV);
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /--decision/u);
  assert.match(run.stderr, /\b420\b|\b4\d\d\b/u);
  assert.deepEqual(state.calls, [], "nothing was sent");
});

test("a field at its budget is not refused for its length", async () => {
  state.calls = [];
  const run = await ranAsync(FORGE, ["record", "correction", "ISS-3", "--moved", "m".repeat(400), "--why", "a reason",
    "--corrects", "plan"], ENV);
  assert.doesNotMatch(run.stderr, /400 code points/u, run.stderr);
});

/* ISS-128: a refusal's printed remedy is a command the same CLI must take. ISS-116 was the one that
   was not: `record merged` refused a long note and printed a `record correction --moved "<2783
   characters>"` that the correction refused at its 400-code-point budget. Every `forge record ...`
   a remedy prints is run through `gather`, the parse `forge record` itself uses, at the worst input
   its builder is given, and a refusal of it by flag or budget fails here naming the field. */
const { gather } = await import("../../../../src/flow/record/record.mjs");
const { refusing } = await import("../../../../src/refusal.mjs");
const { correctionForm, mergedForm, undoForm } = await import("../../../../src/flow/record/merged.mjs");
const { gitMarkForm } = await import("../../../../src/flow/record/judged/merged-clauses.mjs");
const { designForm } = await import("../../../../src/flow/record/design/kind.mjs");
const { foldForm } = await import("../../../../src/flow/record/wave.mjs");
const { kindUsage } = await import("../../../../src/flow/record/record-rows.mjs");
const { flagsNamed } = await import("../../../../src/resolve/flags.mjs");
const { readdirSync, readFileSync } = await import("node:fs");

/* A placeholder (`<...>`, which may hold spaces) and a quoted value are one word each. */
const words = (text) => [...text.matchAll(/"([^"]*)"|'([^']*)'|(<[^>]*>\S*)|(\S+)/gu)]
  .map((one) => one[1] ?? one[2] ?? one[3] ?? one[4]);

const remedies = (text) => [...text.replace(/\[|\]|\.\.\./gu, "").matchAll(/forge record (\w+) (\S+) ([^\n`]*)/gu)]
  .map(([, kind, ref, rest]) => ({ kind, ref, argv: words(rest) }));

/* The refusals a remedy's own flags and field values earn. A refusal of a placeholder's value (a
   commit, a landing) is the caller filling the form in, and is not this test's question. */
const FLAGS_AND_BUDGET = /code points and its cap is|one flag carries one value|No .+ flag named|belongs to another call|was given no value|needs --|expected a --flag/u;

const refusedBy = (kind, ref, argv) => {
  if (!SHAPES[kind]) return null;
  let message = null;
  /* `refusing` runs its callback at once and hands back a promise, so the refusal is caught inside it. */
  refusing(() => {
    try {
      gather(kind, argv, ["commit", "landing", "evidence"], ref);
    } catch (error) {
      message = error.message;
    }
  });
  return message !== null && FLAGS_AND_BUDGET.test(message) ? message.split("\n")[0] : null;
};

const refusedRemedies = (text) => remedies(text)
  .map(({ kind, ref, argv }) => ({ kind, argv, said: refusedBy(kind, ref, argv) })).filter((one) => one.said);

const PATHS = (count, size) => Array.from({ length: count },
  (_, at) => `plugin/src/flow/record/${String(at).padStart(3, "0")}-${"p".repeat(size)}.mjs`);

test("every remedy a record refusal prints is a call the CLI takes, at its worst input", () => {
  const worst = [
    ["correctionForm, 55 paths", correctionForm("ISS-573", PATHS(55, 12))],
    ["correctionForm, 119 paths", correctionForm("ISS-730", PATHS(119, 20))],
    ["correctionForm, one path past the budget", correctionForm("ISS-1", PATHS(1, 500))],
    ["mergedForm, git", mergedForm("ISS-1")],
    ["mergedForm, outside git", mergedForm("ISS-1", { landsOutside: true })],
    ["gitMarkForm", gitMarkForm("ISS-1")],
    ["undoForm", undoForm("ISS-1")],
    ["designForm", designForm("ISS-1")],
    ["foldForm", foldForm("ISS-1")],
  ];
  const OVERSIZE = "correctionForm, one path past the budget";
  for (const [name, text] of worst) {
    if (name !== OVERSIZE) assert.ok(remedies(text).length > 0, `${name} prints no \`forge record\` call to judge:\n${text}`);
    assert.deepEqual(refusedRemedies(text), [], `${name} prints a call the CLI refuses`);
  }
  assert.match(worst.find(([name]) => name === OVERSIZE)[1], /no correction carries a value past 400/u);
  const split = correctionForm("ISS-573", PATHS(55, 12));
  assert.ok(remedies(split).length > 1, "55 paths are split into several corrections, each judged");
});

test("a remedy over the budget fails this check, naming the field and the cap", () => {
  const whole = `forge record correction ISS-1 --corrects plan --moved "${"m".repeat(500)}" --why "w"`;
  const [one] = refusedRemedies(whole);
  assert.match(one.said, /--moved is 500 code points and its cap is 400/u);
  const twice = "forge record correction ISS-1 --corrects plan --moved a --moved b --why w";
  assert.match(refusedRemedies(twice)[0].said, /one flag carries one value/u);
  assert.match(refusedRemedies("forge record correction ISS-1 --corrects plan --nope a --why w")[0].said, /nope/u);
});

/* The rest of the sites print their call from a template that holds no input to size, so it is read
   where it is written: each `forge record <kind>` in the record's sources names only flags that
   kind's own usage row declares. */
test("every `forge record <kind>` a record source prints names only flags that kind declares", () => {
  const root = new URL("../../../../src/flow/record/", import.meta.url).pathname;
  const files = readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".mjs"));
  const stray = [];
  for (const name of files) {
    for (const line of readFileSync(root + name, "utf8").split("\n")) {
      if (/^\s*(\/\/|\/?\*)/u.test(line)) continue;
      for (const [, kind, rest] of line.matchAll(/forge record (\w+) ([^`\n]*)/gu)) {
        if (!SHAPES[kind]) continue;
        const known = flagsNamed(kindUsage(kind));
        for (const flag of rest.match(/(?<=\s)--[a-z][a-z-]*/gu) ?? []) {
          if (!known.includes(flag)) stray.push(`${name}: record ${kind} ${flag}`);
        }
      }
    }
  }
  assert.deepEqual(stray, [], "a remedy names a flag its kind does not take");
});
