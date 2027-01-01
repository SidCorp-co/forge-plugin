/* The pick: the lease a run takes before it writes anything, and the reclaim of one a dead run left
   behind. It moves no status of its own and posts no record: a park is `forge record park`'s. The one
   exception is `--ready`'s own lift of a landing-authored conflict park, which answers a status write
   the landing made and this call is the one place positioned to pair it with (ISS-2832).
   docs/cli/claim.md. */
import { flags, pullRepeated, wantsHelp } from "../resolve/flags.mjs";
import { MINTED, holderSourced, sessionOf } from "../resolve/config.mjs";
import { seatAsked } from "./lease/seat-asked.mjs";
import { fail, Refusal, refusing } from "../resolve/settings.mjs";
import { Refused } from "../refusal.mjs";
import { usageOf } from "../resolve/visibility.mjs";
import { documentIdOf } from "../tracker/issues.mjs";
import { scoped } from "../tracker/rest.mjs";
import { asksIndependent, landsOn, releasePolicy } from "../tracker/project-config.mjs";
import { commentPage, cutIn, mustBeShown } from "../tracker/comments.mjs";
import { isCommit, sameCommit, shortSha } from "../tracker/evidence.mjs";
import { SIDE, namedIn, parkThatSet, rungFieldsOf, viewFrom } from "./earned.mjs";
import { isConflictPark } from "./landing/conflict-park.mjs";
import { owedBlock, owedIn, policyFor } from "./route.mjs";
import { DRAFT } from "../rank/weights.mjs";
import { dropScope, scopeFrom } from "./record/plan-scope.mjs";
import { profileOf } from "../brief/waived.mjs";
import { finishedAtHead, laneLines, openingLines, workLines } from "../guides/phases.mjs";
import { kindsHeld } from "./record/page.mjs";
import { OPEN_KEPT, droppedHead, merged, patchFrom, saidWritten, worklogFor, worklogOf, workNow } from "./worklog.mjs";
import { batchPatch, batchSaid } from "./lease/batch.mjs";
import {
  LANDING_BUILDER_OWED,
  LANDING_HEAD_OWED,
  LANDING_JUDGED,
  LANDING_MARKED,
  LANDING_QA_OWED,
  LANDING_RECONCILED,
  LANDING_RECORDS_OWED,
  LANDING,
  landingLine,
  takeRoute,
  landingOf,
} from "./landing/checkpoint.mjs";
import { commandAt } from "./machine.mjs";
import { REBUILT_FORM, handWrittenOf } from "./landing/reconstruction.mjs";
import { answerRefusal, bothOwed, readyCheckpoint, rebuiltCheckpoint, recaptureRefusal, reworkRefusal, unbuiltRefusal } from "./landing/written.mjs";
import { finishLanded } from "./landing/landed.mjs";
import { recordsWalked } from "./landing/statuses.mjs";
import { readyChecks, readyChecksLines, runReadyChecks } from "./landing/ready-checks.mjs";
import { unpushedRefusal } from "./landing/pushed.mjs";
import { reviewReadyRefusal } from "./landing/review-ready.mjs";
import {
  MECHANISM,
  MINUTES,
  MINUTES_ASKS,
  RECLAIM,
  STOPPED,
  UNHELD,
  anybodysAt,
  LAPSE_FRESH,
  LAPSE_UNORDERED,
  claimRefusal,
  claimed,
  describe,
  expiryOf,
  FIELD,
  freeRefusal,
  HOLDING,
  heldBy,
  landingSaved,
  lapseUnproven,
  leaseOf,
  nextLeft,
  nextLine,
  nothingWorked,
  oweRelease,
  reclaimRefusal,
  setLease,
  stateOf,
  takeableFree,
  writeRefusal, HANDED,
  unheldRefusal,
} from "./lease.mjs";
import {
  RECLAIMS_BEFORE_PARK, historyLine, leftOutOf, overWhom, reclaimsOf, tookWhy,
} from "./lease/reclaims/crash-park.mjs";
import { takeLease, takeRefusal } from "./lease/take/takeover.mjs";
import { handedOn, handedSaid, notHandedHere, sharedHolder, sharedHolderSaid } from "./lease/dispatched.mjs";
import { holderGoneSaid, workUnder } from "./lease/holder.mjs";
import { workingRefusal } from "./lease/working.mjs";
import { unreadSaid } from "./lease/unread-flags.mjs";
import { GIVE_BACK, TURNS, giveBack, giveBackBeside, stoppedHeldRefusal } from "./lease/give-back.mjs";
import { bandWith, straddleSaid, straddles, unplaceable } from "../wire/shared-clock.mjs";

const MAX_MINUTES = 24 * 60;

/* The opening above the lane, because a run handed an issue past `open` redoes the phases behind it otherwise, through the renderer `forge resume` prints so the two cannot say different things about one record. Both printers are exported so a case reads what each verb prints rather than what that renderer returns, a renderer nobody prints passing every case that asks it for lines (ISS-804). */
export const advisory = (status, fields, held, work = null, finished = [], leaseSaid = heldBy()) => {
  for (const line of openingLines(status, held, work, finished)) console.log(line);
  console.log("");
  for (const line of laneLines({ status, fields })) console.log(line);
  console.log(`\n${MECHANISM} ${leaseSaid}`);
};

/* The rung the lane is printed at is the effective one — the field, every correction that climbs and the cut rule — so this is the one read this verb makes for something other than the lease, and it is made after the writes and softly: a hard read's own failure exits the process, which would take a claim that had already landed down with it, and a page that does not read back is owed a line and not the claim. Unread, it is read as a cut page is, which is the rung that owes most (docs/cli/the-ladder.md). */
const UNREAD = { plan: null, moved: [], whole: false, complexity: null };

/* The worklog is handed in and not read off the issue, which was fetched before this claim's own write: each route passes what it wrote, the two hand-backs writing none, and a page that did not read back still names the branch. */
/* `landing` is the checkpoint this call wrote, where it wrote one: the issue was fetched before the write, and the opening narrows the phase owed by the head that checkpoint names (ISS-2439). */
const advise = async (documentId, fetched, held = null, landing = undefined) => {
  const issue = landing === undefined ? fetched : { ...fetched, [FIELD]: { ...fetched[FIELD], [LANDING]: landing } };
  const work = await workNow(held);
  const leaseSaid = heldBy(documentId);
  const [page, gated] = await Promise.all([commentPage(documentId, true), profileOf()]);
  if (page?.refused) {
    console.log(`This issue's comment page did not read back, so no phase is named as passed and the `
      + `lane below is printed at the rung an unread page owes: ${page.refused}`);
    return advisory(issue.status, UNREAD, [], work, [], leaseSaid);
  }
  const drafted = issue.status === DRAFT;
  const view = viewFrom(documentId, issue, page.comments, cutIn(page), drafted ? await policyFor(issue.plan, issue.status) : null);
  scopeFrom(issue.status, issue.issueId, namedIn(view), { leaseUntil: expiryOf(leaseOf(issue[FIELD])) || undefined,
    profile: gated.profile ?? null });
  advisory(issue.status, rungFieldsOf(view), kindsHeld(view), work, finishedAtHead(view), leaseSaid);
  /* At a side status the lane above is empty, so where the way back is refused the refusal is what
     the claimant acts on: it names the record that finishes a park whose record did not go up. At
     `draft` it is empty too, and the owed block is the one place the move onto the ladder is named,
     so a dispatched run learns it from the claim rather than from a second call (ISS-3093). */
  const ref = issue.issueId ?? documentId;
  const owed = SIDE.includes(issue.status) || drafted ? owedIn(view, ref) : null;
  if (drafted) console.log(`\n${owedBlock(view, ref, owed).join("\n")}`);
  else if (owed?.refused) console.log(`\n${owed.refused}`);
};

export const USAGE = [
  usageOf("claim"),
  "The lease on an issue: a holder, a renew time, a duration and the claims before it.",
  "",
  `  --minutes <n>   how long the lease runs from now, instead of ${MINUTES}`,
  `  ${STOPPED}       a lapse, work, or an earlier run: the run the lease named stopped`,
  `  ${UNHELD}        no run is on it: take it anyway`,
  `  ${GIVE_BACK}     this run's own lease, handed back`,
  "  --next <line>   the next run's first step; a status move clears the line, not the lease",
  "  --pushed        the branch, head, base and files touched, off git now",
  "  --review        the last codex consult, its findings and what it owes, off the log",
  `  --open <line>   a scratch decision or dead end, appended; past ${OPEN_KEPT} the oldest goes`,
  "  --ready         with --pushed: `ready`, from a builder's turn or `done`",
  "  --take          the lease where the checkpoint names your turn",
  "  --judged        the QA turn handed back, from `qa-owed` or from none, and the lease with it",
  "  --reconciled <sha>  the builder's turn handed back, from `builder-owed` at that sha",
  "  --recorded      the records turn handed back, from `records-owed`",
  "  --landed        the landing over, from `ready` or `head-owed`: base has it",
  "  --rebuilt sha --deployment sha|--undeployed  a late checkpoint, or over `done`",
  "",
  "--pushed, --review and --open write the worklog beside the lease, which `forge resume` reads",
  "first; no capture is automatic. What a checkpoint holds: docs/cli/the-checkpoint.md.",
  "",
  nothingWorked(),
  "",
  MINUTES_ASKS,
  "",
  MECHANISM,
].join("\n");

const minutesFrom = (raw) => {
  if (raw === undefined) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > MAX_MINUTES) {
    fail(`--minutes takes an integer from 1 to ${MAX_MINUTES}, not \`${raw}\`.`);
  }
  return value;
};

/* The line taken over from is not the line taken on: printing the incoming one as the last
   holder's would say the dead run left a note its successor wrote. A take is a handoff too, and so
   is a claim on a field that lost its holder and kept the line. */
export const HANDOFF = new Set(["reclaim", "take", "handed", "unheld"]);

/* The word a claim's grant line prints under, by the state of the lease it found; a state naming none
   prints RENEWED. The eval joins a run to its issue by these words and no others, so the suite holds
   every one of them to the list that join counts. */
export const RENEWED = "renewed";
export const howsFor = ({ unheld, handed }) => ({ free: unheld ? "unheld" : "claim", live: HANDED,
  expired: RECLAIM, gone: handed ? HANDED : RECLAIM, mine: null, lapsed: null });

export const nextLines = (how, left, taken) => [
  HANDOFF.has(how) && left ? `Next, left by the run before: ${left}` : null,
  taken && taken !== left ? `Next: ${taken}` : null,
].filter(Boolean);

/* Off the same capture the worklog took, so the head the checkpoint calls judged is the head the review was
   taken at. The paths and not the count: what the lander compares with what the landing moved is a list, and
   a capture that read no diff is a checkpoint nobody can land, which is why the guard reads the diff. */
/* The hand-back of a judge whose verdicts came before any landing, the ordinary case wherever a deployment is judged rather than a merge: there is no checkpoint, so there is no turn to move and none is written, and the lease is the whole of what such a judge is holding. The lease is read here because no landing write follows to read it, and a caller holding nothing is owed the claim that takes the issue rather than a release that would free another run's (ISS-1429). */
const handBackUnlanded = async (documentId, ref, status, context, holder) => {
  const lease = leaseOf(context);
  const state = stateOf(lease, holder);
  if (state === "free") fail(freeRefusal(ref, status, context));
  if (!HOLDING.includes(state)) fail(writeRefusal(state, ref, lease));
  /* The one arm that queues the give-back having written nothing before it, so the settling write skips the check every other write of this process has already spent (ISS-1715). */
  await mustBeShown([{ ref, documentId }]);
  oweRelease(documentId, ref);
  console.log(`${ref}  judged: no landing checkpoint, so no turn was moved and none was written.`);
  return console.log(`The verdicts on the record are the judgement, so nothing more of ${ref} is `
    + `this run's. The lease goes back as this call ends, and the run after it claims with no wait.`);
};

/* The one route out of `qa-owed`, and the reason the state is not a dead end: the judge writes its
   verdicts as any run does and then says the turn is over, which is all this writes. What those
   verdicts have to carry is the contract's at `in_progress:release` and not this claim's to re-judge — a judge
   refused here could neither hand back nor be replaced. docs/cli/the-checkpoint.md. */
const handBack = async (documentId, ref, status, context, holder) => {
  const landing = landingOf(context);
  if (!landing) return handBackUnlanded(documentId, ref, status, context, holder);
  if (landing.state !== LANDING_QA_OWED) {
    fail(`claim --judged ends the QA turn, and the landing checkpoint on ${ref} reads `
      + `\`${landing.state}\`: the turn is handed back from \`${LANDING_QA_OWED}\` `
      + `and from no other state. Read where the landing is:\n  forge resume ${ref}`);
  }
  /* The same independence `--take` is refused by one move earlier, asked of the same function so the
     two cannot drift: ending the turn writes the judge onto the checkpoint, which a build reaching
     here under its own id would sign as an independent judgement of its own work. */
  const mine = holderSourced();
  const refused = takeRefusal(ref, landing, holder, leaseOf(context),
    { source: mine.id === holder ? mine.source : null });
  if (refused) fail(refused);
  const saved = await landingSaved(documentId, ref, { state: LANDING_JUDGED, judge: holder });
  oweRelease(documentId, ref);
  console.log(`${ref}  judged: ${landingLine(saved)}`);
  console.log(`The verdicts on the record are the judgement, so nothing more of ${ref} is `
    + `this run's. The lease goes back as this call ends, and the landing takes it from here:\n`
    + `  ${takeRoute(ref)}`);
  return saved;
};

/* The other route out, the same shape as the hand-back above. What is its own is the sha: the
   candidate the checkpoint names proves which one was read rather than the run's word for it. Seven
   digits or forty, the checkpoint's own string stored, since the promotion compares that. */
const reconcile = async (documentId, ref, context, holder, given) => {
  const landing = landingOf(context);
  if (landing?.state !== LANDING_BUILDER_OWED) {
    fail(`claim --reconciled ends the builder's turn, and the landing checkpoint on ${ref} reads `
      + `\`${landing?.state ?? "nothing at all"}\`: the turn is handed back from `
      + `\`${LANDING_BUILDER_OWED}\` and from no other state. Read where the landing is:\n`
      + `  forge resume ${ref}`);
  }
  if (!isCommit(given)) {
    fail(`claim --reconciled takes the sha of the candidate the landing built, of 7 to 40 hex `
      + `digits, and \`${given}\` is not one. The checkpoint names it:\n  forge resume ${ref}`);
  }
  if (!sameCommit(given, landing.candidate)) {
    fail(`the checkpoint on ${ref} names the candidate `
      + `${shortSha(landing.candidate) || "nothing at all"} and this reconciliation names `
      + `${shortSha(given)}. The branch came back because the landing's merge moved `
      + `${landing.moved || "a path of this change"}, so what is owed is a reading of that candidate `
      + `and nothing else is accepted for it:\n  forge claim ${ref} --reconciled ${landing.candidate}`);
  }
  /* The same independence `--judged` asks of the same function, so the two hand-backs cannot come to
     disagree about who may write one: at this state it is the builder the checkpoint names, and a
     wave's shared id is not proof of being it where the write would replace a live lease. */
  const mine = holderSourced();
  const refused = takeRefusal(ref, landing, holder, leaseOf(context),
    { source: mine.id === holder ? mine.source : null });
  if (refused) fail(refused);
  /* After the independence check and not before it: the push this names is the builder's own to
     make, and a run the state does not license is owed whose turn it is. docs/cli/the-takeover.md. */
  const gone = droppedHead(landing.branch, landing.head);
  if (gone?.dropped) {
    fail(`${landing.branch} no longer carries ${shortSha(landing.head)}, the head this landing was `
      + `judged at: in this checkout that branch stands at ${shortSha(gone.tip)}, which does not `
      + `reach it. What lands is the judged head, so moving the branch changes nothing the landing `
      + `merges and orphans the commit it fetches. Put that head back, from whichever tree holds it, `
      + `then read the branch here again — this refusal is off the ref below and a push made in `
      + `another checkout leaves it saying what it says now:\n`
      + `  git push --force-with-lease=${landing.branch}:${gone.tip} origin `
      + `${landing.head}:refs/heads/${landing.branch}\n`
      + `  git fetch origin ${landing.branch}\n`
      + `  forge claim ${ref} --reconciled ${landing.candidate}\n`
      + `Where the branch as it now stands is your answer to the candidate rather than a reading of it, `
      + `that head is captured instead, reviewed and, where this run is the judge, judged — the landing `
      + `builds its candidate again from it:\n  forge claim ${ref} --pushed --ready`);
  }
  const saved = await landingSaved(documentId, ref,
    { state: LANDING_RECONCILED, reconciled: landing.candidate });
  console.log(`${ref}  reconciled: ${landingLine(saved)}`);
  console.log(`The candidate ${shortSha(landing.candidate)} is what this run says it read, `
    + `and the landing promotes that commit and no other, so nothing more of ${ref} is this run's. `
    + `The landing takes it from here:\n  ${takeRoute(ref)}`);
  return saved;
};

/* The two states a records turn returns to, written out one apiece rather than composed, because the
   table that reads which states a verb writes reads the source for the state's own spelling and a
   name assembled at run time is a state it cannot see. The `owed` field is cleared with the move: it
   answers where this turn came from and nothing once the turn is over. */
const RETURNS = {
  [LANDING_MARKED]: { state: LANDING_MARKED, owed: "" },
  [LANDING_JUDGED]: { state: LANDING_JUDGED, owed: "" },
};

/* The third route out, the same shape as the two above. It reads no record back — a hand-back its own
   holder could be refused is a state nobody can leave — so an empty one is the walk's, which the
   caller runs straight after it. the-turn.md. */
const handRecords = async (documentId, ref, context, holder) => {
  const landing = landingOf(context);
  if (landing?.state !== LANDING_RECORDS_OWED) {
    fail(`claim --recorded ends the builder's records turn, and the landing checkpoint on ${ref} `
      + `reads \`${landing?.state ?? "nothing at all"}\`: the turn is handed back from `
      + `\`${LANDING_RECORDS_OWED}\` and from no other state. Read where the landing is:\n`
      + `  forge resume ${ref}`);
  }
  const back = RETURNS[landing.owed];
  if (!back) {
    fail(`the checkpoint on ${ref} reads \`${LANDING_RECORDS_OWED}\` and names `
      + `\`${landing.owed || "nothing at all"}\` as the state the turn came from, which is not one `
      + `a landing hands records back from. Read where the landing is:\n  forge resume ${ref}`);
  }
  /* The lander that offered this turn still holds the lease it wrote the offer under, so state alone
     would let it take the turn back before the builder had answered a thing. */
  const mine = holderSourced();
  const refused = takeRefusal(ref, landing, holder, leaseOf(context),
    { source: mine.id === holder ? mine.source : null });
  if (refused) fail(refused);
  const saved = await landingSaved(documentId, ref, back);
  console.log(`${ref}  recorded: ${landingLine(saved)}`);
  console.log(`The records this turn was handed back for are on the issue, so the statuses they `
    + `earn are walked here rather than by a second landing call:`);
  return saved;
};

/* The turn is read before anything is written, because this is the one claim that may take a live
   lease: a take the state does not name is refused and no field is touched. */
const takeTurn = async (documentId, ref, issue, context, { holder, source, minutes, line, patch }) => {
  const landing = landingOf(context);
  const left = leaseOf(context)?.next ?? null;
  const taken = await takeLease(documentId, ref, context, { holder, minutes, line, patch, status: issue.status });
  console.log(`${ref}  take: ${describe(taken, source)}`);
  console.log(landingLine(landing));
  for (const one of nextLines("take", left, taken.next)) console.log(one);
  return taken;
};

/* A park this landing wrote of its own account is answered by the head this call just captured, so
   `--ready` lifts it back to the status it left in the same call rather than leaving the checkpoint
   read `ready` over an issue a park still holds, which is the gap the next landing found refused with
   no route out (ISS-2832). A park of another kind, or one this landing did not write, keeps its own
   answer route and is named rather than touched. Returns the issue with its status moved, where the
   lift landed, or null where nothing of it changed. `view` is the page `claim` read for a `--ready`
   over a side status, which is the only call that reaches past the first line. */
const liftedIfOwn = async (ref, issue, view, checkpointHead) => {
  if (!SIDE.includes(issue.status)) return null;
  const parkedAt = issue.status;
  const held = parkThatSet(view, parkedAt);
  if (!held || !isConflictPark(held.record.fields, checkpointHead)) {
    console.log(`${ref} is still ${parkedAt}${held
      ? `, parked as \`${held.record.fields.kind}\` by a park this landing did not write`
      : ""}: a landing refuses to start until it is answered.\n  forge advance ${ref}`);
    return null;
  }
  const { advance } = await import("./advance.mjs");
  try {
    await refusing(() => advance([ref], { lifts: held.comment.documentId ?? held.comment.id }));
    return { ...issue, status: held.record.fields.left };
  } catch (error) {
    if (!(error instanceof Refusal) && !(error instanceof Refused)) throw error;
    console.log(`${ref} is still ${parkedAt}: the park this landing wrote did not lift. ${error.message}`);
    return null;
  }
};

/* Said and never done, for the reason the threshold carries in crash-park.mjs: past it the caller reads the history and the park command, and decides. */
const reclaimLines = (ref, lease, status) => {
  const count = reclaimsOf(lease, status);
  const left = leftOutOf(lease, status)
    .map(({ why, verb, count: out }) => ` ${out} reclaim(s) of ${status} ${verb} ${why}, and are not counted.`).join("");
  const took = tookWhy(lease);
  const said = took
    ? `This reclaim of ${status} ${took.verb} ${took.why}, so it counts for none: ${count} counted at ${status}.${left}`
    : `Reclaim ${count} of ${status}: the lease before this one lapsed without being handed on.${left}`;
  if (count <= RECLAIMS_BEFORE_PARK) return [said];
  const over = overWhom(lease, status);
  /* Into the command only where the id cannot break the quoting a caller pastes it in; the line beside it names the run either way. */
  const whom = over && /^[\w.:@+-]+$/u.test(over.holder) ? `, the last over ${over.holder}` : "";
  return [said,
    `Claims at ${status}: ${historyLine(lease, status)}`,
    over ? `The last counted reclaim went over ${over.holder}, whose line was: ${over.next ?? "none, it left no line"}` : null,
    `This claim moved no status. Where ${status} is where runs die rather than where retried dispatches `
      + `and readings stopped, set it down for a person:\n  forge record park ${ref} --kind crashed `
      + `--why "${count} reclaims of ${status}${whom}: <what you read that says the runs died here>"`].filter(Boolean);
};

/* The flags that cannot be typed together, refused before anything is read or written; returns the
   turn flags given, which the capture line at the end reads. */
const turnsAlone = (ref, given) => {
  /* Read where it is written or refused where it is not: both say what the checkpoint `--rebuilt`
     writes holds about the deployment, and a call writing no checkpoint has nowhere to put either
     (ISS-1993). */
  const aboutDeployment = ["deployment", "undeployed"].filter((one) => given[one]);
  if (aboutDeployment.length && !given.rebuilt) {
    fail(`claim ${aboutDeployment.map((one) => `--${one}`).join(" and ")} says what the checkpoint `
      + `--rebuilt writes holds about the deployment, and this call writes no checkpoint: the two `
      + `are typed together:\n  ${commandAt(REBUILT_FORM(ref, "<the sha the branch carries>"), "  ")}`);
  }
  const turns = TURNS.filter((one) => given[one]);
  if (turns.length > 1) {
    fail(`claim takes one of ${TURNS.slice(0, -1).map((one) => `--${one}`).join(", ")} and --${TURNS.at(-1)} and this one takes `
      + `${turns.map((one) => `--${one}`).join(" and ")}: each is a different turn's own move. To end `
      + `this build:\n  forge claim ${ref} --pushed --ready`);
  }
  const keeping = given["give-back"] ? giveBackBeside(ref, given) : null;
  if (keeping) fail(keeping);
  if (given.ready && !given.pushed) {
    fail(`claim --ready writes the checkpoint off the capture --pushed makes, so the two are typed `
      + `together:\n  forge claim ${ref} --pushed --ready`);
  }
  return turns;
};

export const claim = async (argv) => {
  if (!argv.length || wantsHelp(argv)) return console.log(USAGE);
  const [ref, ...rest] = argv;
  if (ref.startsWith("--")) fail(`claim takes the issue first. ${usageOf("claim")}`);
  const pulled = pullRepeated(rest, "--open", "claim", { usage: USAGE });
  const given = flags(pulled.rest, "claim",
    ["--pushed", "--review", "--ready", "--take", "--judged", "--recorded", "--landed", "--undeployed",
      STOPPED, UNHELD, GIVE_BACK],
    { usage: USAGE });
  const turns = turnsAlone(ref, given);
  const asked = minutesFrom(given.minutes);
  const line = nextLine(given.next);
  const captured = await patchFrom({ pushed: given.pushed, review: given.review, open: pulled.values });
  const documentId = await documentIdOf(ref);
  let issue = await scoped("forge_issues", { action: "get", documentId, fields: [] });
  const context = issue?.sessionContext ?? null;
  /* Into the capture's own object where there is one, which is the key its written line waits under. */
  const batched = batchPatch(issue?.issueId ?? ref, given.pushed);
  const patch = Object.keys(batched).length ? Object.assign(captured ?? {}, batched) : captured;
  const lease = leaseOf(context);
  await seatAsked();
  const mine = holderSourced();
  const holder = sessionOf();
  const source = mine.id === holder ? mine.source : MINTED;
  const state = stateOf(lease, holder, undefined, { asserted: given.stopped });
  const minutes = asked ?? (lease && lease.holder === holder ? lease.minutes : MINUTES);
  const worklog = worklogOf(context);
  /* Above every route out of here, including the five turns below, because what each of the two qualifies is the state those routes read and a claim told afterwards has already been answered on it: the band is the moment the two clocks cannot order, and the work standing in the lease's own tree is the thing no state of the record reports. That work is also the half of the gone reading `--stopped` settles, read into the state above: a flag that cleared only this refusal would leave the caller at a live lease it has no route to (ISS-1903). */
  const band = bandWith(lease?.slack);
  const expiry = lease ? expiryOf(lease) : 0;
  const anybodys = lease ? anybodysAt(lease) : 0;
  const working = lease ? workUnder(lease) ?? [] : [];
  if (lease) {
    const untold = unplaceable(lease.slack)
      ?? (straddles(expiry, band) ? straddleSaid(`the expiry of the lease on ${ref}`, expiry, band) : null);
    if (untold) console.error(untold);
  }
  if (given["give-back"]) {
    const out = await advise(documentId, issue, worklogOf(await giveBack(documentId, ref, context, { state, lease, line, patch })));
    /* `advise` re-notes the scope from the issue's status, which is still a working one, so the drop the hand-back owes (why: `scopeFrom` in record/plan-scope.mjs) comes after it, never inside `giveBack` (ISS-38). Both trees, since the entry is keyed by the one the claim wrote it from — this call's own where the run hands its lease back, the lease's recorded one where another session hands a dispatched run's back. */
    dropScope(ref);
    if (lease?.tree) dropScope(ref, { tree: lease.tree });
    return out;
  }
  /* Every lease refusal below names a flag it did not read (ISS-2533). */
  const refuse = (said) => fail(unreadSaid(given, state, lease) + said);
  if (working.length && !given.stopped) refuse(workingRefusal(ref, lease, working));
  if (given.stopped && HOLDING.includes(state) && !working.length) fail(stoppedHeldRefusal(ref, lease));
  if (given.take) {
    const took = await takeTurn(documentId, ref, issue, context, { holder, source, minutes, line, patch });
    if (sharedHolder(took, mine)) console.log(sharedHolderSaid(mine.source));
    const after = merged(worklog, patch).worklog;
    const tookBatch = batchSaid(worklog, after);
    if (tookBatch) console.log(tookBatch);
    return advise(documentId, issue, after);
  }
  if (given.judged) {
    return advise(documentId, issue, worklog, await handBack(documentId, ref, issue.status, context, holder));
  }
  if (given.reconciled) {
    return advise(documentId, issue, worklog, await reconcile(documentId, ref, context, holder, given.reconciled));
  }
  if (given.recorded) {
    const walked = await recordsWalked(documentId, ref, await handRecords(documentId, ref, context, holder));
    /* Read again, the walk having moved the status the opening and the lane are printed at. */
    const now = await scoped("forge_issues", { action: "get", documentId, fields: [] });
    return advise(documentId, now ?? issue, worklog, walked);
  }
  if (given.landed) {
    await finishLanded(documentId, ref, issue, context);
    return advise(documentId, issue, worklog);
  }
  /* The issue's own key and never the caller's spelling of it: `documentIdOf` takes a uuid too, and
     a run refused for how it typed the reference is refused by nothing on the record (codex F1). */
  const key = issue.issueId ?? ref;
  const handed = handedOn(key, context, issue.status, holder, { asserted: given.stopped });
  /* Read once for both refusals below: where the checkpoint names this caller's turn, `--take` is
     open and is the route that asserts nothing about the run being taken from (ISS-1600). */
  const mineHere = holderSourced();
  const landingHere = landingOf(context);
  const takeOpen = landingHere && !takeRefusal(ref, landingHere, holder, lease,
    { source: mineHere.id === holder ? mineHere.source : null, taking: true })
    ? takeRoute(ref)
    : null;
  if (state === "live" && !handed) {
    refuse(claimRefusal(ref, lease, notHandedHere(ref, key, context, issue.status, holder), takeOpen));
  }
  /* The anomaly and not the flag: a field with no lease in it, at a status only a run's own writes reach. Named here so the refusal and the word the history keeps cannot come to disagree about which claim was the anomalous one. A field a write gave the lease back in is none of the readings that anomaly stands for — one write emptied it on purpose and said so — so it is an ordinary claim wherever the issue stands (ISS-1617). */
  const unheld = state === "free" && !takeableFree(issue.status, context);
  if (unheld && !given.unheld) {
    fail(unheldRefusal(ref, issue.status,
      { next: nextLeft(context), work: workLines(await workNow(worklog)) }));
  }
  /* One reading, two sentences: the first owns the lapse the record can tell is fresh and the second only the lapse read as stale that cannot be ruled fresh, which is the direction that takes an issue off a working run (ISS-1212). */
  const unproven = state === "expired" && !given.stopped && !handed ? lapseUnproven(lease, { band }) : "";
  if (unproven === LAPSE_FRESH) refuse(reclaimRefusal(ref, lease, undefined, takeOpen));
  if (unproven === LAPSE_UNORDERED) {
    refuse(`${straddleSaid(`the moment the lease on ${ref} becomes anybody's`, anybodys, band)} `
      + `Until then this reclaim would take the issue off ${describe(lease)}. Where you have `
      + `established that run stopped, say so:\n  forge claim ${ref} ${STOPPED}`);
  }
  /* Before the write and after every refusal of the lease, so a caller the lease turns away is told that first; a capture that read no head is `readyCheckpoint`'s to refuse. */
  const licensing = given.ready && patch?.head ? {
    [LANDING_HEAD_OWED]: (view, independent) => recaptureRefusal(ref, patch.head, view, independent),
    [LANDING_RECORDS_OWED]: (view, independent) => reworkRefusal(ref, patch.head, landingHere, view, independent),
    [LANDING_BUILDER_OWED]: (view, independent) => answerRefusal(ref, patch.head, landingHere, view, independent),
  }[landingHere?.state] : null;
  /* Fetched once for the licensing question above, the review the head is handed over under and the
     park a `--ready` over a side status may have to lift below, since all read the same page. */
  const readyView = given.ready && (patch?.head || SIDE.includes(issue.status))
    ? viewFrom(documentId, issue, (await commentPage(documentId)).comments ?? [])
    : null;
  if (licensing) {
    const refused = licensing(readyView, asksIndependent(await releasePolicy()));
    if (refused) fail(refused);
  }
  /* Off the remnant where there is no lease to read it from, so the flag that clears the refusal is not the way to lose the one line the refusal just printed. */
  const left = lease?.next ?? nextLeft(context);
  /* A gone holder is a reclaim like any other, so the count of reclaims at one status keeps counting the runs that stopped there — except where the record already calls the take a handoff, the dispatcher that exited being the one holder whose going is not a crash of this issue's (ISS-919). */
  const how = howsFor({ unheld, handed })[state];
  const unbuilt = given.ready ? unbuiltRefusal(ref, issue.status) : null;
  const owedReview = unbuilt && patch?.head && readyView ? reviewReadyRefusal(ref, patch.head, readyView) : null;
  if (owedReview) fail(bothOwed(ref, unbuilt, owedReview));
  const checkpoint = given.ready
    ? readyCheckpoint(ref, holder, patch, landingOf(context), issue.status)
    : (given.rebuilt
      ? rebuiltCheckpoint(ref, holder, given.rebuilt, {
        deployment: given.deployment,
        undeployed: given.undeployed,
        held: context?.[LANDING] ?? null,
        landing: landingOf(context),
        /* The view's holders, so this write and the rung reading it count one set (ISS-2044). */
        holders: await commentPage(documentId).then((page) => viewFrom(documentId, issue, page.comments ?? [], cutIn(page)).holders),
        lands: landsOn(await releasePolicy()),
      })
      : null);
  /* Asked of the remote after every refusal the record makes and before any check runs: a head the landing cannot fetch is refused before it spends one (ISS-2662). */
  const unpushed = given.ready ? unpushedRefusal(ref, checkpoint) : null;
  if (unpushed) fail(unpushed);
  /* After the record's and the remote's refusals, which a consult cannot clear, and before any check runs. */
  const unreviewed = given.ready && readyView ? reviewReadyRefusal(ref, checkpoint.head, readyView) : null;
  if (unreviewed) fail(unreviewed);
  /* After every refusal the lease and the checkpoint make, so a capture refused for either spends no check on it. */
  const green = given.ready ? runReadyChecks(ref, readyChecks(), checkpoint.head, checkpoint.base) : null;
  const next = claimed(context, {
    holder, minutes, next: line, worklog: worklogFor(context, patch), how, status: issue.status,
    landing: checkpoint ?? undefined,
  });
  await setLease(documentId, next, ref, () => context);
  saidWritten(patch);
  const batchLine = batchSaid(worklog, worklogOf(next));
  if (batchLine) console.log(batchLine);
  const taken = leaseOf(next);
  console.log(`${ref}  ${how ?? RENEWED}: ${describe(taken, source)}`);
  if (state === "live") console.log(handedSaid(ref, lease, typeof handed === "string" ? handed : null));
  if (state === "gone") console.log(holderGoneSaid(lease, undefined, { asserted: given.stopped }));
  if (green) console.log(green);
  if (checkpoint) console.log(`${landingLine(checkpoint)} — taken from here by \`${takeRoute(ref)}\`.`);
  /* Off the block the write itself composed rather than a second reading of the same refs, so the
     line this run reads and the account a later one reads back are one sentence (ISS-1802). */
  const account = handWrittenOf(checkpoint)?.why;
  if (account) console.log(`What licensed it: ${account}.`);
  for (const one of nextLines(how, left, taken.next)) console.log(one);
  if (sharedHolder(taken, mine)) console.log(sharedHolderSaid(mine.source));
  if (how === RECLAIM) for (const one of reclaimLines(ref, taken, issue.status)) console.log(one);
  /* A capture that arms nothing, which Phase 4 takes before the status moves and at each push, so the
     project's own pre-ready checks are read before the call that arms the landing (ISS-2515). */
  if (given.pushed && !turns.length) for (const one of readyChecksLines(ref, readyChecks())) console.log(one);
  const lifted = given.ready ? await liftedIfOwn(ref, issue, readyView, landingHere?.head) : null;
  if (lifted) issue = lifted;
  return advise(documentId, issue, worklogOf(next), next?.[LANDING]);
};
claim.answersHelp = true;
