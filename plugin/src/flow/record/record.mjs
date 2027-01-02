/* The contract's payloads, each written in one shape a reader and a checker find alike, and read
   back by kind: docs/cli/record.md. The verb owns the shape; the tracker owns the fields. */
import { fail, leadOnFailure } from "../../resolve/settings.mjs";
import { aimIn, aimedBy } from "../../resolve/project/aimed.mjs";
import { nothingWritten } from "../../tracker/rest.mjs";
import { absentSaid } from "../../resolve/gone/absent.mjs";
import { Refused, refuse } from "../../refusal.mjs";
import { NO_LONGER_OWES, SIDE } from "../earned/park-status.mjs";

export { KINDS, USAGE, kindHelp, usage } from "./record-rows.mjs";
export { compoundTaught, criteriaLines, noteFrom } from "./fields.mjs";
import { CARRIES, CARRIES_DEPLOYMENT, SHAPES, criterionNumber, handleOf, unwrap } from "../machine.mjs";
import { namesOwnIdentity } from "../machine/identity.mjs";
import { parseAll } from "./page.mjs";
import { recordFieldRefusal, renderedWithin } from "../../tracker/caps/comment-cap.mjs";
import { mergedPrepared } from "./merged.mjs";
import { designPrepared } from "./design/kind.mjs";
import { markedCommit } from "./judged/mark-read.mjs";
import { landedProblem, landingProblem, landsOutsideGit, markedLanding } from "./judged/landing.mjs";
import { commitProblem, eachProblem, isFullCommit } from "./content.mjs";
import { KINDS, SERVES_KINDS, USAGE, kindHelp, kindUsage, onePerRoutes, usage } from "./record-rows.mjs";
import { criteriaLines, criteriaPrepared, notePrepared, planPrepared } from "./fields.mjs";
import { RUN_FLAGS, kindBlocks, pullRun } from "./rung.mjs";
import { fieldChecked } from "./prose-route.mjs";
import { FLAG_WORD, firstLine, noValue, pullRepeated, flags, wantsHelp } from "../../resolve/flags.mjs";
import { commentPage, cutIn } from "../../tracker/comments.mjs";
import {
  attachPlan, attachmentNames, evidenceHeld, evidenceProblem, isCommit, shortSha, unreadNames,
} from "../../tracker/evidence.mjs";
import { releaseLine, releasePolicy } from "../../tracker/project-config.mjs";
import { briefGoals } from "../../tracker/knowledge/brief.mjs";
import { NONE_STATED, SERVES_FLAG, servesRefusal } from "../../goals.mjs";
import { belowTop, climbForm, rungClaimed } from "../../ladder.mjs";
import { capsOf } from "../../tracker/caps/body-cap.mjs";
import { refuseIfGated } from "../../resolve/visibility.mjs";
import { FIELD as SESSION, oweRelease, writtenBy } from "../lease.mjs";
import { judgedPast, judgedSaid, moveHeld } from "../lease/judged.mjs";
import { issueOf } from "./thread/posting.mjs";
import { postRung } from "./thread/written.mjs";
import { tallied } from "./thread/tally.mjs";
import { foldProblem } from "./wave.mjs";
import { DECLINED, declinedProblem } from "../earned/findings.mjs";
import { answerChecked } from "../park/answer.mjs";
import { askPrepared } from "../park/asked.mjs";
import { stampedNow, uncommittedOver } from "../worklog.mjs";
import { carriedOnto, deploymentOnto } from "./judged/carried.mjs";
import { writerChecked } from "./judged/writer.mjs";
import { runtimeChecked } from "./judged/runtime.mjs";
import { landingOf } from "../landing/checkpoint.mjs";
import { LANDED, recordLanded } from "./landed/by-hand.mjs";
import { REVIEW_ROUTE_FLAG, recordReviewRoute } from "./review/route.mjs";
import { coreClasses } from "../earned/core-verdicts.mjs";
import { verdictDoorPrepared } from "./verdict/door.mjs";
import { owesRuntime } from "../qa/verdicts.mjs";

/* Filled from the record where the flag is absent (ISS-65): a verdict loop typed both twenty times.
   Deferred and not defaulted, the values arriving with the issue and a flag error costing no call. */
const DEFERRED = ["commit", "landing", "evidence"];

/* One pass over the shape: every flag read, every rule applied, before anything is written. */
export const gather = (kind, argv, defer = [], reference = undefined) => {
  const shape = SHAPES[kind];
  let rest = argv;
  const got = {};
  const usage = kindUsage(kind);
  for (const field of shape.fields.filter((one) => one.many)) {
    const pulled = pullRepeated(rest, `--${field.flag}`, `record ${kind}`, { usage });
    got[field.flag] = pulled.values;
    rest = pulled.rest;
  }
  const bool = shape.fields.filter((one) => one.bool).map((one) => `--${one.flag}`);
  const single = flags(rest, `record ${kind}`, bool, { usage, again: onePerRoutes(kind, reference) });
  Object.assign(got, single, writtenBy(shape), stampedNow(shape));
  for (const field of shape.fields) if (field.bool && got[field.flag] === true) got[field.flag] = "yes";
  /* Its own pass and first, so a route typed at one field is named before whichever field is missing. */
  for (const field of shape.fields) fieldChecked(kind, field, got[field.flag]);
  for (const field of shape.fields) {
    const value = got[field.flag];
    if (field.many) {
      const least = field.least ?? 1;
      if (value.length < least && !defer.includes(field.flag)) {
        refuse(`record ${kind} needs --${field.flag}${least > 1 ? ` ${least} or more times` : ""}.`);
      }
      const bad = eachProblem(field, value);
      if (bad) refuse(`record ${kind}'s --${field.flag} ${bad}`);
      continue;
    }
    if (value === undefined) {
      if (!field.optional && !defer.includes(field.flag)) {
        /* The form beside the name where the field has one, so the first refusal is the last. */
        refuse(`record ${kind} needs --${field.flag} (${field.label.toLowerCase()})${field.form ? `, which takes ${field.form}` : ""}.`);
      }
      continue;
    }
    if (field.oneOf && !field.oneOf.includes(value)) {
      refuse(`--${field.flag} takes one of ${field.oneOf.join(", ")}, not \`${value}\`.`);
    }
    if (field.commit && !(field.identity ? isFullCommit(value) : isCommit(value))) {
      refuse(`--${field.flag} ${commitProblem(field, value)}`);
    }
    if (field.landing) {
      const place = landingProblem(value);
      if (place) refuse(`--${field.flag} ${place}.`);
      got[field.flag] = String(value).trim();
    }
    if (field.criterion && !/^\d+$/u.test(value)) refuse(`--criterion takes the criterion's number, not \`${value}\`.`);
  }
  budgetChecked(kind, shape, got);
  return got;
};

/* Every value typed for the record, one by one where the field repeats, against the budget core
   screens a record field at: measured here, before the issue is read, so a refusal costs no call. */
const budgetChecked = (kind, shape, got) => {
  for (const field of shape.fields) {
    if (field.offRecord) continue;
    const value = got[field.flag];
    for (const one of field.many ? value ?? [] : [value]) {
      if (typeof one !== "string") continue;
      const said = recordFieldRefusal(kind, field.flag, one);
      if (said) refuse(said);
    }
  }
};

export const checked = (kind, got) => {
  const said = SHAPES[kind].check?.(got);
  if (said) refuse(`record ${kind} needs ${said}.`);
};

/* A verdict or a review names the head it judged, and a run judges the tree it has open: where that tree holds work its head lacks, the record says the head was judged when the tree was (ISS-381). Only the head is asked about, so an older commit cited on purpose and a checkout other than the one holding the commit are never refused here. */
const judgedTreeChecked = (kind, got) => {
  const field = SHAPES[kind].fields.find((one) => one.judged);
  const commit = field ? got[field.flag] : undefined;
  const loose = commit === undefined ? null : uncommittedOver(commit);
  if (!loose) return;
  const shown = loose.slice(0, 5).join(", ") + (loose.length > 5 ? `, and ${loose.length - 5} more` : "");
  refuse(`record ${kind}: --${field.flag} ${shortSha(commit)} is the head of this checkout, and the `
    + `checkout holds work that head does not carry: ${shown}. What was judged is then not what the `
    + "record says was. Nothing was sent. Commit that work, and cite the head that carries it:\n"
    + `  git add -A && git commit, then --${field.flag} $(git rev-parse HEAD)`);
};

/* A finder's kind is its own call: `--also` rides a rung that moves a status and every run flag
   writes the lease, and a write that takes no lease can carry neither (ISS-818). */
const aloneChecked = (kind, reference, argv) => {
  const beside = argv.find((one) => one === "--also" || RUN_FLAGS.includes(one));
  if (!beside) return;
  refuse(`record ${kind} is written alone and takes no lease, so ${beside} has nothing here to act on: `
    + `${beside === "--also" ? "it adds a kind to a rung that moves the status" : "it writes onto the lease"}. `
    + `Send the ${kind} by itself:\n  forge record ${kind} ${reference} ${kindUsage(kind).split("\n")[1].trim().replace(/^\S+\s+/u, "")}`);
};

const finderChecked = (kind, reference, read) => {
  if (!SHAPES[kind].finder) return;
  const said = foldProblem(kind, reference, read);
  if (said) refuse(said);
};

/* Run here and not among the field checks above, which are handed no issue row. */
const landedChecked = (kind, got, issue) => {
  for (const field of SHAPES[kind].fields.filter((one) => one.landed && got[one.flag] !== undefined)) {
    const said = landedProblem(got[field.flag], issue);
    if (said) refuse(`--${field.flag} ${said}.`);
    got[field.flag] = String(got[field.flag]).trim();
  }
};

/* A park record at a status that owes nothing further would contradict it: `../park/finished.mjs`. */
const finishedChecked = async (kind, reference, blocks, read) => {
  if (kind !== "park" || !NO_LONGER_OWES.includes(read.body.status)) return;
  const { finishedRefusal } = await import("../park/finished.mjs");
  finishedRefusal(reference, blocks, read);
};

/* A declining names a finding this issue carries, read off the page before anything is posted; the
   handle is what every reader keys by, so a whole comment id given for it is cut to one. */
const declinedChecked = (kind, reference, blocks, read) => {
  if (kind !== DECLINED) return;
  for (const got of blocks) {
    checked(kind, got);
    const said = declinedProblem(reference, got.finding, read);
    if (said) refuse(said);
    got.finding = handleOf(got.finding);
  }
};

/* Off the record and not the issue: whoever wrote the first of the kind cited it, and the rest of a
   loop inherit that rather than a guess. Not per criterion — one document answers twenty. */
const citedBy = (comments, kind) =>
  comments.flatMap((one) => parseAll(one.body ?? "")).filter((one) => one.kind === kind).at(-1)?.fields.evidence ?? [];

/* A default is the latest of its kind; found nowhere on a read that stopped short, it may be past where that read stopped, so the flag is asked for (ISS-131). */
const BEHIND = (kind, flag, cut) => `record ${kind} reads --${flag} off this issue and the page `
  + `carries none to read. ${cut} The one that would answer may be a comment behind the cut, so `
  + `name --${flag} for this write.`;

/* Where the value came from, said: a default nobody can see is one nobody can catch being wrong.
   Where it cannot answer, the refusal says what the issue does carry rather than naming a flag. */
/* A flag of the other shape is refused rather than written beside the one this issue takes, since a
   record naming both reads back as no whole payload and one naming the wrong one judged nothing that
   landed. Only the kinds whose shape holds both identities are asked (ISS-2402). */
const OTHER_SHAPE = {
  outside: ["commit", "contains"],
  git: ["landing"],
};

const shapeRefused = (kind, flag, outside) => refuse(outside
  ? `record ${kind}: --${flag} names a commit, and the tracker says this issue lands outside git, so `
    + "what it judged is the place its merged mark names. Nothing was sent. Name that place, or leave "
    + `the flag out and it is read off the mark:\n  --landing '<where the change now is>'`
  : `record ${kind}: --landing names a place a change landed outside git, and the tracker says this `
    + "issue lands in git, so what it judged is a commit. Nothing was sent. Name the commit, or leave "
    + "the flag out and it is read off the merged mark's note:\n  --commit <sha>");

/* The landing half of the fill: the place the tracker's own `mergedLanding` holds, and never a sha. */
const landingFilled = (kind, got, issue, say) => {
  const other = OTHER_SHAPE.outside.find((one) => got[one] !== undefined);
  if (other) shapeRefused(kind, other, true);
  if (got.landing !== undefined) return;
  const marked = markedLanding(issue);
  if (!marked) {
    refuse(`record ${kind} needs --landing (where the change now is), and no merged mark on this `
      + "issue names a landing to read it from.");
  }
  got.landing = marked;
  say(`--landing ${marked}, from the merged mark's landing.`);
};

export const fromRecord = (kind, got, { comments, names, cut = null, issue = null, runtimeAlone = true }, say = console.error) => {
  const shape = SHAPES[kind];
  const commit = shape.fields.find((one) => one.commit);
  const identities = shape.fields.some((one) => one.landing);
  if (identities && landsOutsideGit(issue)) landingFilled(kind, got, issue, say);
  else if (identities && got.landing !== undefined) shapeRefused(kind, "landing", false);
  if (commit && got.commit === undefined && !namesOwnIdentity(got, runtimeAlone) && !(identities && landsOutsideGit(issue))) {
    const marked = markedCommit({ issue, comments });
    if (!marked && cut) refuse(BEHIND(kind, "commit", cut));
    if (!marked) {
      refuse(`record ${kind} needs --commit (${commit.label.toLowerCase()}), and no merged mark on `
        + "this issue names one to read it from.");
    }
    got.commit = marked;
    say(`--commit ${marked}, from the merged mark's note.`);
  }
  const evidence = shape.fields.find((one) => one.evidence);
  /* Asked of the field, never inferred from the check: a check refusing something else entirely
     would otherwise read as the shape asking for evidence. */
  if (!evidence || got[evidence.flag]?.length) return;
  if ((evidence.least ?? 1) < 1 && !evidence.owed?.(got)) return;
  /* The author's own earlier citation, never the attachment set: a lone document the issue happens
     to carry is nobody's citation of it, and the first record of a loop still names one. */
  const before = citedBy(comments, kind).filter((one) => evidenceHeld(one, names));
  if (!before.length && cut) refuse(BEHIND(kind, evidence.flag, cut));
  if (!before.length) {
    refuse(`record ${kind} needs --evidence (repeatable), and no ${kind} on this issue cites one to `
      + `read it from. This issue carries `
      + `${names.length ? `${names.length} attachment(s): ${names.join(", ")}` : "no attachment"}. `
      + "Name an attachment, a URL, a commit, or a file to put up.");
  }
  got[evidence.flag] = before;
  say(`--evidence ${before.join(", ")}, as the latest ${kind} on this issue cites it.`);
};

/* Read off what the write already knows, a line an author could type proving only that they typed it: the release policy from the config, the rung off the `get` this write has already made.
   Not the entry checks' answer either — the stamp reads the complexity field, where `rungOf` climbs for a plan's declarations and for a correction that moved the issue up, and answers the top rung outright on a cut page (ISS-428). A copy for a reader outside the flow, so a hand-written record lacking it is refused nothing. */
const DERIVED = {
  verification: async () => {
    const held = releaseLine(await releasePolicy());
    return held ? { [held[0]]: held[1] } : null;
  },
  confirmation: async (body) => ({ rung: rungClaimed({ complexity: body?.complexity }).rung }),
};

/* The stamp said out loud, because a run that has to read its own record back to learn its rung learns it after the phase that would have checked it. The rung is the triager's claim; this run's reading of the code is what holds it up, and the route up is printed only where one exists — `climbForm` at the top rung renders a pair that does not climb, which `climbsIn` drops. Advisory throughout: nothing here can judge the work against the rung. */
const SAID = {
  confirmation: (body, reference) => {
    const { rung, complexity } = rungClaimed({ complexity: body?.complexity });
    const from = complexity
      ? `claimed by the complexity \`${complexity}\``
      : "claimed by nobody: this issue holds no complexity, so the top rung stands by the upward rule";
    return `rung \`${rung}\`, ${from}. `
      + (belowTop(rung)
        ? `Where what you have just read is bigger than that, move it up before the plan:\n  ${climbForm(reference, rung)}`
        : "No rung stands above it, so there is nothing here to correct upward.");
  },
};

const derive = async (kind, blocks, body, { say, reference }) => {
  const held = await DERIVED[kind]?.(body);
  if (!held) return;
  for (const got of blocks) Object.assign(got, held);
  const line = SAID[kind]?.(body, reference);
  if (line) say(line);
};

const SERVES = "serves";

/* Absent, it is written *none stated*: a goal nobody asked for and none named read alike without. */
const servesChecked = async (kind, blocks) => {
  if (!SERVES_KINDS.includes(kind)) return;
  const given = [...new Set(blocks.map((one) => one[SERVES]).filter((one) => one !== undefined))];
  if (!given.length) {
    for (const got of blocks) got[SERVES] = NONE_STATED;
    return;
  }
  const bad = servesRefusal(given, await briefGoals(), `This ${kind} record`, true, SERVES_FLAG);
  if (bad) refuse(bad);
};

/* A block's own value of a single flag replaces the shared one, so that occurrence comes out rather
   than riding in front of it: the parser refuses a name it has bound, and a flag before its own
   replacement is that and not a caller asking twice (ISS-930). Which are single is the shape's. */
const sharedFor = (shared, own, single, verb) => {
  const replaced = new Set(own.filter((token) => single.includes(token)));
  if (!replaced.size) return shared;
  const kept = [];
  for (let index = 0; index < shared.length; index += 1) {
    if (!replaced.has(shared[index])) {
      kept.push(shared[index]);
      continue;
    }
    /* Removing a pair is not skipping it: the occurrence has to be a pair before it can be replaced, or a block's own value would erase a syntax error the parser was going to answer. */
    const value = shared[index + 1];
    if (value === undefined || FLAG_WORD.test(value)) refuse(noValue(verb, shared[index], value));
    index += 1;
  }
  return kept;
};

/* Split by the rule `groupsIn` splits the payload by, so one call writes what the reader hands back
   as several records: one commit and one evidence set over fourteen criteria. */
export const blocksIn = (argv, per, single = [], verb = "record") => {
  const flag = `--${per}`;
  const opens = per ? argv.indexOf(flag) : -1;
  if (opens < 0) return [argv];
  const shared = argv.slice(0, opens);
  const blocks = [];
  for (const token of argv.slice(opens)) {
    if (token === flag) blocks.push([]);
    blocks.at(-1).push(token);
  }
  return blocks.map((own) => [...sharedFor(shared, own, single, verb), ...own]);
};

/* A write of several blocks that lacks a flag names each block it is lacking in, and where a shared flag goes: a flag typed after a block's key belongs to that block alone, which a reader who typed it once after the last one has no way to see from "needs --why" (ISS-1858). */
const gatheredEach = (kind, parts, reference) => {
  const shape = SHAPES[kind];
  if (parts.length < 2) return parts.map((one) => gather(kind, one, DEFERRED, reference));
  const done = [];
  const lacking = new Map();
  for (const one of parts) {
    try {
      done.push(gather(kind, one, DEFERRED, reference));
    } catch (error) {
      if (!(error instanceof Refused) || !/ needs --/u.test(error.message)) throw error;
      const at = one.indexOf(`--${shape.per}`);
      const number = at < 0 ? undefined : one[at + 1];
      lacking.set(error.message, [...(lacking.get(error.message) ?? []), number]);
    }
  }
  if (!lacking.size) return done;
  lackingRefused(kind, lacking);
};

const lackingRefused = (kind, lacking) => {
  const per = SHAPES[kind].per;
  const [message, numbers] = [...lacking].sort((a, b) => b[1].length - a[1].length)[0];
  refuse(`${message} It is missing on ${per} ${numbers.join(", ")}: a flag after a --${per} is that ${per}'s alone, `
    + `and one for every block goes before the first --${per}.`);
};

/* Refused here and by the number the reader keys by, so `01` and `1` are one: the map every check
   keys keeps the last of two blocks naming one, and says so nowhere. */
const blocksOf = (kind, argv, reference) => {
  const shape = SHAPES[kind];
  const single = shape.fields.filter((one) => !one.many).map((one) => `--${one.flag}`);
  const blocks = gatheredEach(kind, blocksIn(argv, shape.per, single, `record ${kind}`), reference);
  const seen = new Set();
  for (const got of blocks) {
    const named = got[shape.per];
    if (named === undefined) continue;
    const key = criterionNumber(named) ?? named;
    if (seen.has(key)) {
      refuse(`This write names ${shape.per} ${key} twice. A ${kind} judges one ${shape.per}, and `
        + `the second block would replace the first with nothing on the record saying so.`);
    }
    seen.add(key);
  }
  return blocks;
};

/* One plan over what every block cites: a document three criteria prove goes up once under the one
   name all three carry, so the collision `attachPlan` refuses is never this write citing its own.
   A cut walk is carried as the line `forge attach` says for it, and said only where the uploads go. */
const citeOnce = (blocks, { held, read, cut, reference }) => {
  const refs = [...new Set(blocks.flatMap((one) => one.evidence ?? []))];
  if (!refs.length) return null;
  const plan = attachPlan(refs, held, (ref) => evidenceHeld(ref, held));
  if (plan.refusal) refuse(plan.refusal);
  plan.said = plan.upload.length ? unreadNames(reference, read, cut) : null;
  const cited = new Map(refs.map((one, at) => [one, plan.cite[at]]));
  for (const one of blocks) one.evidence = one.evidence.map((ref) => cited.get(ref));
  return plan;
};

/* Named by number and quoted as it stood, the field being able to change later. Read off the shape,
   so every kind citing one does it alike and a citation of a criterion the issue lacks is refused. */
const quoteCriteria = (kind, blocks, body, reference) => {
  const cites = SHAPES[kind].fields.find((one) => one.criterion);
  if (!cites) return;
  let lines = null;
  for (const got of blocks) {
    if (got[cites.flag] === undefined) continue;
    lines ??= criteriaLines(unwrap(body.acceptanceCriteria));
    const held = lines.find((one) => one.number === Number(got[cites.flag]));
    if (!held) refuse(`${reference} has no criterion ${got[cites.flag]}; its field holds ${criteriaCount(body)}.`);
    got[cites.flag] = `${held.number} — ${held.text}`;
  }
};

/* A park record at a side status takes its stamp from `../park/left.mjs`, asked before anything of
   the call is sent so a refusal there leaves nothing up. */
const stampOf = async (kind, { documentId, body, comments, names }, shape, reference) => {
  const held = String(body[shape.stamp.from ?? "status"] ?? "");
  if (kind !== "park" || !SIDE.includes(body.status)) return held;
  const { parkLeft } = await import("../park/left.mjs");
  return (await parkLeft({ documentId, issue: body, comments, names }, reference)).left;
};

/* Every refusal a shaped payload can earn, before any write of the call: a second block's bad field costs the first block nothing. */
const shapedPrepared = async (argv, { kind, reference, issue, page, planned }) => {
  const shape = SHAPES[kind];
  const blocks = blocksOf(kind, argv, reference);
  const asks = shape.fields.some((one) => one.evidence || one.commit);
  const { documentId, body } = await issue();
  await answerChecked(kind, reference, { documentId, body }, page);
  const { comments, cut } = asks || shape.closes || kind === DECLINED ? await page() : { comments: [], cut: null };
  finderChecked(kind, reference, { comments, cut });
  await finishedChecked(kind, reference, blocks, { documentId, body, comments });
  const onIssue = attachmentNames(body, comments);
  const held = [...onIssue, ...planned];
  /* The count is of names read off the issue, as `forge attach` gives it; a rung's earlier kind's pending upload is no name read. */
  const plan = citeOnce(blocks, { held, read: onIssue.length, cut, reference });
  const names = [...held, ...(plan?.upload ?? []).map((one) => one.name)];
    /* Every block fills from one record; three copies of a line is reading the write spared. */
  const spoken = new Set();
  const say = (line) => {
    if (spoken.has(line)) return;
    spoken.add(line);
    console.error(line);
  };
  declinedChecked(kind, reference, blocks, { comments, cut });
  const owes = kind === "verdict" && blocks.some((got) => got.runtime !== undefined)
    && owesRuntime(await releasePolicy(), body, landingOf(body?.[SESSION]));
  const lacking = new Map();
  for (const got of blocks) {
    /* `held` and never `names`: a refusal reports what the issue already carries, and this call's
       own pending upload is not that until the whole call clears — which the refusal is the proof
       it did not (ISS-1935). `evidenceProblem` below is the one reader that legitimately wants the
       fuller set, since it validates this call's own citations against what will exist once it lands. */
    if (asks) fromRecord(kind, got, { comments, names: held, cut, issue: body, runtimeAlone: !owes }, say);
    if (blocks.length > 1 && shape.per) {
      try {
        checked(kind, got);
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        lacking.set(error.message, [...(lacking.get(error.message) ?? []), got[shape.per]]);
        continue;
      }
    } else checked(kind, got);
    landedChecked(kind, got, body);
    judgedTreeChecked(kind, got);
    const bad = got.evidence?.length ? evidenceProblem(got.evidence, names, onIssue) : null;
    if (bad) refuse(bad);
  }
  if (lacking.size) lackingRefused(kind, lacking);
  if (kind === "verdict") await runtimeChecked(reference, blocks, body, landingOf(body?.[SESSION]));
  /* After every refusal, so git is asked only of a write that goes up. */
  if (shape.fields.some((one) => one.flag === CARRIES)) for (const got of blocks) carriedOnto(got, { issue: body, comments }, say);
  if (shape.fields.some((one) => one.flag === CARRIES_DEPLOYMENT)) {
    const landing = landingOf(body?.[SESSION]);
    for (const got of blocks) deploymentOnto(got, landing, say);
  }
  await derive(kind, blocks, body, { say, reference });
  await servesChecked(kind, blocks);
  quoteCriteria(kind, blocks, body, reference);
  /* Verdict blocks routed, `verdict/door.mjs`'s to decide: the probe-carrying ones to the door and the
     rest to the comment, every refusal it owes raised here before a byte is uploaded (ISS-7). */
  const criteriaRead = kind === "verdict" ? await coreClasses(documentId) : null;
  const door = kind === "verdict"
    ? verdictDoorPrepared(blocks, { reference, classes: criteriaRead.classes, refused: criteriaRead.refused, owesRuntime: owes })
    : { drafts: [], commentBlocks: blocks };
  const stamp = shape.stamp ? await stampOf(kind, { documentId, body, comments, names: onIssue }, shape, reference) : null;
  /* The comment this write posts, or none where every block went to the door. */
  const rendered = door.commentBlocks.length
    ? renderedWithin(kind, door.commentBlocks, stamp, { reference, uploads: plan?.upload })
    : undefined;
  /* Asked here as well as in `post`, because a record that cannot be posted must not leave its
     evidence up: the two calls are one refusal a caller can act on and one nothing may skip. Only where
     a comment is rendered, the capability it needs being the comment's. */
  if (rendered !== undefined) refuseIfGated("forge_comments");
  return { uploads: plan?.upload ?? [], said: plan?.said ?? null, rendered, verdicts: door.drafts, runSaid: door.runSaid ?? null,
    tallied: tallied(kind, reference, blocks), ask: await askPrepared(kind, blocks, { documentId, title: body.title, reference }) };
};

const PREPARED = { plan: planPrepared, criteria: criteriaPrepared, note: notePrepared, merged: mergedPrepared, design: designPrepared };

/* Read at the first prepare that asks and never before it: a flag error must cost no call (ISS-65). */
const once = (make) => {
  let held = null;
  return () => (held ??= make());
};

/* Patched from what each write answered, and read again where an effect is in neither answer: the mark's stamp and audit comment, an upload, which moves the attachment set, and a comment whose author the answer left unnamed.
   Beside that read stands a row of this write it did not hand back, and only where something named the author: an authorless row reads to `answered` as a person's reply to a park,
   so one the tracker has not confirmed is left out and the rung reads short rather than moving on a page nobody owns. */
const kept = (posted, back) => posted.filter((one) =>
  (!one.documentId || !back.has(one.documentId)) && Boolean(one.authorDeviceId));

const afterWrites = async (documentId, reference, { issue, page, again, posted }) => {
  if (!again) return { issue, page };
  const read = await commentPage(documentId);
  const back = new Set(read.comments.map((one) => one.documentId).filter(Boolean));
  return {
    issue: (await issueOf(reference)).body,
    page: { comments: [...read.comments, ...kept(posted, back)], cut: cutIn(read) },
  };
};

/* The one order in which a refusal costs nothing already written: every payload judged, then the
   uploads, whose scan is of bytes and cannot be judged earlier, then the fields in one update, which
   caps them all before either is sent, then, where a payload asks a question, the lease renewed, then
   the comments, then the question asked, then the mark. */
const writeRung = async (reference, blocks, { next, patch, flags = [] }) => {
  const issue = once(() => issueOf(reference));
  const page = once(async () => {
    const read = await commentPage((await issue()).documentId);
    return { comments: read.comments, cut: cutIn(read) };
  });
  const planned = [];
  const prepared = [];
  for (const one of blocks) {
    const at = { kind: one.kind, reference, issue, page, planned, next, patch, usage: kindUsage(one.kind) };
    const ready = { kind: one.kind, ...await (PREPARED[one.kind] ?? shapedPrepared)(one.argv, at) };
    planned.push(...(ready.uploads ?? []).map((two) => two.name));
    prepared.push(ready);
  }
  const { documentId, body } = await issue();
  /* Asked once every payload is judged and before the uploads, so a flag error still costs no call and a judge refused here has sent nothing. */
  const judged = judgedPast(reference, blocks.map((one) => one.kind), body, { flags });
  if (judged?.refused) refuse(judged.refused);
  await writerChecked(reference, blocks.map((one) => one.kind), { documentId, body }, page);
  for (const one of prepared) if (one.runSaid) console.error(one.runSaid);
  const read = await page();
  const written = await postRung(prepared, { reference, documentId, body, comments: read.comments, next, patch, judged });
  for (const one of prepared) one.tallied?.();
  if (judged) console.error(judgedSaid(reference, judged));
  const after = await afterWrites(documentId, reference, {
    issue: written.issue,
    page: { comments: [...read.comments, ...written.posted], cut: read.cut },
    again: written.again,
    posted: written.posted,
  });
  const { movedByRecord } = await import("../advance.mjs");
  const holds = judged ? (to) => console.error(moveHeld(reference, to, judged)) : null;
  await movedByRecord(documentId, after.issue, reference, blocks.map((one) => one.kind), after.page,
    body.status, { holds });
  /* A park ends the turn here as it does through advance, whose `park` says why. */
  if (blocks.some((one) => one.kind === "park")) oweRelease(documentId, reference);
};

const criteriaCount = (body) => {
  try {
    return `${criteriaLines(unwrap(body.acceptanceCriteria)).length} criteria`;
  } catch {
    return "no numbered criteria";
  }
};

// cm:why a judge stands in no checkout of the project it judges and is handed a verdict and, on a closed issue, a decision to record, so the aim is taken once here for every kind (ISS-102, ISS-124); docs/cli/one-call-elsewhere.md
const aimed = (typed) => aimedBy(typed, ["record", aimIn(typed).rest[0]].filter(Boolean).join(" ")).rest;

const run = async (typed) => {
  const [kind, reference, ...argv] = aimed(typed);
  if (!kind || wantsHelp([kind])) return console.log(usage());
  const absent = absentSaid("kind", kind);
  if (absent) refuse(`record knows no kind \`${kind}\`, and ${absent}.`);
  if (!KINDS.includes(kind)) refuse(`record knows no kind \`${kind}\`. Kinds: ${KINDS.join(", ")}.`);
  /* `record` answers its own help, so cli.mjs hands the whole tail over and `-h` in the reference
     position was spent as an issue key — the one flag its own refusal could not answer for. */
  if (wantsHelp([reference])) {
    return console.log(kindHelp(kind, { ...capsOf(), ...capsOf("forge_comments") }, await briefGoals()));
  }
  if (!reference) refuse(firstLine(USAGE));
  if (kind === LANDED) return recordLanded(reference, argv);
  if (kind === "review" && argv.includes(REVIEW_ROUTE_FLAG)) return recordReviewRoute(reference, argv);
  const blocks = kindBlocks(kind, argv);
  const finder = blocks.find((one) => SHAPES[one.kind]?.finder);
  if (finder) aloneChecked(finder.kind, reference, argv);
  const { next, patch, rest } = await pullRun(blocks);
  return writeRung(reference, rest, { next, patch, flags: RUN_FLAGS.filter((flag) => argv.includes(flag)) });
};

export const record = async (argv) => {
  leadOnFailure(nothingWritten(`record ${argv[0] ?? ""}${argv[1] ? ` on ${argv[1]}` : ""}`));
  try {
    await run(argv);
  } catch (error) {
    if (error instanceof Refused) fail(error.message);
    throw error;
  }
};
record.answersHelp = true;
