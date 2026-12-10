/* The move and the check it runs: the entry criteria of the next status, checked against the issue's
   record and nothing else. Two callers — this verb, and a record write through `movedByRecord`.
   The rule a status is earned by, stage by stage: `forge guide contract <status>`. */
import { askedInSource, exclusive, firstLine, flags, pullRepeated, wantsHelp } from "../resolve/flags.mjs";
import { aimSaid, fail, leadOnFailure } from "../resolve/settings.mjs";
import { usageOf } from "../resolve/visibility.mjs";
import { AIM_FLAG, aimRefused, aimedBy } from "../resolve/project/aimed.mjs";
import { commentPage, countedShort, creditAfter, cutIn } from "../tracker/comments.mjs";
import { declaredValue, nothingWritten, statusKind, tried, write } from "../tracker/rest.mjs";
import { HELD, LEGACY_STATUSES, statusOfPlace, stepOfPlace } from "../tracker/declared/issue-machine.mjs";
import { unwrap } from "./machine.mjs";
import { writeFields } from "../tracker/field-write.mjs";
import { UNREAD, afterRefused, correctionFor, whyChecked } from "./override.mjs";
import { partsOf, readContract, stageLine } from "../guides/contract.mjs";
import { CLOSES_FROM, PARKS } from "./machine.mjs";
import { citedClauses } from "../spec/checked.mjs";
import { escapesOrphaned } from "../checks/docs/owing-escapes.mjs";
import { Refused, refuse } from "../refusal.mjs";
import { closeIsPlaced, unmetOf } from "./route/close.mjs";
import { issueOf, post } from "./record/thread/posting.mjs";
import { ASKS_A_QUESTION, needsProblem, parkChecked, parkPayload, rehearsePark, waitsFor } from "./park/compose.mjs";
import { NEEDS_INFO, LADDER, SIDE, onNeedsInfo, atLeast, fixReport, namedIn, rungFieldsOf, sameLanding, setForm, viewFrom } from "./earned.mjs";
import { finishes, parkLeft } from "./park/left.mjs";
import { scopeFrom } from "./record/plan-scope.mjs";
import { rungOf } from "../ladder.mjs";
import { hereOf, logEntries, runOf } from "../codex/codex-log.mjs";
import { readsIn, readsSaid, rowsOf } from "../codex/log/reads.mjs";
import { repoRoot } from "../git/repo-root.mjs";
import { laneLines } from "../guides/phases.mjs";
import { stampRemoved, undoForm, unmarkMerged } from "./record/merged.mjs";
import { lastMark, markedCommit } from "./record/judged/mark-read.mjs";
import { REOPEN, checkpointAhead, credentialAhead, deployFor, lookAhead, owedBlock, owedIn, owedSaid, policyFor, reopenDefectForm, reopenProblem, shortfall,
  targetOf, undecidedSaid } from "./route.mjs";
import { FIELD, anothersHold, expiryOf, leaseOf, nextLine, oweRelease, renew } from "./lease.mjs";
import { judgeOwed } from "./lease/judged.mjs";
import { movedHere } from "./lease/after-move.mjs";
import { movedBySaid } from "./earned/moved-by.mjs";
import { coreJudged, withCoreVerdicts } from "./earned/core-verdicts.mjs";
import { coreDesign, withCoreDesign } from "./earned/core-design.mjs";
import { citedOn } from "./route/aboard.mjs";
import { DRAFT } from "../rank/weights.mjs";
import { VOID_FLAG, typedAgain, voidRoute, voidsChecked, voidsInto } from "./park/void-questions.mjs";

export const USAGE = [
  usageOf("advance"),
  "The next status, its entry criteria checked against the issue's record alone, and either the",
  "transition or every missing item beside the one command that supplies it.",
  "",
  "  --owed [--project P]    what the next status is owed, moving nothing, on project P if named;",
  "                          beside --park or --drop, what that park sends and posts or what refuses it",
  "  --next <line>           the step the status it enters starts on, for whoever comes next",
  "  --to <status>           refused unless that status is the next one; a jump is not advancing",
  "  --park <kind> --why W [--needs N] [--evidence E]...  a park record, then its side status",
  "  --drop --why W          park as dropped; refused once the merged mark is set",
  `  --reopen --why W        the tracker's \`${REOPEN}\`, where a finding blocks the change; the finding`,
  "                          and its triage route where the work goes back to",
  "  --cause defect          with --reopen; one of --verdict/--attachment <id> or --live-read <read>",
  "  --unmet <json>          the close's unmet criteria placed: [{\"criterion\":2,\"to\":{\"issue\":\"ISS-9\"}}]",
  "  --set <status> --why W [--needs N]  the status outright, no entry check read, said in the reply",
  "                          and in a correction; refused where the record earns a place already.",
  "                          A place inside in_progress is named whole (in_progress:test). Core's",
  "                          work-evidence check still holds a move to awaiting_release to a branch",
  "                          `forge claim <ref> --pushed` captured, or to the commit on the base",
  "                          branch a merged mark carries",
  `  ${VOID_FLAG} <why>  beside a move to closed or dropped, voids each open question`,
  "",
  "The ladder is core's; each in_progress:<step> is in_progress at that work step:",
  `  ${LADDER.join(" -> ")}`,
  "A move core does not serve from where the issue stands is refused before it is sent.",
  "",
  `Only a move to ${NEEDS_INFO} takes --needs, what would settle the question; --why is why the`,
  "work stopped. A question park given no --needs carries its question record's readings.",
  "",
  `A park kind: ${PARKS.join("|")}.`,
  "What a status is earned by: `forge advance <ref> --owed`, and `forge guide contract <status>`.",
].join("\n");

/* What every correction of a status names as corrected: the issue's own field, which no record holds. */
const STATUS_CORRECTED = "issue:status";

/* Which set could have been a record instead: a rung of the lane the issue has not already passed. A
   side status is a park the caller is choosing and several refusals here send one there; a rung behind
   where it stands is how a landing is walked back, and the drop's own refusal prints that walk. Neither
   is a status anything on the page earns, so neither is worth a page. An issue standing outside the lane
   sits at no rung, so every rung of it is ahead, which is what `atLeast` answers there (ISS-2125). A
   set to `closed` is one too: no advance reaches it, and it stands past every place of the ladder all
   the same, so a record that earns a drop instead is read before it. */
const couldBeEarned = (body, status) => atLeast(status, body.status);

/* Every plain advance is judged on the page, the one into `closed` included: that rung is entered on the verdicts and the folded findings as well as on the release policy, and a page skipped there read a failed verdict as none (ISS-2511). A set reads it only where the record could have earned the status instead.
   Decided here once and marked `unread` on the view, so every later reader of the page asks the view rather than judging the status again. */
const readsTheRecord = (body, given) => (given.set ? couldBeEarned(body, given.set) : true);

/* A bare `in_progress` on a row with no plan is the plan, not the build. The only move that enters
   `in_progress` is open to plan, so when the work step written after it is refused (a confirmation's
   follow-up write, say) the row is left bare, and placeOf reads it as the build though no plan was
   ever approved. Scoped to a row with no plan and no step: a row that carries a plan keeps placeOf's
   reading, so the legacy rule stands for every issue that was built. */
const placedAt = (body) => (body?.trackerStatus === statusOfPlace(HELD.plan) && body.status === HELD.build
  && !body.workState?.step && !unwrap(body.plan) ? { ...body, status: HELD.plan } : body);

const viewOf = async (reference, given) => {
  const { documentId, body: raw } = await issueOf(reference);
  const body = placedAt(raw);
  const cited = () => citedClauses(body);
  if (!readsTheRecord(body, given)) return { ...viewFrom(documentId, body, [], null, null, cited), unread: true };
  const page = await commentPage(documentId);
  /* Only the rehearsal prints the line, so only the rehearsal reads it; and neither read feeds the other. */
  const [deploy, release, judged, design] = await Promise.all([
    given.owed && !given.park && !given.drop ? deployFor(body.plan, body.status) : null,
    policyFor(body.plan, body.status),
    coreJudged(documentId),
    coreDesign(documentId, body.status),
  ]);
  /* Off `cut`, which sizes the issue: a count nobody here can account for is said and sizes nothing. */
  return {
    ...withCoreDesign(withCoreVerdicts(viewFrom(documentId, body, page.comments, cutIn(page), release, cited, deploy), judged), design),
    counted: countedShort(page),
  };
};

/* The move, then the step, through the field writer: a refused move leaves the step where it was,
   and an issue already at the status sends its step alone, the tracker refusing a move to the status
   it is at. A failed step names the move that landed before it. */
const moveSent = (view, status) =>
  statusOfPlace(status) !== statusOfPlace(view.issue.status) || !stepOfPlace(status);

/* Asked before a move up the ladder is sent. An unreadable standing leaves the move to core's own
   transition, which refuses it by name either way, so this is the earlier answer and never the only one. */
const unservedMove = async (view, status) => {
  const key = view.issue.issueId;
  if (!key) return null;
  const standing = await tried("forge_issues", { action: "moves", key });
  const moves = Array.isArray(standing?.moves) ? standing.moves.map((one) => one?.to ?? one) : null;
  const to = statusOfPlace(status);
  if (!moves || moves.includes(to)) return null;
  return `core serves no move from ${statusOfPlace(view.issue.status)} to ${to} for ${key}: the moves it `
    + `serves from where the issue stands are ${moves.length ? moves.join(", ") : "none"}. Nothing was sent.`;
};

const stepped = async (view, ref, status, moved) => {
  const step = stepOfPlace(status);
  const to = moved ? statusOfPlace(status) : null;
  /* A move answered at another status is the caller's to refuse, and no step is written over it. The
     written row leaves out a status that landed as sent, so only one it names is another. */
  const answered = moved?.trackerStatus ?? moved?.status;
  if (moved?.refused || !step || (answered !== undefined && answered !== to)) return moved;
  try {
    await writeFields(view.documentId, [{ field: "workState", value: { step } }],
      { ref, refuse, soft: true, ask: askedInSource(ref, "workState") });
    return { ...(moved ?? {}), status };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return { refused: `the work step \`${step}\` that makes it ${status} did not come back as written: `
      + error.message, landed: to };
  }
};

/* The renew before it is where the line is cleared: the transition is refused before this runs unless the record earns it, and a second lease write would cost three more calls. `said` is what a park adds to the payload; a plain advance sends the status alone and nothing else.
   `soft` is the caller with a record up already, which is one fact and not two: the renewal its own write made a call earlier is not made twice, and the tracker's refusal comes back to it rather than exiting the process, because a second renewal is a second place to exit and exiting there would leave that record claiming a move nothing attempted. */
export const transitionTo = async (view, status, ref, { note = "", next = null, said = null, soft = false, say = console.log, heard = null, by = null } = {}) => {
  if (!soft) await renew(view.documentId, ref, next);
  /* Asked softly whoever the caller is, so the refusal is worded here rather than printed bare by the transport: a refusal that makes a claim about this issue's status is read as true by a run that has nothing beside it to compare, and both statuses it could be compared against are values this call is already holding (ISS-1422). */
  const voided = view.voids ? { voidQuestions: view.voids } : {};
  const sends = moveSent(view, status);
  /* A park and a set carry their own payload and are core's to judge whole; a move up the ladder is
     read against what core serves first. */
  const unserved = sends && !said ? await unservedMove(view, status) : null;
  const moved = unserved ? { refused: unserved } : sends ? await write("forge_issues", { action: "transition",
    documentId: view.documentId, data: { status: statusOfPlace(status), ...(said ?? {}), ...voided } }, undefined, true) : null;
  const answer = await stepped(view, ref, status, moved);
  /* Soft is for the caller that has already written something: it words its own refusal around the record it left behind, so nothing is framed for it here. */
  if (answer?.refused && answer.landed) {
    refuse(`${ref} on ${aimSaid()} moved from ${view.issue.status} to ${answer.landed}, and ${answer.refused}\n`
      + `Read where it stands before writing anything else:\n  forge issue ${ref} --fields status,workState`);
  }
  if (answer?.refused) {
    const route = voidRoute(answer.refused, ref, view.again, view.voids);
    if (soft) return `${answer.refused}${route && `\n${route.trim()}`}`;
    /* A dropped write is not a rejected one, and only the transport knows which it was: told the issue is still where it was, a run would act on a move that may have landed. */
    if (afterRefused(answer.refused).unknown) {
      refuse(`${ref} on ${aimSaid()} read ${view.issue.status} and was asked for ${status}, and the move neither `
        + `landed nor failed cleanly. What came back:\n${answer.refused}\nRead the status before `
        + `writing anything else:\n  forge issue ${ref} --fields status`);
    }
    /* The project too: a move refused on another project's row read as a success when the refusal
       named none (ISS-2910), and the tracker's words below stay whole and last. */
    refuse(`${ref} on ${aimSaid()} is ${view.issue.status} and the move to ${status} was refused, so `
      + `nothing was written.${closeIsPlaced(view, status, ref)}${route} What refused it:\n${answer.refused}`);
  }
  /* The write landed, so what comes back is the tracker's answer and not a failure to detect: the
     branch above is what catches one that did not take. Outside the landing it still refuses. */
  const held = answer?.status ?? answer?.issue?.status;
  if (held && !sameLanding(held, status)) {
    refuse(`The transition answered with status ${held}, not ${status}. Nothing to rely on.`
      + (soft
        ? `\nThe record above it claims ${status} and this issue holds ${held}. Say on the record `
          + `that it did not move:\n  forge record correction ${ref} --corrects ${STATUS_CORRECTED} --moved "the record above `
          + `claims ${status}, which the move answered ${held}" --why <w>`
        : ""));
  }
  heard?.(answer);
  const landed = held ?? status;
  const spelt = landed === status ? "" : `  (asked for ${status}, which this tracker spells ${landed})`;
  scopeFrom(landed, ref, namedIn(view), { leaseUntil: expiryOf(leaseOf(view.issue?.[FIELD])) || undefined });
  say(`${ref}  ${view.issue.status} -> ${landed}${note}${spelt}`);
  await movedHere(view.documentId, ref, say);
  /* `by` is what an earned move says moved it, which only the two earned callers pass: earned/moved-by.mjs. */
  if (by) say(by);
  /* The act that ends the owing is the act that reports what was owed to it: a criterion left
     standing on R-11's escape is owed to this issue, and nothing else ever reads the tree to find
     it. Said here rather than by a later audit because the person who moved it is the one who can
     still say what the clause should point at instead (ISS-2111). */
  for (const said of escapesOrphaned(landed, view.issue.issueId ?? ref)) say(said);
  return null;
};

/* The two writes of one park: the typed `why` travels with the move, which the tracker refuses
   without one (ISS-157), and the status goes first so a refused move leaves no record to disagree
   with it — except at `needs_info`, which the ladder does not hold, so no stamp of it can repair the
   record from the status afterwards and the record is written first (`onNeedsInfo`,
   docs/cli/advance-what-it-sends.md). What that order costs, said by the one route both writers of
   it spend: a move refused after the record went up leaves a page reading as a status the issue does
   not hold, and the transition's own refusal says nothing about the record above it. */
const movedAfterRecord = async (view, ref, status, move) => {
  /* The record's write renewed the lease, so the move does not renew it again — but a handoff between the two is still a handoff, and the move must not be the write that learns it. Asked rather than asserted, and asked softly, because a read that exits here reports a transport and never the record standing above it. */
  const held = await anothersHold(view.documentId, ref);
  if (held) {
    refuse(`the record for ${status} went up and the move was not attempted. ${held.said}\n`
      + (held.unknown
        ? `Whether ${ref} is still this run's could not be read, so nothing was sent to the status. `
          + `Read the lease and make the move, or say on the record that it did not happen:\n  ${setForm(ref, status)}\n`
        : `${ref} changed hands between the two writes, so no write of yours may set its status. `
          + `Take the issue back and move it, or say on the record that it did not happen:\n  forge claim ${ref} --take\n`)
      + `  forge record correction ${ref} --corrects ${STATUS_CORRECTED} --moved "the record above claims ${status}, which was not `
      + `attempted" --why <w>`);
  }
  let refused;
  try {
    refused = await move(true);
  } catch (error) {
    refuse(`the comment for ${status} was posted on ${ref}, and the move after it was refused: ${error.message}`);
  }
  if (!refused) return;
  /* A dropped write is not a rejected one: the transport says so itself, and a message naming the old status either way would send a run to correct a move that may have landed. */
  if (afterRefused(refused).unknown) {
    refuse(`the record for ${status} went up on ${ref}, ${aimSaid()}, and the move neither landed nor failed cleanly. ${refused}\n`
      + `Read ${ref}'s status before writing anything else — the record above claims ${status}, and `
      + `whether the issue holds it is what decides which of these two is owed:\n`
      + `  forge issue ${ref} --fields status\n  ${setForm(ref, status)}`);
  }
  refuse(`${ref} on ${aimSaid()} is still ${view.issue.status}: the record for ${status} went up and the move was `
    + `refused. ${refused}\nThe page above now reads as a status this issue does not hold. `
    + `Move it with the command that was refused, or say on the record that it did not move:\n`
    + `  ${setForm(ref, status)}\n  forge record correction ${ref} --corrects ${STATUS_CORRECTED} `
    + `--moved "the record above claims ${status}, which the move was refused" --why <w>`);
};

/* A move into a side status, with the announcement the tracker writes for it credited in the same breath, for the reason `markMerged` states. It asks softly because it has a record up already, which is the one fact `transitionTo` reads that flag for. */
const moveTo = async (view, ref, status, { note = "", said, credit, heard = null }, soft = false) => {
  const refused = await transitionTo(view, status, ref, { note, said, soft, heard });
  if (refused) return refused;
  await creditAfter(credit, [{ ref, documentId: view.documentId }]);
  return null;
};

export const parkAs = async (view, ref, kind, why, evidence = [], { left = null, asked = null } = {}) => {
  const standing = left ? { left, at: null } : await parkLeft(view, ref);
  const { status, said, body } = parkPayload(view, ref, kind, why, evidence, { left: standing.left, asked });
  const move = (soft = false) =>
    moveTo(view, ref, status, { said, credit: "the park's transition" }, soft);
  if (onNeedsInfo(status)) {
    await post(view.documentId, body, { ref });
    await movedAfterRecord(view, ref, status, move);
    return;
  }
  if (finishes(view, status, standing.at)) {
    await post(view.documentId, body, { ref });
    console.log(`${ref}  ${status} already, with no park record since it moved there: the record is up `
      + `now, naming ${standing.left} as the status it left, and no move was sent.`);
    return;
  }
  await move();
  try {
    await post(view.documentId, body, { ref, renewed: true });
  }
  catch (error) {
    /* The body goes back on stdin: a quoted argument would end on the apostrophes and newlines it holds. */
    refuse(`${ref} moved to ${status} and its park record did not go up: ${error.message}\n`
      + `Nothing on the page now says where it left. Put this body up as it stands:\n\n`
      + `forge comment ${view.documentId} - <<'FORGE_PARK_RECORD'\n${body}\nFORGE_PARK_RECORD`);
  }
};

/* A park sets the issue down, so the run that wrote it has finished its turn on it whatever the kind:
   the lease it held goes back as the call ends, and the run dispatched to the issue next claims it at
   once. Left standing, that lease named a holder minted for the same issue, which the dispatched
   claim reads as a run at work and refuses with no flag to clear it (ISS-2679). Queued by each verb
   that parks — this one twice, and a park record through `forge record` — and never by `parkAs`,
   whose other caller is the landing's and ends no turn of its own. */
const park = async (view, ref, kind, why, evidence, asked = null) => {
  parkChecked(view, ref, kind, evidence);
  await parkAs(view, ref, kind, why, evidence, { asked });
  oweRelease(view.documentId, ref);
};

/* A named target is checked rather than obeyed: the only legal one is where the route says the
   issue goes, which for a reopen is wherever its triage decided. */
export const checkTarget = (to, next, view, ref) => {
  if (!to || to === next || (stepOfPlace(next) && statusOfPlace(next) === to)) return;
  if (LEGACY_STATUSES[to]) {
    refuse(`${to} is no status core holds (ISSUE_STATUS_LEGACY): ${LEGACY_STATUSES[to]} is the place that took it over, and ${next} is next.`);
  }
  if (SIDE.includes(to)) refuse(`${to} is a side status, which a park reaches: forge advance ${ref} --park <kind> --why "<why>".`);
  refuse(`${ref} is ${view.issue.status} and ${next} is next, not ${to}. A jump past a status is refused.`);
};

/* Off this machine's consult log, read where the verb stands: the reads counted are the ones that repository's consults recorded, and a directory in no checkout has none to count. */
const readsAhead = (view, ref) => {
  const root = repoRoot(process.cwd());
  if (!root) return null;
  const rows = rowsOf(logEntries(), { keys: [view.issue.issueId ?? ref], run: runOf(), here: hereOf(root) });
  return readsSaid(readsIn(rows), { ref, rung: rungOf(rungFieldsOf(view)) });
};

/* Printed under the shortfall and under "the record earns it" alike, because the point of it is
   that a run reads it before the status it belongs to is the one being asked for. */
const sayAhead = (view, ref, next) => {
  const report = fixReport(view, ref);
  if (report) console.log(`\n${report}`);
  const reads = readsAhead(view, ref);
  if (reads) console.log(`\n${reads}`);
  console.log("");
  for (const line of laneLines({ status: view.issue.status, fields: rungFieldsOf(view) })) console.log(line);
  const shortly = credentialAhead(view, ref);
  if (shortly) console.log(`\n${shortly}`);
  const captured = checkpointAhead(view, ref);
  if (captured) console.log(`\n${captured}`);
  const said = lookAhead(view, ref);
  if (said) console.log(`\n${said}`);
  console.log(`\n${stageLine(next, partsOf(readContract()))}`);
};

/* Every entry criterion is a presence check, so a shortfall off a read that stopped short is only ever longer than the true one:
   judged rather than refused (ISS-131), and naming no end, the envelope never saying which rows the read missed (ISS-697).
   The two reads part on what a second record would do, so one sentence cannot advise both (ISS-841): a walk that ended short holds a prefix
   and a record written into it lands past the end that walk never reached, while rows the tracker called whole are the rows the next read hands back. Each is written whole rather than opening on a shared clause, they part immediately after the one they would share and a prefix ending in the words its continuation opens with is a repeat neither line shows on its own (ISS-1045). */
const cutSays = (said, ref) =>
  `${said} What the rows read earn, they earn, and anything they say is owed may be a record past `
  + "that prefix, so this shortfall is a ceiling and not a count. Once the thread, read where it is "
  + `whole, shows the record that earns the status, \`forge advance ${ref} --set <status> `
  + `--why "<why>"\` puts that status on with no entry check read and a correction saying so.`;
const countSays = (said) =>
  `${said} What the rows read earn, they earn, and anything they say is owed on rows the tracker `
  + "called whole, so write it again for this status: a record written now is in the rows the next "
  + "read hands back.";

const pageFor = async (documentId, held) =>
  held ?? await commentPage(documentId).then((page) => ({ comments: page.comments, cut: cutIn(page) }));

/* A reading that may fail without the record losing anything, which is the whole of ISS-285. */
const owedAfter = async (documentId, issue, ref, page) => {
  try {
    const { said, changed } = await owedSaid(documentId, issue, page.comments, ref, page.cut);
    if (changed) console.error(said);
  } catch (error) {
    console.error(`what this write now owes could not be read: ${error.message}`);
  }
};

/** The move a record write earns, in that write's own call: this file's own target and entry check
 *  over the record just made, and only where a kind written is one the rung cites — else the status
 *  is moved by whatever write followed the one that earned it. Linear path only, a park and a triage
 *  being routes `owedIn` drops; stderr throughout, stdout being the record. */
export const movedByRecord = async (documentId, rawIssue, ref, kinds, held = null, parkedAt = null, { holds = null } = {}) => {
  const issue = placedAt(rawIssue);
  const page = await pageFor(documentId, held);
  /* An answer is judged at the side status the write found, whatever the issue holds now: at
     needs_info the tracker reads the answer's own comment as the reply and puts the issue back to
     open, and a resume asked for afterwards would start from there and never find the park (ISS-198). */
  const resumes = kinds.includes("answer") && SIDE.includes(parkedAt);
  const standing = resumes ? { ...issue, status: parkedAt } : issue;
  const view = viewFrom(documentId, standing, page.comments, page.cut,
    await policyFor(issue.plan, standing.status), () => citedClauses(issue));
  const routed = resumes || LADDER.includes(issue.status) || issue.status === DRAFT;
  const { next, missing } = routed ? owedIn(view, ref) : { next: null, missing: [] };
  const cited = Boolean(next) && (resumes || citedOn(issue.status, next).some((kind) => kinds.includes(kind)));
  /* `holds` is a write that may not move a status, a judge's past another run's lease, told the move it earned instead. */
  const earns = cited && !missing.length;
  if (earns && holds) holds(next);
  const moves = earns && !holds;
  if (moves) {
    const now = { ...view, issue: { ...view.issue, status: issue.status } };
    const note = resumes ? "  (resumed where its park left it)" : "";
    const by = resumes ? null : movedBySaid(view, next);
    await movedAfterRecord(now, ref, next, (soft) =>
      transitionTo(now, next, ref, { soft, note, say: console.error, by }));
  }
  await owedAfter(documentId, moves ? { ...issue, status: next } : issue, ref, page);
  return { moved: moves ? next : null };
};

/* An ordinary outcome and so no override; the reading is spent before the status moves, not after. */
const reopenTo = async (view, ref, why, cause = null) => {
  const bad = reopenProblem(view, ref);
  if (bad) refuse(bad);
  let count;
  await moveTo(view, ref, REOPEN, {
    said: { reason: whyChecked("advance --reopen", why), ...(cause ?? {}) },
    credit: "the reopen transition",
    heard: (answer) => { count = (answer?.issue ?? answer)?.reopenCount; },
  });
  /* Off the tracker's own answer and never worked out here: each look is stamped with the reopen it
     belongs to, so a shortfall read against the count this call arrived with answers for the look
     before and says the record already earns the fall. No count in the answer, no guess. */
  if (count === undefined || count === null) {
    return console.log(`\nWhat this reopen owes is read against the count the tracker keeps of them, `
      + `and its answer to this move carried none:\n  forge advance ${ref} --owed`);
  }
  const held = { ...view, issue: { ...view.issue, status: REOPEN, reopenCount: count } };
  return shortfall(ref, held, owedIn(held, ref));
};

/* A set is the route for a record that earns nothing, so a record that already earns a move has no use
   for one: taking it there puts a rung on the issue that nothing on its page earned, and the reply says
   only that no check read it, which is the one thing a reader of the row afterwards cannot tell from a
   status somebody paid for. Refused rather than warned, and it names the plain advance and not a second
   set, that being the command the caller wanted (G-01, ISS-2125). Judged only where the view read the
   page: a shortfall read off comments nobody fetched is every item owed, which would refuse nothing and
   read as a record that earns nothing. */
const earnsInstead = (view, ref, status) => {
  if (view.unread) return;
  const held = owedIn(view, ref);
  if (!held.next || held.missing.length || sameLanding(held.next, status)) return;
  refuse(`${ref} is ${view.issue.status} and its record earns ${held.next}, not ${status}. A set is `
    + `the route for a record that earns nothing, and this one earns its next move, so nothing was `
    + `sent. Take what the record earns:\n  forge advance ${ref}`);
};

/* The tracker stamps the merge on a close of its own accord, and a close no landing under this key
   earned has no commit to put beside it: the row then reads as shipped work to whatever joins a run
   to its outcome through that field. This CLI sends the status and the reason alone, so it cannot
   decline the stamp — it reads the answer back and takes the stamp down instead (ISS-2125). What says
   a landing happened here is the page's own merged mark and never the sha beside the stamp, which
   comes back null on every closed row this CLI reads, landed or not. A cut thread is not that
   reading, the mark being possibly behind it, so the stamp is reported and left alone. */
const stampTaken = async (view, ref, answer) => {
  const stamped = (answer?.issue ?? answer)?.mergedAt;
  /* An unread page holds no mark to find, so a set that fetched none would read every stamp as false —
     including the one a walk back to `approved` leaves standing on a change that really did land. */
  if (!stamped || view.unread || lastMark(view.comments) || markedCommit(view)) return null;
  if (!view.whole) {
    return `${ref} came back stamped merged at ${stamped}, and whether a mark of this issue's names a `
      + `landing could not be read past the cut above. Read the thread, and where no mark names one, `
      + `take the stamp down:\n  ${undoForm(ref)}`;
  }
  console.log(`${ref} came back stamped merged at ${stamped}, and no merged mark on its page names a `
    + `landing under this key, so the stamp claims a change nothing here shipped. Taking it down.`);
  /* Asked softly: the status has moved, so a refusal printed bare by the transport would end the call
     with nothing saying what still stands on the row. */
  const answered = await unmarkMerged(view.documentId, ref, { soft: true });
  if (!answered?.refused) {
    console.log(stampRemoved(ref));
    return null;
  }
  /* An answer that never arrived leaves the row's own field the only thing that says whether the
     stamp came down, so neither outcome is claimed here and the read is named instead. */
  if (afterRefused(answered.refused).unknown) {
    return `the merged stamp the tracker wrote on that close neither came down nor failed cleanly: `
      + `${answered.refused}\nWhether the row still carries it is what decides whether anything is `
      + `owed. Read it before writing to this issue again:\n  forge issue ${ref} --fields mergedAt`;
  }
  return `the merged stamp the tracker wrote on that close was not taken down. What refused it:\n`
    + `${answered.refused}\nThe row reads as a landing that never happened, which is what the outcome `
    + `figures join a run to its work by. Remove it:\n  ${undoForm(ref)}`;
};

/* The two writes a landed set owes, neither skipped for the other's failure. The correction is the
   only record that a run went round the ladder and the repair is the only thing that takes a false
   landing off the row, so a refusal of either that returned before the other would leave a run told
   about one problem and holding two (consults 6e172b, 17b76c). Both are attempted, then one refusal
   carries what is outstanding, the correction's own text kept whole as the one naming a body to
   re-post. `stampTaken` reports rather than raises for that reason; the lease check and the credit
   inside `unmarkMerged` raise as they do for its other caller, being about the issue and not the
   stamp. */
const settledAfter = async (view, ref, status, correction, answer) => {
  let held = null;
  try {
    await correction();
  }
  catch (error) {
    if (!(error instanceof Refused)) throw error;
    held = error.message;
  }
  const stamp = await stampTaken(view, ref, answer);
  if (!held && !stamp) return;
  refuse([held, stamp && `${ref} is ${status}${held ? "" : " and its correction is on the record"}, `
    + `and ${stamp}`].filter(Boolean).join("\n\n"));
};

/* The status set with nothing earning it, its name judged against what `declaredValue` declares and the record against whether it already earns the move (`earnsInstead`), with the reply and the correction saying no entry check read it. A side status is reached with the payload the tracker demands of one, so `--set` writes what a park writes and skips only the entry checks. */
const setStatus = async (view, ref, status, why, asked) => {
  /* Declaring a name is what would otherwise let it through, `declaredValue` being the only check of the name a set passes, so the kind beside the name in that same table is what refuses — and each refusal names where the caller goes instead of what it may not write (ISS-1022, consult 8736c3 F1; ISS-1043). */
  const kind = statusKind(status);
  if (kind?.replacedBy) {
    refuse(`\`${status}\` is no status core holds: it refuses the name ISSUE_STATUS_LEGACY, and \`${kind.replacedBy}\` `
      + `is the place that took it over, so nothing was sent. Setting that place writes a status no entry `
      + `check read:\n  ${setForm(ref, kind.replacedBy)}`);
  }
  if (kind?.heldAt) {
    refuse(`\`${status}\` is a status core holds at a work step, and a set names which: ${kind.heldAt.join(", ")}. `
      + `Nothing was sent:\n  ${setForm(ref, kind.heldAt[0])}`);
  }
  const said = whyChecked("advance --set", why);
  const near = declaredValue("forge_issues", "status", status);
  if (near) refuse(`${near} That set is what the route table declares this tracker takes. Nothing was sent.`);
  earnsInstead(view, ref, status);
  const moved = `the status set to \`${status}\` by \`forge advance --set\`, from `
    + `\`${view.issue.status}\`, with no entry check read`;
  let answered = null;
  const move = async (soft = false) => {
    const refused = await moveTo(view, ref, status,
      { note: "  (set, unearned)", said: { reason: said, ...waitsFor(status, Boolean(asked)), ...(asked ? { needs: asked } : {}) }, credit: "the set transition", heard: (answer) => { answered = answer; } }, soft);
    if (refused) return refused;
    console.log(UNREAD);
    return null;
  };
  /* The route that writes its record first is the one route no repair can follow: its status is
     `needs_info`, which the lane does not hold, so `couldBeEarned` is false there and no stamp of it is
     ever this verb's to read. */
  if (onNeedsInfo(status)) {
    await correctionFor(view.documentId, ref, moved, said, { done: false, corrects: STATUS_CORRECTED });
    return movedAfterRecord(view, ref, status, move);
  }
  await move();
  return settledAfter(view, ref, status,
    () => correctionFor(view.documentId, ref, moved, said, { corrects: STATUS_CORRECTED }), answered);
};

export const nextHeld = (view) => leaseOf(view.issue?.[FIELD])?.next ?? null;

/* Both names are in argv, so a --needs the tracker would mint nothing from is turned away in the parse — before an endpoint is resolved and before a credential is spent — rather than dropped on the way to a payload. */
const needsChecked = (given, ref) => {
  if (given.needs === undefined) return null;
  if (given.park !== ASKS_A_QUESTION && given.set !== NEEDS_INFO) {
    refuse(`--needs is what would settle the question, and only a move to ${NEEDS_INFO} mints `
      + `the answer box that carries it. The two calls that reach it:\n`
      + `  forge advance ${ref} --park ${ASKS_A_QUESTION} --why "<why>" --needs "<what would settle it>"\n`
      + `  ${setForm(ref, NEEDS_INFO)} --needs "<what would settle it>"`);
  }
  const text = given.needs.trim();
  const bad = needsProblem(text);
  if (bad) refuse(`--needs ${bad}. Nothing was sent.`);
  return text;
};

const DEFECT_EVIDENCE = { verdict: "verdictId", attachment: "attachmentId", "live-read": "liveRead" };

/* The cause and evidence a reopen carries, built here so a shape the CLI can judge — evidence without
   a cause, two forms of it, a cause on no reopen — is refused before a credential is spent, and the
   rest (the cause's own value, whether evidence is owed, an id core cannot resolve) rides to core,
   whose refusals the transition relays by name (ISS-45). */
const causeOf = (given, ref) => {
  const picked = exclusive(given, Object.keys(DEFECT_EVIDENCE), "advance",
    `forms of evidence for --cause: one names a verdict, one an attachment, one what was read live. ${reopenDefectForm(ref)}`);
  if (given.cause === undefined) {
    if (picked.length) {
      refuse(`--${picked[0]} is evidence for \`--cause\`, which this call did not give. Name the cause:\n  ${reopenDefectForm(ref)}`);
    }
    return null;
  }
  if (!given.reopen) refuse(`--cause rides a --reopen; no other move here records one.\n  ${reopenDefectForm(ref)}`);
  const evidence = picked.length ? { [DEFECT_EVIDENCE[picked[0]]]: given[picked[0]] } : null;
  return { cause: given.cause, ...(evidence ? { evidence } : {}) };
};

const readFlags = (rest, ref) => {
  const pulled = pullRepeated(rest, "--evidence", "advance", { usage: USAGE });
  const given = flags(pulled.rest, "advance", ["--owed", "--drop", "--reopen"], { usage: USAGE });
  const evidence = pulled.values;
  const [wrote] = exclusive(given, ["park", "drop", "set", "reopen"], "advance",
    "forms: a drop is the park kind `dropped`, --reopen is the one status a finding earns, and --set names the status outright; a park goes where its kind says");
  const writes = wrote !== undefined;
  if (given.owed && (given.set || given.reopen)) {
    refuse("--owed moves nothing: it rehearses a park or a drop, and --set and --reopen write with no rehearsal. Ask for one.");
  }
  if (writes && given.to) refuse("--to names the status to advance to; --set and a park each say where they go.");
  if (writes && !given.why) refuse(`--${wrote} needs --why: `
    + "the reason is what the record carries about it.");
  if (given.why && !writes) refuse("--why belongs to --park, --drop or --set; nothing else here takes a reason.");
  if (evidence.length && !writes) refuse("--evidence belongs to the park record; a check reads the evidence already on the issue.");
  const asked = given.next !== undefined;
  if (asked && given.owed) refuse("--owed moves nothing and --next is a write. Ask for one.");
  if (asked && writes) refuse("a park says what it waits for in --why; the claim that resumes it sets --next.");
  if (given.unmet !== undefined && (writes || given.owed)) {
    refuse("--unmet rides the close a plain advance makes from awaiting_release, and nothing else here sends it.");
  }
  return { ...given, unmet: unmetOf(given.unmet), evidence, cause: causeOf(given, ref), needs: needsChecked(given, ref), next: nextLine(given.next), voids: voidsChecked(given) };
};

// cm:why --owed moves nothing and is aimed, a move is not: docs/cli/one-call-elsewhere.md (ISS-119)
const aimedAt = (typed) => (typed.includes("--owed")
  ? aimedBy(typed, "advance").rest
  : aimRefused(typed, `advance: ${AIM_FLAG} aims \`--owed\`, which moves nothing, and this call moves the issue. `
    + "A status is moved from a checkout of its own project, whose lease and worklog the move writes. Nothing was sent."));

const run = async (typed, readAs, lifts) => {
  if (!typed.length || wantsHelp(typed)) return console.log(USAGE);
  const [ref = "--", ...rest] = aimedAt(typed);
  if (ref.startsWith("--")) refuse(`advance takes the issue first. ${firstLine(USAGE)}`);
  const given = readFlags(rest, ref);
  const view = { ...(await viewOf(ref, given)), lifts, voids: given.voids, again: typedAgain(typed) };
  const left = nextHeld(view);
  if (given.owed && left) console.log(`Next, as the last write left it: ${left}`);
  const judging = given.owed ? judgeOwed(ref, view.issue) : null;
  if (judging) console.log(judging);
  if (!view.whole) console.log(cutSays(view.cut, ref));
  if (view.counted) console.log(countSays(view.counted));
  if (given.set) return setStatus(view, ref, given.set, given.why, given.needs);
  if (given.reopen) return reopenTo(view, ref, given.why, given.cause);
  if ((given.park || given.drop) && given.owed) {
    return rehearsePark(view, ref, given.park ?? "dropped", given.why, given.evidence, given.needs);
  }
  if (given.park || given.drop) {
    return park(view, ref, given.park ?? "dropped", given.why, given.evidence, given.needs);
  }
  const { next, missing, resumed, park: routed, undecided = false } = targetOf(view, ref);
  checkTarget(given.to, next, view, ref);
  if (given.unmet && next !== "closed") {
    refuse(`--unmet rides the close from ${CLOSES_FROM}, and ${ref} is ${view.issue.status}, so ${next} is next. Nothing was sent.`);
  }
  voidsInto(view, next, routed);
  // cm:why an --unmet close places the criteria the shortfall names, and core judges whether it placed each one (forge ISS-1062)
  if (missing.length && !(given.unmet && next === "closed")) {
    shortfall(ref, view, { next, missing, undecided });
    /* Asked what is owed, the answer is the answer; asked to move, the same list is a refusal. */
    if (!given.owed) {
      return fail(`${missing.length} item(s) owed ${undecided ? `first: ${undecidedSaid(next)}` : `before ${next}`}.`);
    }
    return sayAhead(view, ref, next);
  }
  if (given.owed) {
    for (const line of owedBlock(view, ref, { next, missing })) console.log(line);
    return sayAhead(view, ref, next);
  }
  /* The triage that puts the expectation outside the specification writes its park here, because a
     park is a record and a status and the route decided both from the triage the record holds. */
  if (routed) {
    await parkAs(view, ref, routed.kind, routed.why, [], { left: routed.left });
    return oweRelease(view.documentId, ref);
  }
  /* Both notes, where a form resumed a park: what moved it and what was typed to move it are two
     facts, and dropping either leaves the line answering a question nobody asked. */
  const note = `${resumed ? "  (resumed where its park left it)" : ""}`
    + `${readAs ? `  (read as ${readAs} ${ref})` : ""}`;
  return transitionTo(view, next, ref, { note, next: given.next ?? null, by: resumed ? null : movedBySaid(view, next),
    said: given.unmet ? { unmet: given.unmet } : null });
};

/** `lifts` is the id of a park comment the caller has already proved is the landing's own conflict
 *  park, answered by the head it just captured; no flag sets it (park/blocked.mjs). */
export const advance = async (argv, { readAs = null, lifts = null } = {}) => {
  /* --owed reads, so it leads with where the issue stands; every other call writes a move, a park or
     a status. */
  leadOnFailure(argv.includes("--owed") ? null : nothingWritten(`advance${argv[0] ? ` ${argv[0]}` : ""}`));
  try {
    await run(argv, readAs, lifts);
  } catch (error) {
    if (error instanceof Refused) fail(error.message);
    throw error;
  }
};
advance.answersHelp = true;
