import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  CITED, PHASE, READ_OFF_THE_RECORD, dischargedBy, finishedAtHead, indexLines, laneLines, methodOf,
  openingLines, phaseIndex, phaseNumber, workLines,
} from "../../src/guides/phases.mjs";
import { CHECKS, LADDER, viewFrom } from "../../src/flow/earned.mjs";
import { LIGHTER } from "../../src/ladder.mjs";
import { KINDS } from "../../src/flow/record/record-rows.mjs";
import { kindsHeld, render } from "../../src/flow/record/page.mjs";

const fieldsOf = (complexity, moved = []) =>
  ({ description: "a defect", plan: null, moved, whole: true, complexity });

/** Every kind an entry check cites, for a page that holds the whole record set. */
const EVERY_KIND = Object.values(CITED).flat();

const PLAN = "Screen change: no. Schema coupling: no.";

/** What a status's entry check asks of a record holding nothing but the complexity and the two readings
 *  the criteria field decides between, so a case asks the check rather than a table about it. */
const asked = (status, complexity = null) => [{ acceptanceCriteria: "1. The outcome." }, {}]
  .map((held) => CHECKS[status](
    viewFrom("the-uuid", { status, plan: PLAN, complexity, ...held }, []), "ISS-1",
  ))
  .map((one) => JSON.stringify(one))
  .join(" ");

/* The index invents nothing: every phase, citation and waiver is another table's row. */
test("every citation names the record the check into the next status refuses without", () => {
  /* Derived off the citations rather than off an empty check, so a new status sorts itself into one of the sets: `dropped` asks nothing at all, `closed` is entered by the holder and by no check of this CLI's, and `in_progress:build` asks the worklog for its branch, the tree being the landing's gate's to measure (ISS-1918, ISS-3184) — none of them a payload a phase could be discharged by. */
  const terminal = Object.keys(CHECKS).filter((status) => !CITED[status]);
  assert.deepEqual(terminal, ["in_progress:build", "dropped"],
    "the build and the drop ask no payload, and `closed` has no entry check at all");
  for (const status of Object.keys(CHECKS).filter((one) => !terminal.includes(one))) {
    assert.ok(CITED[status], `${status} has an entry check and no record named for it, so the phase `
      + "below it would print as discharged by nothing");
  }
  /* The values, not the presence: three were wrong and a presence check passed all three. Asked of a
     record holding criteria and one not, since absent criteria are what `approved` asks for. */
  for (const [status, kinds] of Object.entries(CITED)) {
    const said = asked(status);
    for (const kind of kinds) {
      assert.match(said, new RegExp(`\\b${kind}\\b`, "u"),
        `${status} is cited as earned by a ${kind} and its check asks for no such thing: ${said}`);
    }
  }
});

/* Every name the lane prints is a kind that verb writes, or a run reads a route it cannot walk. */
test("every payload the lane names is a record kind forge record writes", () => {
  for (const kind of Object.values(CITED).flat()) {
    assert.ok(KINDS.includes(kind), `the lane names a ${kind} and \`forge record\` has no such kind`);
  }
});

/* The waiver's own key. Matched to a payload by prose, a row would mark a status as owing nothing
   that `forge advance` refuses — the one thing the lane may not do (ISS-810). */
test("a row's kind is the payload its status stops being asked for at a rung below the top", () => {
  for (const row of LIGHTER) {
    const named = new RegExp(`\\b${row.kind}\\b`, "u");
    assert.match(asked(row.status, "m"), named,
      `${row.status} at the top rung asks for no ${row.kind}, so the row waives nothing`);
    assert.ok(!named.test(asked(row.status, "s")),
      `${row.status} still asks for a ${row.kind} at a fix, and the lane would say it is not owed`);
  }
});

/* The shift, and the bug: citing its own status names the evidence for the step before. */
test("a phase cites the record that carried it, not the one that reached its own status", () => {
  assert.equal(dischargedBy("open"), "confirmation", "Phase 1 is triage, and a confirmation ends it");
  assert.equal(dischargedBy("in_progress:plan"), "decision",
    "the fold left the clarifying and the planning at one rung, and the reading is what opens what earns the next");
  assert.equal(dischargedBy("in_progress:build"), "review", "and the review is what carries implementation");
  assert.equal(dischargedBy("closed"), null, "the last rung has none above it to answer to");
});

/* The cells the split restored: the work at a rung is what earns the rung above it, so the judging
   rung owes the note and the ship and the deploying rung owes the ship's tail, the close (ISS-1065). */
test("the judging rung owes 6 and 7 while the deploying rung owes the close", () => {
  assert.equal(PHASE["in_progress:test"][0], "5 Prove", "the verdicts that earn the judging rung are Phase 5");
  assert.equal(PHASE["in_progress:release"][0], "6, 7 Ship", "the note and the verification that earn the next");
  assert.equal(PHASE.awaiting_release[0], "7 Ship, the close");
  const index = phaseIndex({ status: "in_progress:release", fields: fieldsOf("m"), held: EVERY_KIND });
  assert.deepEqual(index.owed.map((one) => one.phase), ["6, 7 Ship", "7 Ship, the close"],
    "so a run at the judging rung is told both, in the order it walks them");
  assert.deepEqual(index.passed.map((one) => one.cites), ["confirmation", "decision", "review", "verdict"],
    "and the verdict is what discharged the phase below it");
});

test("a status the flow table gives no numbered phase is not listed as owing one", () => {
  assert.ok(Number.isNaN(phaseNumber("closed")), "closed owes `none`, which is no phase number");
  assert.deepEqual(phaseIndex({ status: "closed", fields: fieldsOf("s"), held: EVERY_KIND }).owed, [],
    "so a closed issue owes no phase and the index says so by listing none");
});

test("the first phase owed at approved is Phase 4, and the phases before it are on the record", () => {
  const { first, passed } = phaseIndex({ status: "approved", fields: fieldsOf("m"), held: EVERY_KIND });
  assert.match(first, /^4 /u, "an approved issue implements next, and the index opens on that");
  assert.deepEqual(passed.map((one) => [one.phase, one.cites]), [
    ["1 Triage", "confirmation"],
    ["2 Clarify; 3 Plan", "decision"],
  ], "each passed phase names the record that ended it, so a run reads it instead of redoing it");
});

/* Two verbs print this and a run compares them, so a second composition of one line is the defect
   the renderer exists to prevent — and it reads exactly like a working one (ISS-804). */
test("the opening lists each phase behind with the record that discharged it, or nothing", () => {
  const lines = openingLines("approved", EVERY_KIND);
  assert.equal(lines[0], READ_OFF_THE_RECORD, "the line saying where to start leads it");
  assert.deepEqual(lines.slice(1), [
    "  passed: 1 Triage  —  confirmation",
    "  passed: 2 Clarify; 3 Plan  —  decision",
  ], "one line per rung, since a rung's own cell carries commas and a joined list reads as more");
  assert.deepEqual(openingLines("open", []), [],
    "an issue nobody has opened yet earns no header over an empty list, on either verb");
  assert.deepEqual(openingLines("closed", EVERY_KIND), [], "and one owing no phase is not told where to start");
});

/* The status is a cache of the records with fewer slots than there are facts, and `advance --set`
   writes it with no entry check reading it, so a status alone claimed phases nothing earned. */
test("a phase is passed on the record that discharges it and not on where the status sits", () => {
  const behind = (held) => openingLines("in_progress:build", held).slice(1);
  assert.deepEqual(behind(["confirmation", "decision"]), [
    "  passed: 1 Triage  —  confirmation",
    "  passed: 2 Clarify; 3 Plan  —  decision",
  ], "a page holding both names both, and not the branch's phase, which no record discharges");
  assert.deepEqual(behind(["confirmation"]), ["  passed: 1 Triage  —  confirmation"],
    "and a status set forward over a page holding one record claims that one rung and no other");
  assert.deepEqual(openingLines("in_progress:build", []), [],
    "a status nothing earned earns no opening: every phase behind it is still owed");
  assert.deepEqual(behind(["decision"]), [
    "  passed: 2 Clarify; 3 Plan  —  decision",
  ], "and a gap is left as a gap rather than filled in from the status");
});

/* On ISS-979 a second run read `4 Implement` as owed, which was true, and cut the same rename its predecessor had staged and could not commit: the record-level opening was right and one layer short (ISS-804, ISS-1183). */
test("the opening names the work the last run left, and says what can be reached of it", () => {
  const work = {
    branch: "ISS-979-assistant-layer", head: "ea3a7033e18", base: "ed861ebac6f",
    at: "2026-09-11T08:16:19.832Z", reach: { here: true, remote: null },
  };
  const under = (status, held, one) => openingLines(status, held, one).filter((line) => /^ {2}work/u.test(line));
  const lines = under("in_progress:build", EVERY_KIND, work);
  assert.equal(lines.length, 1, "one pointer line, whatever the record above it holds");
  assert.match(lines[0], /ISS-979-assistant-layer/u, "the branch");
  assert.match(lines[0], /at ea3a703/u, "the head it stands at");
  assert.match(lines[0], /cut from ed861eb/u, "and what it was cut from");
  assert.match(openingLines("in_progress:build", EVERY_KIND, work).at(-1), /no remote-tracking ref here contains it/u,
    "with what can be reached of it under the pointer rather than in a footer");
  assert.deepEqual(under("in_progress:build", [], work), lines,
    "a page passing no phase still names the branch: the two readings answer different questions");
  /* The other half of the promise: a phase with nothing behind it reads as it always did. */
  assert.deepEqual(openingLines("in_progress:build", EVERY_KIND, null), openingLines("in_progress:build", EVERY_KIND));
  assert.deepEqual(under("in_progress:build", EVERY_KIND, { ...work, branch: null }), []);
  assert.deepEqual(under("closed", EVERY_KIND, work), [],
    "and a status owing no phase names no branch, nobody's next step being on it");
  assert.equal(workLines(work).length, 2, "the renderer is the one both verbs share");
});

/* Rule 3 of the issue that asked for this: a reopen keeps the answer it gives today. It stands at
   `open` carrying the whole record set of the cycle before, and owes the triage of the finding. */
test("a full record set at open passes no phase and still owes the triage", () => {
  const index = phaseIndex({ status: "open", fields: fieldsOf("m"), held: EVERY_KIND });
  assert.deepEqual(index.passed, [], "no rung sits below open, so the record above it passes nothing");
  assert.match(index.first, /^1 Triage/u, "and the phase owed is the status's, which is the triage");
  assert.deepEqual(openingLines("open", EVERY_KIND), [],
    "so both verbs say at open what a claim there always said");
});

/* Off a real view and not a literal list, the join every case above skips: `forge record plan` writes a field and never a comment, so a set read off the page alone left Phase 3 never passed (ISS-1064). */
test("the plan and the criteria count as held, being fields of the issue rather than comments", () => {
  const body = { status: "in_progress:test", plan: PLAN, complexity: "m", acceptanceCriteria: "1. The outcome." };
  const said = (kind) => ({ body: `## X\n\n\`\`\`forge-record\n${kind}\n\`\`\`\n\nforge-record: ${kind.split(":")[0]} · contract 1`, createdAt: "2026-01-01" });
  const view = viewFrom("the-uuid", body, [
    said("where: a place\nis: a thing\nfinding: holds"),
  ]);
  const held = kindsHeld(view);
  assert.ok(held.includes("plan"), `the plan field is set and the held set is ${held.join(", ")}`);
  assert.ok(held.includes("criteria"), "and so is the criteria field, the other kind kept off the page");
  assert.deepEqual(kindsHeld(viewFrom("the-uuid", { status: "in_progress:test" }, [])), [],
    "while an issue holding neither field and no comment holds nothing");
});

/* The two halves answer different questions — the record what was written, the status where the
   issue stands — and a phase in both lists would contradict the line that heads the block. */
test("no phase is both named as passed and named as owed", () => {
  for (const status of LADDER) {
    const index = phaseIndex({ status, fields: fieldsOf("m"), held: EVERY_KIND });
    const owed = new Set(index.owed.map((one) => one.phase));
    for (const one of index.passed) {
      assert.ok(!owed.has(one.phase),
        `at ${status} the phase \`${one.phase}\` is listed as passed and as owed at once`);
    }
  }
});

/* The lane a run reads before it spends anything. Pinned whole at the rung the issue that asked for
   it names, because every one of these lines is what a run acts on: the payload it writes at each
   status, the one it is not asked for, and the two ways a status can owe nothing (ISS-810). */
test("the lane names what earns each status ahead, and what the rung drops on the way", () => {
  assert.deepEqual(laneLines({ status: "open", fields: fieldsOf("s") }), [
    "Lane at `fix` — every status from where it stands, and what earns it:",
    "  open                ← where it stands",
    "  in_progress:plan    confirmation",
    "  approved            criteria; no decision, no plan at this rung",
    "  in_progress:build   nothing owed at any rung",
    "  in_progress:test    review, merged",
    "  in_progress:release verdict",
    "  awaiting_release    a release's move, never a run's; it reads verification, note",
    "Each name is a record kind: `forge record <kind> -h`.",
  ], "a fix reads its whole route: what it writes, what it does not, and where it ends");
  const feature = laneLines({ status: "open", fields: fieldsOf("m") });
  assert.ok(!feature.some((one) => one.includes("at this rung")),
    "a feature is waived nothing, so no line of its lane names a payload as dropped");
  assert.deepEqual(feature.filter((one) => /approved|awaiting_release/u.test(one)), [
    "  approved            decision, plan, criteria",
    "  awaiting_release    a release's move, never a run's; it reads verification, note",
  ], "and the one row a lighter rung touches asks for the whole of its payload, the other reading alike at every rung");
  assert.deepEqual(laneLines({ status: "open", fields: fieldsOf("s", ["Size: fix -> feature"]) }), feature,
    "a correction that climbed a rung prints the feature lane, the field having claimed a fix");
});

/* The lane is what is ahead, so a status the ladder's path does not hold has none to read. */
test("a status off the linear path is told there is no lane, and is shown no rows", () => {
  const lines = laneLines({ status: "reopen", fields: fieldsOf("s") });
  assert.deepEqual(lines, ["Lane: `reopen` is off the ladder's linear path, so no lane is read from it."],
    "one line saying why, and not a lane read from a status the order does not hold");
});

test("neither verb that prints the opening composes a line of it", () => {
  for (const path of ["../../src/flow/claim.mjs", "../../src/flow/resume.mjs"]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.ok(!source.includes("passed:"), `${path} renders an opening line of its own`);
  }
});

/* A waiver is on a transition: dropping the plan is not dropping the implementing, and an index
   reading it as the latter tells a run at the fix rung its work is done. */
test("a rung's waiver is printed against the status it is granted from, and waives no phase", () => {
  const owed = (complexity) => phaseIndex({ status: "in_progress:plan", fields: fieldsOf(complexity), held: EVERY_KIND }).owed;
  const waived = owed("s").filter((one) => one.waivers.length);
  /* The status below the one dropping it: for the reading and the plan that is the cell `confirmed` owes, both being written there (ISS-1065, ISS-1066). One cell and not two since the release note stopped being waived, the tracker refusing a close without it at every rung (ISS-1485). */
  assert.deepEqual(waived.map((one) => one.phase), ["2 Clarify; 3 Plan"],
    "the reading and the plan are waived on the way into approved, and nothing is waived after it");
  assert.ok(owed("s").every((one) => PHASE[one.status]),
    "and every phase is still owed: a waiver drops a record, never the work");
  /* Two rows on one status: the first alone is what `find` answered, and the plan's row is the second, so a reader taking it would report the plan and say nothing of the reading (ISS-1066). */
  assert.deepEqual(waived[0].waivers.map((one) => one.drops),
    ["a decision record", "the plan field but for what it declares: a plan holding only `## Declarations`, "
      + "`## Witnessed on screen`, `## The way back` is where this rung records those, and what it leaves unsaid reads `no`"],
    "both rows the status carries are named, in the table's own order");
  assert.match(waived[0].waivers[1].because, /a fix's criteria are the one check that fails without it/u,
    "each by the ladder's own words for why, so the cut cannot say what the ladder does not");
  assert.deepEqual(owed("m").filter((one) => one.waivers.length), [],
    "where a feature is waived nothing and is shown no waiver at all");
});

test("the lines say a phase is owed without a record, never that the phase is dropped", () => {
  const lines = indexLines("issue-flow", "ISS-9",
    phaseIndex({ status: "in_progress:plan", fields: fieldsOf("s"), held: EVERY_KIND }));
  assert.equal(lines.filter((one) => one.startsWith("dropped")).length, 0,
    "no line calls a phase dropped, which is what told a fix its implementing was waived");
  const clarify = lines.filter((one) => one.startsWith("owed") && one.includes("2 Clarify; 3 Plan"));
  assert.deepEqual(clarify.length, 1, "the phase is named once however many waivers ride it");
  assert.match(clarify[0], /^owed\s+2 Clarify; 3 Plan\s+—\s+without a decision record/u,
    "the first waiver rides the phase that pays it");
  assert.match(lines[lines.indexOf(clarify[0]) + 1], /^ +without the plan field/u,
    "and the second is under it, indented past the phase rather than repeating it");
  assert.match(lines[0], /^issue-flow for ISS-9 — phase owed: 2 /u);
  assert.match(lines.at(-1), /core's page: `forge guide issue-flow`/u, "a reader is left with the next call");
});

/* `LADDER` is the path, not the table: a status beside it read as completion owes work silently. */
test("a status off the linear path owes its own phase and is not read as finished", () => {
  const index = phaseIndex({ status: "reopen", fields: fieldsOf("s"), held: EVERY_KIND });
  assert.match(index.first, /^1 Triage/u, "a reopen owes the triage of the person's finding");
  assert.equal(index.aside, "reopen", "and says it is off the path rather than implying a rung");
  assert.deepEqual(index.passed, [], "nothing is claimed passed on a path this status is not on");
  assert.deepEqual(index.owed.map((one) => one.waivers), [[]],
    "no rung waiver is read against a status the ladder's rows do not speak to");
  assert.match(indexLines("issue-flow", "ISS-9", index)[0], /off the ladder's linear path/u);
});

/* The seam: this holds the two tables' overlap to exactly what the case above covers. */
test("every status the flow table gives a phase is on the order or named as beside it", () => {
  const off = Object.keys(PHASE).filter((status) => Number.isFinite(phaseNumber(status)) && !LADDER.includes(status));
  assert.deepEqual(off, ["reopen"], "reopen alone sits outside the order, being a bounce not a rung");
  for (const status of off) {
    assert.equal(phaseIndex({ status, fields: fieldsOf("s"), held: EVERY_KIND }).aside, status, `${status} reads as finished`);
  }
});

/* The status's own cell narrowed by the records at the checkpoint's head, and by no others: a run
   that finished the review and the proof stays at `in_progress` until the landing, and was told to
   do both again by a phase read off the status alone (ISS-2439). */
const HEAD = "c3d676c0000000000000000000000000000000aa";
const RELEASE = "9f0e1d2000000000000000000000000000000bbb";
const atHead = (state, reviewed, verdicts) => viewFrom("the-uuid", {
  status: "in_progress:build", plan: PLAN, acceptanceCriteria: "1. The first outcome.\n2. The second outcome.",
  sessionContext: { landing: { state, head: HEAD, base: "84a2d82", branch: "iss-1", files: ["a.mjs"] } },
}, [
  { createdAt: "2026-09-24T21:01:00.000Z", body: render("review", { reviewer: "codex", commit: reviewed, outcome: "approved", finding: [] }) },
  ...verdicts.map(([criterion, verdict, commit], at) => ({
    createdAt: `2026-09-24T21:0${2 + at}:00.000Z`,
    body: render("verdict", { criterion: String(criterion), verdict, commit, evidence: "abc1234", why: "the case asserts it" }),
  })),
]);
const cutAt = (view) => phaseIndex({
  status: "in_progress:build", fields: fieldsOf("m"), held: kindsHeld(view), finished: finishedAtHead(view),
});
const PASSING = [[1, "pass", HEAD], [2, "pass", HEAD]];

test("a review and every verdict at the checkpoint's head leave the landing as the phase owed", () => {
  const view = atHead("ready", HEAD, PASSING);
  assert.deepEqual(finishedAtHead(view), ["review", "verdict"]);
  const index = cutAt(view);
  assert.equal(index.first, "7 Ship, the landing", "the review and the proof are behind the run");
  assert.deepEqual(index.passed.filter((one) => one.status === "in_progress:build").map((one) => [one.phase, one.cites]),
    [["4 Implement, to the review", "review"], ["5 Prove", "verdict"]], "each listed passed, by the kind that ended it");
  assert.deepEqual(methodOf("in_progress:build", finishedAtHead(view)),
    { phase: "7 Ship, the landing", reference: "forge guide issue-flow" }, "and the method is the ship's");
  const lines = openingLines("in_progress:build", kindsHeld(view), null, finishedAtHead(view));
  assert.ok(lines.includes("  passed: 4 Implement, to the review  —  review"), lines.join("\n"));
  assert.ok(lines.includes("  passed: 5 Prove  —  verdict"), lines.join("\n"));
  assert.match(indexLines("issue-flow", "ISS-9", index)[0], /phase owed: 7 Ship, the landing$/u);
  assert.equal(PHASE["in_progress:build"][0], "4 Implement, to the review; 5 Prove; then 7's landing",
    "while the cell itself reads as it did, every reader of its numbers reading the same phases");
});

test("a verdict that fails or judges another commit leaves the proof owed behind the review", () => {
  for (const verdicts of [[[1, "pass", HEAD], [2, "fail", HEAD]], [[1, "pass", HEAD], [2, "pass", RELEASE]], [[1, "pass", HEAD]]]) {
    const view = atHead("ready", HEAD, verdicts);
    assert.deepEqual(finishedAtHead(view), ["review"], JSON.stringify(verdicts));
    assert.equal(cutAt(view).first, "5 Prove; then 7's landing", JSON.stringify(verdicts));
  }
});

test("a review of another commit, or a head the builder owes, leaves the whole cell owed", () => {
  /* The release a records turn reviews is by design no review of the head the landing takes. */
  for (const view of [atHead("ready", RELEASE, PASSING), atHead("head-owed", HEAD, PASSING),
    atHead("builder-owed", HEAD, PASSING), atHead("records-owed", HEAD, PASSING), atHead("done", HEAD, PASSING)]) {
    assert.deepEqual(finishedAtHead(view), [], view.landing.state);
    assert.equal(cutAt(view).first, PHASE["in_progress:build"][0], view.landing.state);
  }
  const bare = viewFrom("the-uuid", { status: "in_progress:build", plan: PLAN, acceptanceCriteria: "1. The outcome." }, []);
  assert.deepEqual(finishedAtHead(bare), [], "and no checkpoint names no head at all");
});
