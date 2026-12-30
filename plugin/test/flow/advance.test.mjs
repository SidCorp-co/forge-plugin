/* Twenty-six transitions across three runs, every one a raw call that refused nothing (ISS-1,
   ISS-2, ISS-10). Each rule below is one of those refusals, and fails without the check behind it. */
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { neutralRoom, ranAsync, tempHome, typedPlan } from "../fixtures.mjs";
import { trackerFor } from "../fixtures/own-project.mjs";
import { repoRoot } from "../../src/git/repo-root.mjs";

process.env.XDG_CONFIG_HOME = tempHome("advance").path;
const { parse, render } = await import("../../src/flow/record/page.mjs");
const { PARKS } = await import("../../src/flow/machine.mjs");
const {
  CHECKS, LADDER, NO_NOTE, NO_VERIFICATION, PARK_STATUS, SIDE, atLeast, criteriaOf, deployedOwed, dispositionOf,
  holdsBack, judgedOwed, nextOf, personLooks, shapeGaps, viewFrom,
} = await import("../../src/flow/earned.mjs");
const { lookAhead, targetOf } = await import("../../src/flow/route.mjs");
const { releaseFrom } = await import("../../src/tracker/project-config.mjs");
const { USAGE, checkTarget, nextHeld } = await import("../../src/flow/advance.mjs");

const FORGE = new URL("../../bin/forge", import.meta.url).pathname;
const ask = (...argv) => spawnSync(FORGE, argv, { encoding: "utf8", cwd: neutralRoom(), env: process.env });

let clock = 0;
const at = () => `2026-09-02T10:${String((clock += 1)).padStart(2, "0")}:00.000Z`;
const comment = (body, extra = {}) => ({ createdAt: at(), authorId: "agent", body, ...extra });
const recorded = (kind, fields, status = null) => comment(render(kind, fields, status));
const mark = (note) => comment(`mark_merged target=base — ${note}`);

const CRITERIA = "1. The first outcome.\n2. The second outcome.";
/* Evidence is judged against what the issue really carries, so the fixture carries it. */
const ATTACHED = [{ name: "run.txt" }];
/* Every issue reaching `in_progress` here is built on a branch, that rung owing one: a fixture
   short of it would refuse each case below for the one thing none of them is about, and the case
   that is about it is entry-checks.test.mjs's. */
const BUILT = { sessionContext: { worklog: { branch: "iss-3-the-work" } } };
const view = (issue, comments = []) => viewFrom("the-uuid", { ...BUILT, ...issue }, comments);
const missing = (status, one) => CHECKS[status](one, "ISS-3").map((item) => item.what);
const commands = (status, one) => CHECKS[status](one, "ISS-3").map((item) => item.command);
const judging = (one) => judgedOwed(one, "ISS-3").map((item) => item.what);
const deploying = (one) => deployedOwed(one, "ISS-3").map((item) => item.what);
/* What a blocker that still holds is said to be short of: core's own two settled statuses. */
const UNSETTLED = "which core does not yet read as settled (its merge marked, awaiting_release or closed)";

test("the flow table names one next status, and a disposition sends the issue to dropped", () => {
  for (const [index, status] of LADDER.slice(0, -1).entries()) {
    assert.equal(nextOf(status, {}), LADDER[index + 1], status);
  }
  assert.equal(nextOf("awaiting_release", {}) ?? null, null, "the close is the release's, so nothing is next here");
  assert.equal(nextOf("closed", {}) ?? null, null, "closed is terminal");
  assert.equal(nextOf("dropped", {}) ?? null, null, "and so is dropped");
  const said = (finding) => view({}, [recorded("confirmation", { where: ["a.mjs"], is: "it is this", finding })]);
  assert.equal(nextOf("in_progress:plan", said("holds")), "approved");
  assert.equal(nextOf("in_progress:plan", said("obsolete")), "dropped", "the confirmation is the reason");
  assert.equal(dispositionOf(said("obsolete")), "obsolete");
  assert.equal(dispositionOf(said("holds")), null);
  assert.equal(dispositionOf({}), null);
  /* `dropped` has no entry check of its own, so the confirmation that names the disposition is the
     whole of what earns it, and a comment carrying the finding alone earns nothing. */
  const thin = view({}, [comment("## Confirmation\n\n- **Finding:** obsolete\n\n`forge-record: confirmation · contract 1`")]);
  assert.equal(dispositionOf(thin), null, "a confirmation that is not a whole payload disposes of nothing");
  assert.equal(nextOf("in_progress:plan", thin), "approved");
});

test("every park kind lands in one side status, and none is left without a home", () => {
  for (const kind of PARKS) {
    assert.ok(PARK_STATUS[kind], `park kind ${kind} reaches no status`);
    assert.ok([...SIDE, "dropped"].includes(PARK_STATUS[kind]), `${kind} -> ${PARK_STATUS[kind]}`);
  }
  assert.deepEqual(Object.keys(PARK_STATUS).filter((kind) => !PARKS.includes(kind)), [], "and none is invented");
});

test("a status outside the ladder ranks nowhere, whatever it reads like, and closed is past every place", () => {
  assert.ok(atLeast("in_progress:test", "in_progress:test") && atLeast("closed", "in_progress:test"));
  assert.ok(atLeast("closed", "awaiting_release"), "the close the release makes is past the rung it is made from");
  assert.ok(!atLeast("in_progress:build", "in_progress:test"));
  assert.ok(!atLeast("dropped", "in_progress:test"), "nothing landed, so nothing is past it");
  assert.ok(!atLeast("on_hold", "in_progress:test"));
  assert.ok(!atLeast("developed", "in_progress:test"), "a name core retired ranks nowhere either");
  assert.ok(!atLeast("", "open"), "an absent status ranks nowhere");
});

test("the criteria field is read off its numbered lines, and unnumbered prose is no criteria", () => {
  assert.deepEqual(criteriaOf({ acceptanceCriteria: CRITERIA }).map((one) => one.number), [1, 2]);
  assert.deepEqual(criteriaOf({ acceptanceCriteria: "the suite passes" }), [], "not a throw: a shortfall");
  assert.deepEqual(criteriaOf({}), []);
});

const PLAN = typedPlan();
const NO_DECISION = "no decision record: each reading decided with its assumption and undo, or an explicit none";

test("in_progress:plan needs a confirmation, and approved the decision record beside the plan", () => {
  assert.deepEqual(missing("in_progress:plan", view({})), ["no confirmation: what the issue is in the code's own terms, where you looked, and the finding"]);
  assert.match(commands("in_progress:plan", view({}))[0], /^forge record confirmation ISS-3 --is/u);
  const confirmed = view({}, [recorded("confirmation", { where: ["a.mjs"], is: "it holds", finding: "holds" })]);
  assert.deepEqual(missing("in_progress:plan", confirmed), []);
  /* The decision is owed at the rung the plan is owed at, and is asked for ahead of it: a run
     holding neither is told the order it writes them in (ISS-1066). */
  assert.match(commands("approved", confirmed)[0], /^forge record decision ISS-3 --decision/u);
  assert.deepEqual(missing("approved", view({ plan: PLAN, acceptanceCriteria: CRITERIA })), [NO_DECISION],
    "a plan and criteria with no reading behind them earn nothing");
  const decided = [recorded("decision", { decision: [], none: "none found" })];
  assert.deepEqual(missing("approved", view({ plan: PLAN, acceptanceCriteria: CRITERIA }, decided)), [],
    "and an explicit none is the record, as it was at the rung that went");
});

test("in_progress:build waits for every blocker core reads as settled, and for no measurement of the tree", () => {
  const blocked = (otherStatus) => ({
    relations: { blockedBy: [{ otherDisplayId: "ISS-4", otherStatus, kind: "blocks", gatesDispatch: true }] },
  });
  const said = CHECKS["in_progress:build"](view(blocked("open")), "ISS-3");
  assert.deepEqual(said.map((one) => one.what), [
    `ISS-4 gates this by a blocks edge and is open, ${UNSETTLED}`,
  ]);
  assert.equal(said[0].command, "forge advance ISS-4");
  assert.deepEqual(missing("in_progress:build", view(blocked("closed"))), []);
  assert.deepEqual(missing("in_progress:build", view(blocked("awaiting_release"))), []);
  assert.deepEqual(missing("in_progress:build", view(blocked("in_progress"))), [`ISS-4 gates this by a blocks edge and is in_progress, ${UNSETTLED}`],
    "a blocker still being built, judged or released holds this back");
});

/* The tracker puts a mention and an ordering constraint in the one list and carries the difference
   on each edge, as `kind` and as its own answer about dispatch. The check read neither and refused
   a transition on a *relates* edge in two runs (ISS-19). */
test("only an edge that gates dispatch holds a status back, and the refusal names the kind", () => {
  const edged = (...blockedBy) => view({ relations: { blockedBy } });
  const relates = { otherDisplayId: "ISS-18", otherStatus: "open", kind: "relates", gatesDispatch: false };
  const blocks = { otherDisplayId: "ISS-33", otherStatus: "open", kind: "blocks", gatesDispatch: true };
  assert.deepEqual(missing("in_progress:build", edged(relates)), [], "a relates edge is a mention and orders nothing");
  assert.deepEqual(missing("in_progress:build", edged(blocks)),
    [`ISS-33 gates this by a blocks edge and is open, ${UNSETTLED}`]);
  assert.equal(missing("in_progress:build", edged(relates, blocks)).length, 1, "and the two are told apart in one list");
  assert.deepEqual(missing("in_progress:build", edged({ ...blocks, gatesDispatch: false })), [],
    "the tracker's answer about the edge decides, not the word written on it");
  assert.deepEqual(missing("in_progress:build", edged({ ...blocks, otherStatus: "closed" })), [],
    "and the blocker's status stays a second test beside that answer");
});

/* `gatesDispatch` is the tracker's own field and `kind` the fallback where it sent none; an edge
   carrying neither did not come from the tracker, which sends both on every edge. */
test("an edge the tracker sent no answer for falls back to its kind, and one with no kind gates nothing", () => {
  const edged = (edge) => view({ relations: { blockedBy: [edge] } });
  const bare = { otherDisplayId: "ISS-9", otherStatus: "open" };
  assert.deepEqual(missing("in_progress:build", edged({ ...bare, kind: "blocks" })),
    [`ISS-9 gates this by a blocks edge and is open, ${UNSETTLED}`]);
  assert.deepEqual(missing("in_progress:build", edged({ ...bare, kind: "relates" })), []);
  assert.deepEqual(missing("in_progress:build", edged(bare)), []);
  assert.deepEqual(missing("in_progress:build", edged({ ...bare, gatesDispatch: true })),
    [`ISS-9 gates this by an edge whose kind the tracker did not name and is open, ${UNSETTLED}`],
    "the answer is the answer, and the line says the kind is missing rather than inventing one");
  assert.ok(holdsBack({ kind: "blocks", otherStatus: "open" }), "the kind answers where the field does not");
  assert.ok(!holdsBack({ kind: "relates", otherStatus: "open" }));
  assert.ok(!holdsBack({ otherStatus: "open" }));
  assert.ok(!holdsBack({ kind: "duplicates", otherStatus: "open" }),
    "and a kind this CLI has no row for gates nothing, the fallback being the table's and not a guess here");
  assert.ok(!holdsBack({ kind: "blocks", otherStatus: "awaiting_release", gatesDispatch: true }),
    "and the one answer the screen reads is the one the check acted on, floor included");
});

/* The lift of a blocked park asks the same function the entry check does, so one filter answers
   both and a mention cannot hold a parked issue either — nor lift it: a park whose only entry is a
   mention reads no edge at all, and owes the answer an edgeless park does (ISS-2675). */
test("a blocked park is lifted by the same filter the entry check reads", () => {
  const parked = (edge) => targetOf(
    view({ status: "on_hold", relations: { blockedBy: [edge] } },
      [recorded("park", { kind: "blocked", why: "ISS-33 first", evidence: [] }, "approved")]),
    "ISS-3",
  );
  const mentioned = parked({ otherDisplayId: "ISS-18", otherStatus: "open", kind: "relates", gatesDispatch: false });
  assert.equal(mentioned.next, "approved");
  assert.equal(mentioned.missing.length, 1, "a mention lifts nothing, so the park still owes its answer");
  assert.doesNotMatch(mentioned.missing[0].what, /ISS-18/u, "and a mention never holds it either");
  assert.match(mentioned.missing[0].command, /^forge record answer ISS-3 /u);
  const ordered = parked({ otherDisplayId: "ISS-33", otherStatus: "open", kind: "blocks", gatesDispatch: true });
  assert.match(ordered.missing[0].what, /^ISS-33 gates this by a blocks edge/u);
});

test("a jump past where the triage routes is refused, and a side status names the park", () => {
  const held = { issue: { status: "reopen" } };
  assert.equal(checkTarget(undefined, "in_progress:test", held, "ISS-3"), undefined, "no target named is no jump");
  assert.equal(checkTarget("in_progress:test", "in_progress:test", held, "ISS-3"), undefined);
  assert.equal(checkTarget("in_progress", "in_progress:test", held, "ISS-3"), undefined, "the status a place is held at names it");
  assert.throws(() => checkTarget("awaiting_release", "in_progress:test", held, "ISS-3"),
    /is reopen and in_progress:test is next, not awaiting_release/u);
  assert.throws(() => checkTarget("on_hold", "in_progress:test", held, "ISS-3"), /is a side status, which a park reaches/u);
  assert.throws(() => checkTarget("developed", "in_progress:test", held, "ISS-3"),
    /developed is no status core holds \(ISSUE_STATUS_LEGACY\): in_progress:test is the place that took it over/u);
});

/* A result nobody with a stake in it looked at is what a reopen is usually made of, and the plan's
   screen line was the only thing that asked for that look. */
test("a user-facing outcome owes a person's look, and --owed says so first", () => {
  const looking = "Screen change: no.\nSchema coupling: no.\nUser-facing outcome: yes.";
  const shipped = {
    status: "awaiting_release", plan: looking, acceptanceCriteria: CRITERIA,
    attachments: ATTACHED, releaseNotes: { section: "Fixed", title: "It works again" },
  };
  const ready = [recorded("verification", { where: "the installed plugin", commit: "43b811e", evidence: ["run.txt"] })];
  assert.deepEqual(deploying(view(shipped, ready)), [
    "the plan declares a user-facing outcome, and no person has answered since it was parked for review",
  ]);
  assert.equal(personLooks({ look: "yes", screen: "no" }), "a user-facing outcome");
  assert.equal(personLooks({ look: null, screen: "yes" }), "a screen change");
  assert.equal(personLooks({ look: "no", screen: "no" }), null, "and a plan declaring neither owes nobody");
  const ahead = lookAhead(view({ ...shipped, status: "in_progress:test" }, []), "ISS-3");
  assert.match(ahead, /^Ahead: the release that moves this issue to awaiting_release owes a person's look first, because the plan declares a user-facing outcome/u);
  assert.match(ahead, /--park code-review/u,
    "the kind a change with no screen is asked for, which is the one it can answer (ISS-1694)");
  assert.equal(lookAhead(view({ ...shipped, plan: PLAN }, []), "ISS-3"), null, "a plan declaring neither says nothing ahead");
  assert.equal(lookAhead(view({ ...shipped, status: "awaiting_release" }, []), "ISS-3"), null, "and past it there is nothing ahead");
});

/* The park is the project's to keep or to waive, and its own config is the answer: two branches
   that differ make the rung's branch staging, one automatic production deploy releases without a person,
   and anything unread stays as it was (ISS-90). */
test("the project's release policy decides whether a user-facing outcome parks", () => {
  const looking = "Screen change: no.\nSchema coupling: no.\nUser-facing outcome: yes.";
  const shipped = {
    status: "awaiting_release", plan: looking, acceptanceCriteria: CRITERIA,
    attachments: ATTACHED, releaseNotes: { section: "Fixed", title: "It works again" },
  };
  const ready = [recorded("verification", { where: "the installed plugin", commit: "43b811e", evidence: ["run.txt"] })];
  const asked = "the plan declares a user-facing outcome, and no person has answered since it was parked for review";
  const policy = (releaseModel, autoProdDeploy, over = {}) => releaseFrom({
    baseBranch: "master", releaseModel, ...over, pipelineConfig: { autoProdDeploy },
  });
  const seen = (release) => deployedOwed(viewFrom("the-uuid", shipped, ready, null, release), "ISS-3").map((one) => one.what);
  assert.deepEqual(seen(policy("publish", false)), [asked], "a publication a person makes is shown to them first");
  assert.deepEqual(seen(null), [asked], "and so is a config that did not answer");
  assert.deepEqual(seen(policy(undefined, true)), [asked], "a project that declared no model is unread, and the strict reading stands");
  assert.deepEqual(seen(policy("promote", true)), [asked], "so is a promoting model with no branch to promote to");
  assert.deepEqual(seen(policy("publish", true)), [], "the same record earns the rung where the project publishes for itself");
  assert.deepEqual(seen(policy("promote", false, { liveBranch: "live" })), [], "and where the promotion is itself the act a person takes");
  assert.deepEqual(seen(policy("none", false)), [], "and where the project declares no release step at all");
  const ahead = (release) => lookAhead(viewFrom("the-uuid", { ...shipped, status: "in_progress:test" }, [], null, release), "ISS-3");
  assert.match(ahead(policy("publish", false)), /^Ahead: the release that moves this issue to awaiting_release owes a person's look/u);
  assert.equal(ahead(policy("publish", true)), null, "and the warning three statuses earlier reads the same answer");
});

test("a screen change owes a person's answer before awaiting_release", () => {
  const shipped = { releaseNotes: { section: "Skip" }, plan: "Screen change: yes. Schema coupling: no." };
  const verified = [recorded("verification", { where: "staging", commit: "c8c3550", evidence: ["c8c3550"] })];
  const owed = ["the plan declares a screen change, and no person has answered since it was parked for review"];
  assert.deepEqual(deploying(view(shipped, verified)), owed);
  const person = () => comment("looks right to me", { authorId: "a-person" });
  const runner = () => comment("job done", { authorId: "a-person", authorDeviceId: "a-device" });
  assert.deepEqual(deploying(view(shipped, [...verified, person()])), owed,
    "a person who spoke before the review was asked for reviewed something else");
  const asked = recorded("park", { kind: "screen-review", why: "the new column", evidence: ["c8c3550"] }, "awaiting_release");
  assert.deepEqual(deploying(view(shipped, [...verified, asked])), owed, "asked and unanswered");
  assert.deepEqual(deploying(view(shipped, [...verified, asked, runner()])), owed,
    "a device token cannot answer its own park — that is the whole guarantee left after is_ai went");
  assert.deepEqual(deploying(view(shipped, [...verified, asked, person()])), []);
});

test("the deploying half needs a verification and a release note", () => {
  assert.deepEqual(deploying(view({})), [
    NO_VERIFICATION,
    NO_NOTE,
  ]);
  const verified = [recorded("verification", { where: "the cache copy", commit: "c8c3550", evidence: ["run.txt"] })];
  const shipped = { releaseNotes: { section: "Skip" }, attachments: ATTACHED };
  assert.deepEqual(deploying(view(shipped, verified)), []);
  assert.deepEqual(deploying(view({ ...shipped, attachments: [] }, verified)),
    ["the verification on the record is not a whole payload: it lacks --evidence `run.txt`, which is no attachment here, no URL and no commit"],
    "a record read back cites what the issue carries, or it cites nothing");
  assert.deepEqual(missing("dropped", view({})), [], "the confirmation that dropped it is the reason");
});

/* The write refuses a commit that is not one and a criterion that is not a number, and this reads
   records the write never saw: a comment through an unhooked client, or a hand. */
test("a record read back is measured by the write's own rules, and a future contract by none it has", () => {
  const tagged = (body) => view({ attachments: ATTACHED }, [comment(body)]);
  const junk = tagged("## Verdict\n\n- **Criterion:** 1\n- **Verdict:** pass\n- **Commit:** c8c3550junk\n- **Evidence:** run.txt\n\n`forge-record: verdict · contract 1`");
  assert.deepEqual(shapeGaps("verdict", parse(junk.comments[0].body), ["run.txt"]), ["--commit `c8c3550junk`, which is no commit"]);
  const unnumbered = tagged("## Verdict\n\n- **Criterion:** the first outcome\n- **Verdict:** pass\n- **Commit:** 43b811e\n- **Evidence:** run.txt\n\n`forge-record: verdict · contract 1`");
  assert.match(shapeGaps("verdict", parse(unnumbered.comments[0].body), ["run.txt"]).join(" "), /which opens with no number/u);
  const ahead = tagged("## Confirmation\n\n- **What it is:** it is this\n- **Where looked:** a.mjs\n- **Finding:** holds\n\n`forge-record: confirmation · contract 9`");
  assert.match(missing("in_progress:plan", ahead)[0], /a contract 9 record, and this build reads contract 1: `claude plugin update` then restart the session/u);
  /* The stamp is read off the issue at the write and is no flag, so a copy of the shape can carry
     every flag and still not be a park: nothing on it says which status it left. */
  const unstamped = view({ status: "needs_info", attachments: ATTACHED }, [
    comment("## Park\n\n- **Kind:** screen-review\n- **Why:** look at it\n\n`forge-record: park · contract 1`"),
  ]);
  assert.match(shapeGaps("park", parse(unstamped.comments[0].body), []).join(" "), /its Status left stamp/u);
  assert.throws(() => targetOf(unstamped, "ISS-3"), /no park record/u, "and it resumes nothing");
});

test("a comment carrying the tag and little else is no payload", () => {
  const stamped = { mergedAt: "2026-09-02T13:49:51.777Z" };
  const landed = mark("merged to master at c8c3550");
  const bare = comment("## Code review\n\n- **Outcome:** approved\n\n`forge-record: review · contract 1`");
  assert.deepEqual(missing("in_progress:test", view(stamped, [landed, bare])),
    ["the review on the record is not a whole payload: it lacks --reviewer, --commit, or --landing where the issue lands outside git"]);
  const odd = comment("## Code review\n\n- **Reviewer:** me\n- **Head judged:** c8c3550\n"
    + "- **Outcome:** looks fine\n\n`forge-record: review · contract 1`");
  assert.deepEqual(missing("in_progress:test", view(stamped, [landed, odd])),
    ["the review on the record is not a whole payload: it lacks --outcome"], "a value off the list is no value");
  const issue = { acceptanceCriteria: CRITERIA, attachments: ATTACHED, ...stamped };
  const noEvidence = recorded("verdict", { criterion: "1 — text", verdict: "pass", commit: "c8c3550", evidence: [] });
  assert.deepEqual(judging(view(issue, [landed, noEvidence])), [
    "criterion 2 has no verdict",
    "the verdict on criterion 1 lacks --evidence (repeatable): a verdict with none is refused",
  ]);
  assert.equal(dispositionOf(view({}, [recorded("confirmation", { where: ["a"], is: "b", finding: "maybe" })])), null,
    "a finding off the list is no payload, and disposes of nothing");
});

/* The write refuses a blank citation now, and a verdict written before it did is still read back
   by the gate, which stays the check on every record a hand or an older copy left (ISS-196). */
test("a verdict already on the record citing an empty value is still owed at the gate", () => {
  const issue = { acceptanceCriteria: "1. The first outcome.", attachments: ATTACHED, mergedAt: "2026-09-02T13:49:51.777Z" };
  const blankCited = recorded("verdict", { criterion: "1 — text", verdict: "pass", commit: "c8c3550", evidence: ["run.txt", ""] });
  assert.deepEqual(judging(view(issue, [mark("merged to master at c8c3550"), blankCited])), [
    "the verdict on criterion 1 lacks --evidence ``, which is no attachment here, no URL and no commit",
  ]);
});

/* The park record is written before the reply that answers it, and the fixture clock says so:
   a reply that predates the park answered something else. */
test("a parked issue resumes where its park record says it left, once somebody answers", () => {
  /* A park for a reviewer names what to look at, and the read-back holds it to that the way the
     write does: the shape's own rule, so a hand's copy cannot skip it. */
  const asked = (kind, left) => recorded("park", { kind, why: "asked", evidence: ["https://example.test/shot.png"] }, left);
  /* The tracker announces the move, and a park is written on either side of that announcement — the
     order changed at ISS-1633 — so a fixture for a status it announces writes the two in an order
     the pairing has to read back. It names the status it moved from, never the place inside it. */
  const moved = (from, said = "⏸ **Waiting on a human decision**") => comment(`${said} — moved from \`${from}\``);
  const at = (status, comments, issue = {}) => targetOf(view({ status, ...issue }, comments), "ISS-3");
  assert.throws(() => at("needs_info", []), /no park record/u);
  assert.throws(() => at("needs_info", [moved("awaiting_release"), asked("code-review", "nowhere")]),
    /names `nowhere` as the status it left/u);

  const asking = [asked("question", "in_progress:plan"), moved("in_progress", "❓ **Needs info**")];
  const unanswered = at("needs_info", asking);
  assert.deepEqual({ next: unanswered.next, resumed: unanswered.resumed }, { next: "in_progress:plan", resumed: true });
  assert.match(unanswered.missing[0].what, /kind question and nobody has answered it/u);
  /* The write that supplies the item, and not the transition that skips the criterion the item is:
     an answer is what earns the resume, and a raw transition writes the status over an unanswered
     park and leaves the lease's next line as the park set it (ISS-131). */
  assert.match(unanswered.missing[0].command, /^forge record answer ISS-3 --from "<who answered>" --quoted /u);
  assert.doesNotMatch(unanswered.missing[0].command, /forge comment/u,
    "a comment on the parker's own credential is the remedy that cannot clear it (ISS-198)");
  assert.doesNotMatch(unanswered.missing[0].command, /"action":"transition"/u);
  assert.deepEqual(at("needs_info", [...asking, comment("the answer", { authorId: "the-reporter" })]).missing, []);
  assert.equal(at("needs_info", [...asking, comment("still mine", { authorId: "agent" })]).missing.length, 1,
    "the author of the question cannot answer it");
  const relayed = recorded("answer", { from: "the reporter, in the room", quoted: "the first reading" });
  assert.deepEqual(at("needs_info", [...asking, relayed]).missing, [],
    "their answer carried onto the record on the parker's own credential resumes it");
  const older = { ...relayed, createdAt: "2026-09-01T00:00:00.000Z" };
  assert.equal(at("needs_info", [older, ...asking]).missing.length, 1, "an answer older than the park answers another one");

  const paused = at("on_hold", [asked("paused", "in_progress:build")]);
  assert.equal(paused.next, "in_progress:build");
  assert.match(paused.missing[0].what, /kind paused, which a person lifts/u);
  const blocked = (otherStatus) => at("on_hold", [asked("blocked", "approved")],
    { relations: { blockedBy: [{ otherDisplayId: "ISS-4", otherStatus, kind: "blocks", gatesDispatch: true }] } });
  assert.match(blocked("open").missing[0].what, /^ISS-4 gates this by a blocks edge/u);
  assert.deepEqual(blocked("awaiting_release").missing, [], "the next run picks up a blocked issue itself");
  assert.equal(blocked("awaiting_release").next, "approved");

  /* The park that put the issue where it is, and not the last one written: a side status set from
     outside, with an older park of another kind behind it, would resume by that park's policy. */
  const stale = at("needs_info", [asked("paused", "in_progress:build"), moved("awaiting_release", "❓ **Needs info**"),
    asked("screen-review", "awaiting_release")]);
  assert.equal(stale.next, "awaiting_release", "the screen-review park is the one that lands in needs_info");
  /* The tracker announced the same landing under the name it retired (`waiting`, ISS-1633), and an
     announcement written then pairs as one written now; a kind landing anywhere else resumes nothing. */
  assert.equal(at("needs_info", [moved("awaiting_release"), asked("screen-review", "awaiting_release")]).next,
    "awaiting_release", "the screen-review park is the one that landed here, under the announcement's older words");
  assert.throws(() => at("needs_info", [moved("in_progress"), asked("paused", "in_progress:build")]), /no park record/u,
    "and a park of a kind that lands elsewhere resumes nothing");
});

/* The one piece of run state ISS-32's run lost was which codex round it was in, and --owed is
   where a resuming run asks. Read from the field, because nothing else survives the run. */
test("--owed reads the line the last write left, and an issue without one offers none", () => {
  const leased = (extra) => ({ sessionContext: { lease: { holder: "a-run", renewedAt: at(), minutes: 30, ...extra } } });
  assert.equal(nextHeld(view(leased({ next: "recheck the four files" }))), "recheck the four files");
  assert.equal(nextHeld(view(leased({}))), null, "a holder that left no line offers none");
  assert.equal(nextHeld(view({})), null, "and an issue nobody claimed offers none either");
});

/* Asserted on the refusal rather than on the exit code: under a config directory with no endpoint
   every one of these exits 1 anyway, so a status alone would pass with the rule taken out. An empty
   value is a request to clear the line and is falsy, which is how it got past two of them. */
test("a --next the form cannot take is refused by name, empty or not", () => {
  for (const [argv, said] of [
    [["advance", "ISS-3", "--owed", "--next", "a write on a verb that moves nothing"], /--owed moves nothing/u],
    [["advance", "ISS-3", "--owed", "--next", ""], /--owed moves nothing/u],
    [["advance", "ISS-3", "--park", "blocked", "--why", "w", "--next", "said in --why"], /a park says what it waits for/u],
    [["advance", "ISS-3", "--drop", "--why", "w", "--next", ""], /a park says what it waits for/u],
    [["advance", "ISS-3", "--next", "one\ntwo"], /--next takes one line/u],
  ]) {
    const run = ask(...argv);
    assert.equal(run.status, 1, argv.join(" "));
    assert.match(run.stderr, said, `${argv.join(" ")} answered: ${run.stderr}`);
    assert.equal(run.stdout, "", `${argv.join(" ")} answered on stdout`);
  }
});

/* A refusal carries the one command that clears it, so the command has to survive being pasted: an
   apostrophe inside a single-quoted argument ends the quote and the paste is a syntax error. */
test("every command an entry check prints can be pasted into a shell as it stands", () => {
  const quoted = /'([^']*)'/gu;
  for (const status of Object.keys(CHECKS)) {
    for (const item of CHECKS[status](view({}), "ISS-3")) {
      const spans = [...item.command.matchAll(quoted)].map((one) => one[1]);
      const rest = item.command.replace(quoted, "");
      assert.equal(rest.includes("'"), false, `${status}: an unbalanced quote in ${item.command}`);
      for (const span of spans) assert.equal(span.includes("'"), false, `${status}: ${span}`);
    }
  }
});

/* A row per status was in this text and in the contract both, and the copy here was what a caller
   read: the help now names the flags it takes and sends the rule to its one home (ISS-700). */
test("`-h` names its flags and sends each status's rule to the contract, asking the tracker nothing", () => {
  const run = ask("advance", "-h");
  assert.equal(run.status, 0, run.stderr);
  assert.ok(run.stdout.includes("Usage: forge advance"), run.stdout);
  assert.match(USAGE, /`forge guide contract <status>`/u, "where what a status is earned by is written");
  for (const status of [...LADDER.slice(1), "dropped"]) {
    assert.doesNotMatch(USAGE, new RegExp(`^  ${status}\\s`, "mu"), `${status} has no second row here`);
  }
  assert.match(USAGE, /^  --next <line>/mu, "the line the status it enters starts on is a flag");
  assert.equal(run.stderr, "", "and nothing is fetched to answer it");
});

test("a flag with no form to belong to is refused, never dropped", () => {
  for (const argv of [
    ["advance", "ISS-3", "--nope", "x"],
    ["advance", "ISS-3", "--why", "no form"],
    ["advance", "ISS-3", "--evidence", "run.txt"],
    ["advance", "ISS-3", "--park", "blocked", "--why", "w", "--owed"],
    ["advance", "ISS-3", "--park", "blocked", "--drop", "--why", "w"],
    ["advance", "ISS-3", "--park", "blocked"],
    ["advance", "--owed"],
  ]) {
    const run = ask(...argv);
    assert.equal(run.status, 1, `${argv.join(" ")} was accepted: ${run.stdout}`);
    assert.equal(run.stdout, "", `${argv.join(" ")} answered on stdout: ${run.stdout}`);
  }
  assert.ok(ask("advance").stdout.includes("Usage: forge advance"), "no argument is a question");
});

/* The report the checks above are read out as: spawned against a tracker, because `--owed` reads
   the record before it says anything, and a run learns the path from the same verb and the same
   record it learns the shortfall from. */
const OPEN = {
  documentId: "light-uuid",
  issueId: "ISS-90",
  status: "open",
  title: "the fix that rides the light path",
  description: "`forge issue` should take the `data.relations` route.\n\nSize: fix.\n",
};
const EARNS = { ...OPEN, documentId: "earning-uuid", issueId: "ISS-92", description: "no mark here" };
/* Judged and deployed but for the person: what the project's own config decides is whether that
   person is owed, and an issue declaring neither line must not cost the call that asks (ISS-90).
   At the judging rung, which is where the person's look is the next rung's to ask for (ISS-1065). */
const passed = () => recorded("verdict", { criterion: "1 — The first outcome.", verdict: "pass", commit: "43b811e", evidence: ["43b811e"] });
const LOOKING = {
  documentId: "looking-uuid",
  issueId: "ISS-93",
  status: "in_progress",
  workState: { step: "release" },
  title: "the change a person may have to look at",
  description: "no mark here",
  plan: "Screen change: no.\nSchema coupling: no.\nUser-facing outcome: yes.",
  acceptanceCriteria: "1. The first outcome.", releaseNotes: { section: "Fixed", title: "It works again", userFacing: "it works" },
};
const QUIET = { ...LOOKING, documentId: "quiet-uuid", issueId: "ISS-94", plan: "Screen change: no.\nSchema coupling: no.\nUser-facing outcome: no." };
/* Landed at one sha and verified at another: the shape of a run that opened the app, saw the build
   before its own and recorded a pass against it (ISS-393). */
const HEADS = "reviewed head 08ca795; judged head 08ca795; landing moved nothing; landing wrote nothing";
const STALE = { ...QUIET, documentId: "stale-uuid", issueId: "ISS-96", mergedAt: "2026-09-03T09:00:00.000Z" };
/* At `approved` and marked merged: the only status from which the merged-mark refusal is the one
   that can fire, since a status past the build is refused a drop before the mark is read. */
const LANDED = {
  ...OPEN,
  documentId: "landed-uuid",
  issueId: "ISS-95",
  status: "approved",
  description: "no mark here",
  mergedAt: "2026-09-03T09:00:00.000Z",
};
/* A `fix`, so the count has an allowance to be printed beside (ISS-1090). */
const READING = { ...OPEN, documentId: "reading-uuid", issueId: "ISS-97", description: "no mark here", complexity: "s" };
const state = {
  calls: [],
  config: { baseBranch: "master", releaseModel: "publish", pipelineConfig: { autoProdDeploy: false } },
  issues: [OPEN, { ...OPEN, documentId: "heavy-uuid", issueId: "ISS-91", description: "no mark here" },
    EARNS, LOOKING, QUIET, LANDED, STALE, READING],
  comments: {
    "earning-uuid": [recorded("confirmation", { where: ["a.mjs"], is: "it holds", finding: "holds" })],
    "looking-uuid": [passed(), recorded("verification", { where: "the installed plugin", commit: "43b811e", evidence: ["https://ci.example.test/9"] })],
    "quiet-uuid": [passed(), recorded("verification", { where: "the installed plugin", commit: "43b811e", evidence: ["https://ci.example.test/9"] })],
    "stale-uuid": [comment(`mark_merged target=base — merged to master at 08ca795; ${HEADS}`),
      recorded("verification", { where: "https://app.example.test", commit: "eee109e", evidence: ["https://ci.example.test/8"] })],
  },
  answer: { forge_config: () => ({ config: state.config }) },
};
const { tracker, env: ENV } = await trackerFor(state);
test.after(() => tracker.close());
const owed = (reference) => ranAsync(FORGE, ["advance", reference, "--owed"], ENV);

test("the project's config is asked once the plan declares a person, and never before", async () => {
  const asked = () => state.calls.filter((one) => one.name === "forge_config").length;
  const quiet = asked();
  const early = await owed("ISS-92");
  assert.match(early.stdout, /in_progress:plan is next and the record earns it/u, "a plan declaring neither owes no person");
  assert.equal(asked(), quiet, "and a status with no release ahead of it pays no round to hear what the project would have said");
  const nobody = await owed("ISS-94");
  assert.match(nobody.stdout, /awaiting_release is next, and only a release moves it there: the record is whole for it/u,
    "a plan declaring neither parks for nobody, as it did before the answer was read");
  assert.ok(asked() > quiet, "and the answer is read anyway, awaiting_release being the status it would enter");
  const parked = await owed("ISS-93");
  assert.match(parked.stdout, /no person has answered since it was parked for review/u,
    "one branch and no automatic production deploy is the park as it always was");
  state.config = { ...state.config, pipelineConfig: { autoProdDeploy: true } };
  const ships = await owed("ISS-93");
  assert.match(ships.stdout, /awaiting_release is next, and only a release moves it there: the record is whole for it/u,
    "and the same record is whole for it where the project releases production itself");
});

/* The verb, not the check: what a run typing the advance actually gets back (ISS-393). The config
   is left deploying its own production by the test above, which is the population this is about. */
test("a project that deploys on its own reads, at the rung below the release, a verification not of what landed", async () => {
  const run = await ranAsync(FORGE, ["advance", "ISS-96"], ENV);
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /only a release moves an issue to `awaiting_release`: core refuses the move by hand AWAITING_RELEASE_BY_RELEASE_ONLY, so nothing was sent/u,
    "the move itself is the release's, refused before anything is sent");
  assert.match(run.stdout, /eee109e is running and the merged mark says this change landed at 08ca795/u);
  assert.match(run.stdout, /build log and never/u);
  assert.match(run.stdout, /forge record verification ISS-96 .*--contains 08ca795/u);
});

test("--owed ends by naming the contract's part for the status it would enter, on both answers", async () => {
  const short = await owed("ISS-91");
  assert.match(short.stdout, /no confirmation/u, "the shortfall first");
  const earns = await owed("ISS-92");
  assert.match(earns.stdout, /in_progress:plan is next and the record earns it/u, "and the same line where nothing is owed");
  for (const run of [short, earns]) {
    const last = run.stdout.trim().split("\n").at(-1);
    assert.match(last, /^Contract, the in_progress:plan stage — reads the confirmation and the code behind it/u, run.stdout);
    assert.match(last, /`forge guide contract in_progress:plan` \(\d+ characters\)/u);
    assert.equal(run.stdout.includes("| Scenario | Writes | Goes to |"), false, "and none of the part with it");
  }
});

test("--owed on an issue holding no complexity reports it as the top rung, dropping nothing", async () => {
  const run = await owed("ISS-91");
  assert.match(run.stdout, /holds no complexity on the tracker, so it is a `feature`/u);
  assert.match(run.stdout, /a feature owes the whole set/u, "and says so, rather than saying nothing");
  assert.doesNotMatch(run.stdout, /Two routes up/u, "the top rung has none, so none is offered");
  assert.match(run.stdout, /no confirmation/u);
});

/* `park()` refuses a drop twice and both refusals say "dropped means no code landed": one on a
   status past `developed`, one on the merged mark. A fixture carrying both proves only the first
   and stays green with the mark's check gone, so this one sits where only the mark can refuse. */
test("a drop is refused once the merged mark is set, and it is the mark that refuses", async () => {
  const drop = (reference) =>
    ranAsync(FORGE, ["advance", reference, "--drop", "--why", "it should not have been built"], ENV);
  const swap = (extra) => {
    state.issues = state.issues.map((one) => (one.documentId === LANDED.documentId ? { ...LANDED, ...extra } : one));
  };
  const moves = () => state.calls.filter((one) => one.args.action === "transition").length;
  const before = moves();
  const refused = await drop("ISS-95");
  assert.equal(refused.status, 1, `${refused.stdout}${refused.stderr}`);
  assert.match(refused.stderr, /was marked merged at 2026-09-03T09:00:00\.000Z/u, "the mark's refusal, not the status one");
  assert.match(refused.stderr, /forge record merged ISS-95 --undo/u, "and it carries the verb that clears the mark");
  assert.equal(moves(), before, "a refused drop moves nothing");
  swap({ mergedAt: null });
  const unmarked = await drop("ISS-95");
  assert.doesNotMatch(unmarked.stderr, /dropped means no code landed/u, "with no mark, nothing says the change landed");
  swap({ status: "awaiting_release" });
  const late = await drop("ISS-95");
  assert.match(late.stderr, /is awaiting_release, and dropped means no code landed/u, "past developed the status refuses first");
  assert.doesNotMatch(late.stderr, /was marked merged at/u, "so a case keyed on the mark cannot pass on the status");
  swap({});
});

/* The count is read off the consult log in the home the verb runs under, for the repository it
   stands in, so a run learns what it has spent from the same call that says what it owes. */
test("--owed prints the issue's whole-set reads beside what its rung allows", async () => {
  /* The log's root is the repository the spawned verb stands in, which is `ranAsync`'s default room. */
  const root = repoRoot(neutralRoom());
  const read = (head, id) => JSON.stringify({
    kind: "consult", id, ok: true, root, at: id, files: ["a.mjs"], sent: [{ rel: "a.mjs", chars: 9, clipped: false }],
    send: "bodies", head, issues: ["ISS-97"], reply: "CODEX: 0 findings",
  });
  mkdirSync(join(ENV.XDG_CONFIG_HOME, "forge"), { recursive: true });
  writeFileSync(join(ENV.XDG_CONFIG_HOME, "forge", "codex-log.jsonl"),
    `${[read("aaaaaaa", "1"), read("bbbbbbb", "2"), read("bbbbbbb", "3")].join("\n")}\n`);
  const run = await owed("ISS-97");
  assert.match(run.stdout, /Whole-set reads of ISS-97 in this repository, off the consult log: 3, and the 1 a `fix` allows\. That is past the allowance/u, run.stdout);
  assert.match(run.stdout, /\n {2}aaaaaaa {2}first\n {2}bbbbbbb {2}recheck — [^\n]*\n {2}bbbbbbb {2}repeat — /u);
  const none = await owed("ISS-92");
  assert.match(none.stdout, /Whole-set reads of ISS-92 in this repository, off the consult log: none yet, and a `feature` states no allowance\./u);
});
