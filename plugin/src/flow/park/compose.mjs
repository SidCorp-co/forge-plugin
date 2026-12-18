/* A park before it writes anything. Apart from `../advance.mjs`, which spends it, so the rehearsal that
   prints it and the move that writes it read the one composition (ISS-12). */
import { lengthOf } from "../../tracker/field-write.mjs";
import { attachmentNames, evidenceProblem } from "../../tracker/evidence.mjs";
import { SHOWS_EVIDENCE, commandAt } from "../machine.mjs";
import { Refused, refuse } from "../../refusal.mjs";
import { parse, render } from "../record/page.mjs";
import { NEEDS_INFO, PARK_STATUS, onNeedsInfo, atLeast, payloadOwed, setForm, shapeGaps } from "../earned.mjs";
import { undoForm } from "../record/merged.mjs";
import { finishes, parkLeft } from "./left.mjs";
import { HELD } from "../../tracker/declared/issue-machine.mjs";

/* A needs_info park owes the readings only the question shape carries. */
export const ASKS_A_QUESTION = "question";
const ASKED_AT = ["open", HELD.plan];

/* A move to `needs_info` says what it is stopped on, and the tracker refuses it otherwise
   (WAITING_KIND_REQUIRED): a question asks for an answer, and every other park there asks a person
   to decide. One that waited on a thing would need a row of its own. */
export const waitsFor = (status, asking = false) => (status === NEEDS_INFO
  ? { waitingKind: asking ? "needs_answer" : "needs_decision" } : {});

/** Whom a needs_info park waits on, as core names them (`waitsOn is one of owner, ba, master, peer, person`); only `owner` reaches the owner's list. Judged here before a credential is spent, and sent exactly as typed. */
const WAITS_ON = ["owner", "ba", "master", "peer", "person"];

/** `--waits-on` and `--who` as the move carries them, or null where neither was given; a `--who` alone and a value core would refuse are turned away by name. */
const waitsChecked = (given) => {
  const { "waits-on": waitsOn, who } = given;
  if (waitsOn === undefined && who === undefined) return null;
  if (waitsOn === undefined) {
    refuse(`--who names the person a park waits on for display, and rides --waits-on, which this call did not give. `
      + `Say whom it waits on: --waits-on <${WAITS_ON.join("|")}> --who "<name>". Nothing was sent.`);
  }
  if (!WAITS_ON.includes(waitsOn)) {
    refuse(`--waits-on is one of ${WAITS_ON.join(", ")}, not \`${waitsOn}\`. Nothing was sent.`);
  }
  if (who !== undefined && !who.trim()) refuse("--who is blank after trim; name the one the park waits on or leave it out. Nothing was sent.");
  return { waitsOn, ...(who === undefined ? {} : { who: who.trim() }) };
};

/* Whom a park waits on only means something where the move lands in needs_info, the one status core reads it at; asked of any other move it would be sent and dropped, so it is turned away in the parse. A kind that is no park is left to `parkChecked`'s own refusal. */
export const waitsAt = (given, ref) => {
  const waits = waitsChecked(given);
  if (!waits) return null;
  const lands = given.set ? given.set === NEEDS_INFO : given.park ? PARK_STATUS[given.park] === NEEDS_INFO || !PARK_STATUS[given.park] : false;
  if (!lands) {
    refuse(`--waits-on says whom a move to ${NEEDS_INFO} waits on, and this call does not land there. Nothing was sent. `
      + `The park kinds that do: ${Object.keys(PARK_STATUS).filter((one) => PARK_STATUS[one] === NEEDS_INFO).join(", ")}, `
      + `as forge advance ${ref} --park <kind> --why "<why>" --waits-on <${WAITS_ON.join("|")}>.`);
  }
  return waits;
};

/* The one field of this payload the tracker mints an answer box from, where `reason` is why the work stopped: neither is ever written from the other, and a text over the endpoint's cap is refused here rather than sent to take the status write down with it — docs/cli/advance-what-it-sends.md. */
const NEEDS_CAP = 2000;
/** The stem every question built from a question record opens with, here and on the issue's own screen. */
export const ASKS = "Which of these readings is the one to take?";

export const needsProblem = (text) => {
  if (!text) return "is blank after trim, and a question with no text is an answer box asking nothing";
  const held = lengthOf(text);
  return held > NEEDS_CAP
    ? `is ${held} code points and the transition body takes ${NEEDS_CAP}, which refuses the whole call `
      + "and the status write with it"
    : null;
};

/* The readings are what `--park question` is already refused without, so the question that travels is built from them rather than asked for twice; the stem is a constant and never the park's own reason. */
const asksFor = (view, asked, ref) => {
  if (asked) return { needs: asked };
  const held = view.latest?.question?.record.fields.reading ?? [];
  if (!held.length) return {};
  const text = [ASKS, ...held.map((one) => `- ${one}`)].join("\n");
  const bad = needsProblem(text);
  if (bad) {
    refuse(`the readings on this issue's question record come to a text that ${bad}. Nothing was sent. `
      + `Say what would settle it in fewer words than the readings take:\n`
      + `  forge advance ${ref} --park ${ASKS_A_QUESTION} --why "<why>" --needs "<what would settle it>"`);
  }
  return { needs: text };
};

/** The status a park enters, the fields its move sends beside it and the record it posts, composed
 *  before either write: at the status where the record goes first, a refusal after it would leave a
 *  comment claiming a move nothing attempted. */
export const parkPayload = (view, ref, kind, why, evidence = [], { left = null, asked = null, waits = null } = {}) => {
  const status = PARK_STATUS[kind];
  const asking = kind === ASKS_A_QUESTION;
  const said = { reason: why, ...waitsFor(status, asking), ...(asking ? asksFor(view, asked, ref) : {}), ...(waits ?? {}) };
  const body = render("park", { kind, why, evidence }, left ?? view.issue.status);
  unpairable(view, ref, body);
  return { status, said, body };
};

/* Measured by the reader's own rule, because a park `parkThatSet` drops is one nothing pairs with the
   move it made, and the way back it leaves is a status write no entry check reads (ISS-2449). Here
   rather than in `parkChecked`, which a writer may skip and the landing's conflict park did. */
const unpairable = (view, ref, body) => {
  const gaps = shapeGaps("park", parse(body), view.names ?? attachmentNames(view.issue, view.comments ?? []));
  if (!gaps.length) return;
  refuse(`the park of ${ref} was not sent: the record it would post is one the park reader drops, `
    + `so nothing would pair it with the move and the way back would be a status write. It carries `
    + `${gaps.join("; ")}. A park's evidence is an attachment on the issue, a URL or a commit: cite `
    + `one of those, or put what is not one in the reason.`);
};

/** Every refusal a typed park or drop answers to, raised before its first write. */
export const parkChecked = (view, ref, kind, evidence) => {
  const to = PARK_STATUS[kind];
  if (!to) refuse(`--park takes one of ${Object.keys(PARK_STATUS).join(", ")}, not \`${kind}\`.`);
  if (kind === ASKS_A_QUESTION && !ASKED_AT.includes(view.issue.status)) {
    refuse(`a question goes to the reporter, and ${ref} is ${view.issue.status}: the readings it would `
      + `offer are the triage ones. Ask from ${ASKED_AT.join(" or ")}, or park for a reviewer instead.`);
  }
  if (to === "dropped" && atLeast(view.issue.status, HELD.test)) {
    refuse(`${ref} is ${view.issue.status}, and dropped means no code landed. Revert first, then drop `
      + `from approved:\n  ${setForm(ref, "approved")}`);
  }
  if (to === "dropped" && view.issue.mergedAt) {
    refuse(`${ref} was marked merged at ${view.issue.mergedAt}, and dropped means no code landed. `
      + `Revert the commit, clear the mark, then drop from approved:\n  ${undoForm(ref)}`);
  }
  if (kind === ASKS_A_QUESTION) {
    const owed = payloadOwed(
      view,
      "question",
      "a needs_info park is a question: two or more readings, each with the outcome it produces",
      `forge record question ${ref} --reading "<reading -> outcome>" --reading "<reading -> outcome>" --recommend <n>`,
    );
    if (owed.length) refuse(`${owed[0].what}. Write it first:\n  ${commandAt(owed[0].command, "  ")}`);
  }
  if (SHOWS_EVIDENCE.includes(kind) && !evidence.length) {
    refuse(`a ${kind} park names what the reviewer is to look at:\n`
      + `  forge advance ${ref} --park ${kind} --why "<why>" --evidence <attachment|url|sha>`);
  }
  const bad = evidence.length ? evidenceProblem(evidence, attachmentNames(view.issue, view.comments)) : null;
  if (bad) refuse(bad);
};

/** `--owed` beside a park or a drop: the same checks and the same composition the move makes, printed
 *  and not sent. A refusal is the answer rather than a failure, as a shortfall is to `--owed`; the
 *  record comes last and whole, so what follows its heading is the text the move would post. */
export const rehearsePark = async (view, ref, kind, why, evidence, asked, waits = null) => {
  const move = kind === "dropped" ? "drop" : `${kind} park`;
  let composed;
  let standing;
  try {
    parkChecked(view, ref, kind, evidence);
    standing = await parkLeft(view, ref);
    composed = parkPayload(view, ref, kind, why, evidence, { left: standing.left, asked, waits });
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    console.log(`Rehearsed, and nothing was written: the ${move} of ${ref} would be refused.\n${error.message}`);
    return;
  }
  const { status, said, body } = composed;
  console.log(`Rehearsed, and nothing was written: the ${move} of ${ref}.`);
  if (finishes(view, status, standing.at)) {
    console.log(`  ${ref}  ${status} already, with no park record since it moved there: no move would be `
      + `sent, and the record below goes up alone.\n\n${body}`);
    return;
  }
  console.log(`  ${ref}  ${view.issue.status} -> ${status}`);
  console.log("Sent with the move:");
  for (const [field, value] of Object.entries(said)) console.log(`  ${field}: ${commandAt(value, "    ")}`);
  const when = onNeedsInfo(status) ? "before the move, since needs_info is off the ladder and the record cannot be stamped from it afterwards" : "after the move";
  console.log(`The park record, posted ${when}:\n\n${body}`);
};
