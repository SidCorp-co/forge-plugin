/* `plan`, `criteria` and `note`: every refusal each can earn, and the field and the value each asks
   the writer for. Together because one update carries all three — a cap is measured on what the
   transport is about to send, so a call holding two of them is capped once or the first lands before
   the second is judged — and apart from `record.mjs` because that file stands at its line limit.
   docs/cli/record-the-rung.md. */
import { refuse } from "../../refusal.mjs";
import { citationsChecked, criteriaChecked } from "../../spec/checked.mjs";
import { DECLARATIONS, DECLARING, SECTIONS, WITNESSED, looksTo, unwrap, declarationLine, declarationsMissing, declaredAs, planDeclaresOnly, planFlags, planSections, planSteps, planTyped, sectionOwedBy, sectionsOwed, stepsUncited, witnessedAnswers, witnessedOn } from "../machine.mjs";
import { compoundCriteria } from "../../prose.mjs";
import { FEATURE, LIGHTER, lightens, rungClaimed } from "../../ladder.mjs";
import { flowPinned, requiresOf, screensHere } from "../../guides/flow.mjs";
import { projectFileHere, translateTo } from "../../resolve/settings.mjs";
import { escaped } from "../../markdown.mjs";
import { declaredCommands } from "../../stats/corpus/declared.mjs";
import { readOrRefuse } from "../../codex/codex-read.mjs";
import { bodyFrom } from "../../resolve/payload.mjs";
import { flags } from "../../resolve/flags.mjs";
import { didYouMean } from "../../suggest.mjs";
import { kindUsage } from "./record-rows.mjs";
import { RUN_FLAGS } from "./rung.mjs";
import { NOTE_PROSE, fieldChecked } from "./prose-route.mjs";
import { supersedingOf } from "./corrections/superseding.mjs";
import { REPLACE, criteriaSetChecked, planChanged } from "./corrections/criteria-set.mjs";
import { capsOf, lengthOf } from "../../tracker/caps/body-cap.mjs";
import { NOTE_TITLE_WORDS } from "../../tracker/declared/declares.mjs";

const NUMBERED = /^(\d+)\.\s+(.*)$/u;

const CRITERIA_BODY = "record criteria takes the file holding the numbered lines, which a consult reads before the issue takes them.";
const PLAN_BODY = "record plan takes the file holding the plan, which a consult reads before the issue takes it.";

/* A plan's heading in a criteria file is a section looking for its field, so the refusal names that field: at a rung dropping the plan the run reached for the only file it had (ISS-2275). Read by the plan's own section reader, so a heading it would open is the heading named here. */
const homeOf = (line, ref) => {
  const [name] = planSections(line).keys();
  if (!name) return "";
  return `\n\`## ${name}\` is a section of the plan, which \`forge record plan ${ref} <plan.md>\` takes; where the`
    + ` rung drops the plan, a plan holding only ${DECLARING.map((one) => `\`## ${one}\``).join(", ")} is the whole of it.`;
};

export const criteriaLines = (text, ref = "<ref>") => {
  const out = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const match = NUMBERED.exec(line);
    // cm:why core accepts a criterion running over several lines and its `renderCriteriaText` indents the later ones, serving that text wherever the stored one does not parse (ISS-127, forge ISS-1378)
    if (!match && out.length && /^\s/u.test(raw)) {
      out.at(-1).text = `${out.at(-1).text} ${line}`;
      continue;
    }
    if (!match) refuse(`Every criterion is a numbered line, \`N. outcome\`; this one is not:\n  ${line}${homeOf(line, ref)}`);
    const number = Number(match[1]);
    if (out.some((one) => one.number === number)) refuse(`Two criteria are numbered ${number}; a verdict names one by its number.`);
    out.push({ number, text: match[2] });
  }
  if (!out.length) refuse("No criteria given; an empty field is what Phase 5 cannot judge against.");
  return out;
};

/* The grammar's own reading, in the language the project writes its prose in: `machine.mjs` says
   which shapes it can prove and which it lets through. The teaching carries the halves — a line named without them is a second reading the author has to make. */
export const compoundTaught = (criteria, language = translateTo()) => {
  const found = compoundCriteria(criteria, language);
  if (!found.length) return null;
  return [
    `${found.length === 1 ? "One criterion carries" : `${found.length} criteria carry`} two outcomes,`
      + " which reads as two criteria; it does not hold the write:",
    ...found.flatMap((one) => [
      `  ${one.number}. one outcome: ${one.first}`,
      `  ${String(one.number).replace(/./gu, " ")}  another: ${one.second}`,
    ]),
    "A verdict judges one outcome per number, so split each into two numbered lines, renumber what follows, "
      + "and send the file again with --replace.",
  ].join("\n");
};

/* What a pass is said as, after the command or the suite it is said of. */
const PASSES = String.raw`(?:still\s+)?(?:passes|is green|stays green|remains green|exits (?:with )?0|succeeds`
  + String.raw`|(?:shall|must|will|should)\s+(?:still\s+)?(?:pass|succeed|be green|stay green|exit 0))`;
/* The subject and a pass are the whole criterion: a condition, a flag, a named step or a `without`
   after it makes the outcome something the gate does, which is a criterion like any other. */
const alone = (subject) => new RegExp(String.raw`^\s*${subject}\s+${PASSES}\s*\.?\s*$`, "iu");
const WHOLE_SUITE = alone(String.raw`(?:the\s+)?(?:whole|full|entire)\s+(?:tree's\s+)?(?:test\s+)?(?:gate|suite)(?:\s*\([^)]*\))?`);
const TICK = "`";
const passingRun = (command) => alone(`${TICK}?${escaped(command)}${TICK}?`);

/** The criteria whose whole outcome is the whole-tree gate passing: the project's declared gate
 *  command said with a pass, or the whole suite said as one. With no gate declared only the generic
 *  forms are read. */
export const gateCriteria = (criteria, declared = projectFileHere()?.stats?.commands ?? null) => {
  const runs = declaredCommands("gate", declared).map(passingRun);
  return criteria.filter(({ text }) => WHOLE_SUITE.test(text) || runs.some((one) => one.test(text)));
};

/* The landing gates every change, so a criterion that the gate passes is met by every change and shows nothing. */
export const gateCriteriaTaught = (criteria, declared) => {
  const found = gateCriteria(criteria, declared);
  if (!found.length) return null;
  const numbers = found.map((one) => one.number).join(", ");
  return [
    `${found.length === 1 ? `Criterion ${numbers} names` : `Criteria ${numbers} name`} the whole-tree gate passing `
      + "as the outcome; it does not hold the write:",
    ...found.map((one) => `  ${one.number}. ${one.text}`),
    "The landing gates the whole tree on every change; a criterion names the outcome this issue changes and the "
      + `case that shows it. Rewrite ${numbers} as that, or drop ${found.length === 1 ? "it" : "them"}, and send the `
      + "file again with --replace.",
  ].join("\n");
};

/* The tracker's own bounds on a note's short title (REQ-40 BC-6), counted as it counts them. */
const TITLE_WORDS = NOTE_TITLE_WORDS;

const titleChecked = (section, title) => {
  if (!title) {
    refuse(`record note --section ${section} needs --title: the short title a user scans, at most ${TITLE_WORDS} words, `
      + "with --user as its one full sentence. The tracker refuses a note a user reads without one.");
  }
  const words = title.split(/\s+/u).filter(Boolean).length;
  if (words > TITLE_WORDS) {
    refuse(`--title has ${words} words; a title is at most ${TITLE_WORDS}, and the rest belongs in --user.`);
  }
  const cap = capsOf().releaseNotes?.halves?.title ?? null;
  const held = lengthOf(title);
  if (cap !== null && held > cap) {
    refuse(`--title is ${held} code points and its cap is ${cap}: core holds a title written without spaces `
      + `to ${cap} characters as it holds every other to ${TITLE_WORDS} words. Nothing was sent.`);
  }
};

/* Two forms, and a flag from the other one is refused rather than dropped. */
export const noteFrom = (argv) => {
  const { skip, ...rest } = flags(argv, "record note", ["--skip"], { usage: kindUsage("note") });
  const allowed = skip ? ["why", "technical"] : ["section", "title", "user", "technical"];
  for (const given of Object.keys(rest)) {
    if (!allowed.includes(given)) {
      refuse(`record note${skip ? " --skip" : ""} takes ${allowed.map((one) => `--${one}`).join(" ")}, not --${given}.`);
    }
    if (NOTE_PROSE[given]) fieldChecked("note", NOTE_PROSE[given], rest[given]);
  }
  if (skip) {
    if (!rest.why) refuse("record note --skip needs --why: a withheld note says why it is withheld.");
    return { section: "Skip", userFacing: rest.why, technical: rest.technical ?? null };
  }
  if (!SECTIONS.includes(rest.section)) refuse(`--section takes one of ${SECTIONS.join(", ")}, or --skip --why.`);
  titleChecked(rest.section, rest.title);
  if (!rest.user) refuse("record note needs --user: what the reporter will now see, in their words.");
  return { section: rest.section, title: rest.title, userFacing: rest.user, technical: rest.technical ?? null };
};

/** Why this plan does not answer what its flow requires, or null where it does. Read here and at no rung, so one persisted plan means the same thing under either flow; satisfied by `yes` alone, the reading `flowPolicyConflict` gives the same list; and taking its flow and its list, so a case proves it on a planted flow. */
export const requiresRefusal = (flow, declared, requires = requiresOf(flow)) => {
  const short = flow === null ? [] : requires.filter((key) => declared[key] !== "yes");
  if (!short.length) return null;
  const names = declaredAs(short);
  return [
    `Flow ${flow} requires ${names.join(" and ")} of every plan, and this one does not, so nothing`
      + " was written:",
    ...names.map((name) => `  ${name}: yes`),
    "Write each of those under `## Declarations`, or run a flow that does not require it —"
      + " `forge doctor` names where this one is set.",
  ].join("\n");
};

/** The other half of the same boundary: whether this project's flow says its projects have a screen, and what that makes of a plan. The pair are the whole of what a flow says about a plan beyond `requires`: a flow whose projects have a screen asks every plan what a person witnesses, whichever way it declared, because a section left out reads to its next reader exactly like a considered `none`; a flow whose projects have none refuses a declared screen change outright, since a plan claiming one on a project that has no screen promises a look nobody can take; and a project that chose no flow has said neither, so its plan is held to what its own declarations owe and nothing more (ISS-1895). Read here and at no rung, for the reason beside `requiresRefusal`, and taking its pin and its answer so a case proves it on a planted one. */
export const screensRefusal = (pin, declared, held, screens = screensHere(pin)) => {
  if (screens === true) {
    return held.has(WITNESSED) ? null : [
      `Flow ${pin.value} serves projects with a screen, so every plan answers what a person at the running`
        + " product witnesses, and this one carries no such section, so nothing was written:",
      `  ## ${WITNESSED}`,
      "Name what only a person there can witness as `criteria: 3`, or write `none` and the reading"
        + " that makes it none.",
    ].join("\n");
  }
  if (screens !== false || declared.screen !== "yes") return null;
  return [
    `Flow ${pin.value}, which ${pin.from} sets, serves projects with no screen and this plan declares a`
      + " screen change, so nothing was written:",
    "  screen change: no",
    "Write that under `## Declarations` where the change has no screen. Where this project has one,"
      + " its flow is the project's to change: `forge doctor --set flow=screen` sets the flow alone.",
  ].join("\n");
};

/* The one section whose answer is read and not only its presence: it is written to be looked up by
   whoever decides whether this change owes a person's eye, and a lookup with no answer in it, or with
   two, sends that reader back to the guess the section exists to replace. UC-04-7 carries the
   exception and why it is one. */
const witnessedChecked = (witnessed) => {
  const answers = witnessedAnswers(witnessed);
  if (!witnessed || answers.length === 1) return null;
  if (answers.length === 2) {
    return refuse([
      `\`## Witnessed on screen\` cites criterion ${witnessed.cites.join(", ")} and says \`none\` as well, so nothing was written:`,
      "a section answering both ways leaves whoever reads it to pick which answer was meant.",
      "Drop the `none`, or drop the citation.",
    ].join("\n"));
  }
  return refuse([
    "`## Witnessed on screen` answers neither way, so nothing was written:",
    "an unanswered section reads exactly like a considered `none` to whoever is deciding whether this",
    "change owes a person at the running product a look.",
    "Name what only a person there can witness as `criteria: 3`, or write `none` and the reading that makes it none.",
    "A criterion is cited in that form, colon and all: a number written any other way under the heading is prose and cites nothing, and `none` counts where it opens a paragraph.",
  ].join("\n"));
};

/* Every shape rule of a typed plan, before the field is written. A plan carrying no section at all
   is the free text this verb has always stored, so its shape is nobody's here to judge and what it
   owes is `approved`'s to say — which is what keeps a plan already on the tracker writable. */
const planChecked = (plan) => {
  if (!planTyped(plan)) {
    return console.error("The plan carries none of the sections `forge record plan -h` prints, so nothing"
      + " here judged its shape: it is stored as the free text it is, and `forge advance` will refuse"
      + " `approved` while it stays untyped.");
  }
  const declared = planFlags(plan);
  const held = planSections(plan);
  const declaresOnly = planDeclaresOnly(plan);
  const owed = sectionsOwed(plan, declared, { declaresOnly });
  if (owed.length) {
    refuse([
      `The plan carries no ${owed.length === 1 ? "section" : `${owed.length} of the sections`} below, so nothing was written:`,
      ...owed.map((name) => {
        const by = sectionOwedBy(name, declared);
        return `  ## ${name}${by.length ? ` — the plan declares ${by.join(" and ")}` : ""}`;
      }),
      "Each opens on a heading whose text is the name and nothing else. What each answers: `forge record plan -h`.",
    ].join("\n"));
  }
  /* A declarations-only plan leaving out `## Declarations` has said nothing there, and at the rung it is written for what it does not say reads `no`. */
  const unanswered = declaresOnly && !held.has(DECLARATIONS) ? [] : declarationsMissing(declared);
  if (unanswered.length) {
    refuse([
      `The plan leaves ${unanswered.length === 1 ? "a declaration" : `${unanswered.length} declarations`} it owes unanswered, so nothing was written:`,
      ...unanswered.map((key) => `  ${declarationLine(key)}`),
      "Write each under `## Declarations`: what each says decides what the plan and the ship steps owe.",
    ].join("\n"));
  }
  const pin = flowPinned();
  const said = requiresRefusal(pin.value, declared) ?? screensRefusal(pin, declared, held);
  if (said) refuse(said);
  witnessedChecked(witnessedOn(plan));
  const bare = stepsUncited(planSteps(plan));
  if (bare.length) {
    refuse([
      `${bare.length === 1 ? "One step names" : `${bare.length} steps name`} no criterion, and a step`
        + " serving none is one no verdict reaches, so nothing was written:",
      ...bare.map((one) => `  ${one.number}. ${one.text}`),
      "Name what each serves on its own line, as `criteria: 3` or `criteria: 3, 4`.",
    ].join("\n"));
  }
  return null;
};

/* Where `planDeclaresOnly` says such a plan belongs. The rung read here is the complexity with this plan's own declarations, a lower bound: a climb a correction records only raises it, and `approved` reads that. */
const WAIVER = LIGHTER.find((row) => row.kind === "plan");

const rungRefusal = (plan, issue, ref) => {
  if (!planDeclaresOnly(plan)) return null;
  const fields = { plan, moved: [], whole: true, complexity: issue.complexity ?? null };
  if (WAIVER && lightens(WAIVER.status, WAIVER.kind, fields)) return null;
  const claimed = rungClaimed(fields).rung;
  const why = claimed === FEATURE ? `${ref} is a \`${FEATURE}\``
    : `${ref}'s complexity claims \`${claimed}\`, but this plan declares ${looksTo(planFlags(plan))}, which lifts it to \`${FEATURE}\``;
  return [
    `The plan holds only ${[...planSections(plan).keys()].map((one) => `\`## ${one}\``).join(", ")}, which is a whole plan`
      + ` only at a rung that drops the plan; ${why}, whose plan owes every section, so nothing was written:`,
    ...sectionsOwed(plan, planFlags(plan)).map((name) => `  ## ${name}`),
    "Write each of those as well. What each answers: `forge record plan -h`.",
  ].join("\n");
};

/* One file and nothing after it, and a flag in the path's place answered as the run flag it may be. */
const onlyFile = (kind, [path, ...extra], what) => {
  if (!path) refuse(what);
  if (path.startsWith("--")) refuse(`${didYouMean(`record ${kind} flag`, path, RUN_FLAGS)} ${what}`);
  if (extra.length) refuse(`record ${kind} takes one file and nothing after it, not \`${extra.join(" ")}\`.`);
  return readOrRefuse(path);
};

/* A plan or criteria taken with no consult having read it says so on the issue, beside the field, so
   nothing a later reader sees claims a review that did not happen and the reason — a gateway that
   could not answer, none configured, a stand-down, a consult skipped where the project teaches it —
   is the one the record keeps (ISS-2932, ISS-110). */
const withUnread = (what, { unread, taught }, superseding) => {
  if (!unread) return superseding;
  const said = `## No consult read the ${what}\n\nThe ${what} was written to this issue with no consult having `
    + `read it: ${unread}. Nothing has reviewed this text.`;
  console.error(`record ${what}: no consult read this file — ${unread}; the issue is told so in a comment.`);
  if (taught) console.error(taught);
  return { ...superseding, noted: said };
};

/* Each of the three takes the context `record.mjs` hands every preparer, and asks last whether it
   replaces a payload its status was earned on: that question costs a read of the issue, and every
   refusal above it costs none. */

/** The plan field, and every refusal a plan can earn, from a file for a consult to read. */
export const planPrepared = async (argv, at) => {
  const read = onlyFile("plan", argv, PLAN_BODY);
  const { refusal, text } = read;
  if (refusal && text === null) refuse(refusal);
  const plan = text ?? await bodyFrom(argv[0]);
  if (!plan.trim()) refuse("An empty plan would clear the field; pass the plan itself.");
  citationsChecked(plan, refuse);
  planChecked(plan);
  /* Before the consult's refusal, for ISS-483's reason, and on the read of the issue the write makes anyway. */
  const { body } = await at.issue();
  const short = rungRefusal(plan, body, at.reference);
  if (short) refuse(short);
  if (refusal) refuse(refusal);
  const changed = planChanged(unwrap(body.plan), plan);
  return { field: "plan", value: plan, shown: plan, changed,
    ...withUnread("plan", read, await supersedingOf("plan", plan, at)) };
};

/** The criteria field, numbered and renumbered by nobody: the numbers a verdict names are stored. */
export const criteriaPrepared = async (argv, at) => {
  /* The file's own shape first, the consult after it: a criterion this verb will refuse anyway is
     one no review round should have been spent on, which is the whole of ISS-483. */
  const replace = argv.includes(REPLACE);
  const file = argv.filter((one) => one !== REPLACE);
  const read = onlyFile("criteria", file, CRITERIA_BODY);
  const { refusal, text } = read;
  if (refusal && text === null) refuse(refusal);
  const criteria = criteriaLines(text ?? await bodyFrom(file[0]), at.reference);
  criteriaChecked(criteria, refuse);
  for (const one of [compoundTaught(criteria), gateCriteriaTaught(criteria)].filter(Boolean)) console.error(one);
  /* Before the consult's refusal, for ISS-483's reason: a file this refuses is one no review round
     should be spent on, and the read of the issue it costs is one the write makes anyway. */
  const held = unwrap((await at.issue()).body.acceptanceCriteria);
  const changed = criteriaSetChecked(at.reference, held, criteria, replace);
  if (refusal) refuse(refusal);
  const value = criteria.map((one) => `${one.number}. ${one.text}`).join("\n");
  return { field: "acceptanceCriteria", value, shown: value, changed,
    ...withUnread("criteria", read, await supersedingOf("criteria", value, at)) };
};

/** The release note, in whichever of its two forms was typed. */
export const notePrepared = async (argv, at) => {
  const value = noteFrom(argv);
  return { field: "releaseNotes", value, shown: JSON.stringify(value, null, 2), ...await supersedingOf("note", value, at) };
};
