/* The issue's session field read as a lease. Every write it covers carries the value it read, and the tracker refuses one whose value moved. docs/cli/claim.md, docs/cli/the-precondition.md. */
import { WORKTREE, sessionOf, sessionSourced, sessionWriting } from "../resolve/config.mjs";
import { MINTED_FOR, RUN_ID, RUN_ID_VAR, besideGit, runIdAt, runNames } from "../resolve/session/run-id.mjs";
import { DRAFT, TAKEABLE } from "../rank/weights.mjs";
import {
  UNKNOWN, agentOf, holderGone, holderGoneSaid, pidOf, placeOf, sessionNameOf, treeHere, workUnder, writtenHere,
} from "./lease/holder.mjs";
import { handedOn } from "./lease/dispatched.mjs";
import { historyOf } from "./lease/history.mjs";
import { OWED, WROTE } from "./lease/reclaims/written-under.mjs";
import { NO_LONGER_OWES } from "./earned/park-status.mjs";
import { bandWith, sharedNow, sharedStamp, slackNow, stampOf, straddles } from "../wire/shared-clock.mjs";
import { thisCall } from "../resolve/flags.mjs";
import { fail } from "../resolve/settings.mjs";
import { refuse } from "../refusal.mjs";
import { enforcementOf, writeField } from "../tracker/field-write.mjs";
import { scoped, tried } from "../tracker/rest.mjs";
import {
  LANDING, READ_THE_STATE, landingMoved, landingNext, landingOf, notACommit,
} from "./landing/checkpoint.mjs";
import { KEY as WORKLOG, saidWritten, worklogFor } from "./worklog.mjs";

export const FIELD = "sessionContext";
export const KEY = "lease";
/* 60 and not the 30 it was, off the corpus rather than named: a quarter of runs went longer than that between two payload writes, twelve of those gaps with the run working right through and the longest of them 58 minutes, and past 60 there is no such gap left. It buys a smaller window and never liveness, which no duration can be — the record says when a run last wrote and nothing about whether it is alive (ISS-1224). */
export const MINUTES = 60;
export const READING_MINUTES = 10;
export const HISTORY_KEPT = 12;

/** What the mechanism is, claiming nothing of any far end, because `forge claim -h` has made no write and a run reading it is owed the shape rather than a guess. */
export const MECHANISM =
  "Every write the lease covers carries the value it read, and the tracker refuses one whose value "
  + "moved: two runs that both find no lease no longer both claim. Where the tracker does not "
  + "enforce it, the write is compared after the fact instead, which cannot stop another run's write "
  + "and only refuses to build on it.";

const GAVE_BACK = "This call gave the lease back, so this run holds nothing on the issue and the next "
  + "claim takes it with no wait.";
const GOES_BACK = "This run's lease is given back as this call ends, and the line printed then says "
  + "whether it was.";

/** And what this endpoint answered, which only a write can have learned, so this is the claim's own line and never the usage's. */
/* What the call did to the lease decides the sentence before the endpoint does: a call that ended the lease, or queued its release for the call's end, told it is this run's until it lapses reads as the write it reports not having happened (ISS-3099). Both are read off the one record this process keeps of its releases rather than each arm saying so, so an arm that queues a release or writes one is covered by doing it (ISS-3125). */
export const heldBy = (documentId = null) => {
  const release = documentId === null ? null : RELEASES.get(documentId);
  if (release?.given) return GAVE_BACK;
  if (release) return GOES_BACK;
  return enforcementOf() === true
    ? "This tracker refuses a stale write to the field, so the lease is this run's until it lapses."
    : "This tracker did not refuse a stale write to the field, so the lease is advisory: two runs that "
      + "both find no lease both claim, and the later write erases the earlier.";
};

export const NOTHING_WORKED = "nothing was worked under this lease";

/** Whether a lease's line says that sentence of itself: at its end, where a dispatcher's own prefix leaves it ("triage only — nothing was worked under this lease"), and nowhere else, so a line that only mentions it does not pass for one that declares it. */
export const declaresNothingWorked = (line) =>
  typeof line === "string" && line.trim().replace(/\.$/u, "").endsWith(NOTHING_WORKED);

/** The other lease a write can be owed, spent by `forge claim -h` and by the refusals a payload write with no lease still meets, so a run reaches it where it is stopped rather than in a document it may not open. It names no kind of write, because nothing here can tell a reading's output from a build's: the run knows whether work follows it and the CLI does not (ISS-840). What it asks a caller to type is also what a write that takes its own lease gives itself, `NOTHING_WORKED` being the one line both spend (ISS-1260). */
export const nothingWorked = (ref = "<ref>") =>
  "A write that is the whole of what a run will do to the issue — a reading posted and the issue "
  + "left — takes a short lease that says so on the record, so the run after it reads a reading "
  + "rather than a reclaim:\n"
  + `  forge claim ${ref} --minutes ${READING_MINUTES} --next "${NOTHING_WORKED}"`;

export const RENEWED_BY_WRITING =
  "A lease is renewed only by a write the CLI makes to the issue, so a gate, a consult and a read "
  + "renew nothing.";

export const MINUTES_ASKS =
  `${RENEWED_BY_WRITING} So what --minutes asks for is the gap to this run's next write: a step `
  + "that writes nothing is the whole of what a lease has to survive.";

/* Which of the two ids the tree standing here minted, said and never refused: a run that claimed
   under the wave's id and then stood in its own worktree is otherwise refused by an id it has no
   way to place, and one holding a tree's id is told nothing about where it got it (ISS-467). */
export const idsHere = (lease, held = sessionSourced(), at = process.cwd()) => {
  const here = runIdAt(at);
  if (here && lease?.holder === here && held.id !== here) {
    return `That holder is the id ${besideGit(at, RUN_ID)} holds, so the lease is a run standing `
      + `where this call stands; this one resolved ${held.id} instead. Unset ${RUN_ID_VAR} and run `
      + "from this tree, and both calls hold that one id.";
  }
  return held.source === WORKTREE
    ? `This call's own id was read off ${besideGit(at, RUN_ID)}, the tree it stands in, so it names `
      + "no wave — and it names that tree rather than this run, every call made from here resolving "
      + "the same one."
    : "";
};

const alsoSay = (said) => (said ? `${said} ` : "");

/* A shape's `written` field is filled from the session here and refused as a flag where the payload is gathered, for the reason `claimed` below states. Here, beside the other two the environment answers for. The marker names which half of the writing session the field takes, because an id says nothing about whether it is a run's own (ISS-705). */
export const writtenBy = (shape) => {
  const writing = sessionWriting();
  return Object.fromEntries(shape.fields.filter((one) => one.written).map((one) => [one.flag, writing[one.written]]));
};

export const nextLine = (given, flag = "--next") => {
  if (given === undefined) return undefined;
  if (given === null) return null;
  const line = String(given).trim();
  if (/[\r\n]/u.test(line)) {
    fail(`${flag} takes one line: the step whoever comes next starts on. This one holds a newline.`);
  }
  return line || null;
};

export const leaseOf = (context) => {
  const held = context?.[KEY];
  if (!held || typeof held !== "object" || typeof held.holder !== "string" || !held.holder) return null;
  const minutes = Number(held.minutes);
  return {
    holder: held.holder,
    agent: held.agent ? String(held.agent) : UNKNOWN,
    pid: held.pid === undefined || held.pid === null || held.pid === "" ? UNKNOWN : String(held.pid),
    place: typeof held.place === "string" && held.place ? held.place : "",
    tree: typeof held.tree === "string" && held.tree ? held.tree : "",
    session: typeof held.session === "string" && held.session ? held.session : "",
    renewedAt: String(held.renewedAt ?? ""),
    minutes: Number.isFinite(minutes) && minutes > 0 ? minutes : MINUTES,
    slack: Number.isFinite(Number(held.clock)) && Number(held.clock) >= 0 ? Number(held.clock) : null,
    next: typeof held.next === "string" && held.next ? held.next : null,
    history: historyOf(held),
  };
};

export const expiryOf = (lease) => {
  const at = Date.parse(lease?.renewedAt ?? "");
  return Number.isFinite(at) ? at + lease.minutes * 60_000 : 0;
};

export const stamp = (ms) => (ms ? stampOf(ms) : "an unreadable time");

/* A lease past its duration is another run's. The holder's own lapsed one is its own state because the field still naming this session proves nobody took the issue; a reclaim is a handoff. And `gone` above both clock readings rather than inside either, because what it answers is the question a duration cannot: not when the lease ran out but whether anything still holds it (ISS-919). */
export const stateOf = (lease, holder, now = sharedNow(), { asserted = false } = {}) => {
  if (!lease) return "free";
  const live = expiryOf(lease) > now;
  if (lease.holder === holder) return live ? "mine" : "lapsed";
  if (holderGone(lease, undefined, { asserted })) return "gone";
  return live ? "live" : "expired";
};

/** The two states in which the field names this caller: inside the duration and past it. */
export const HOLDING = ["mine", "lapsed"];

/* A claim's own line names where its holder id was read, because a transcript reader crediting a run's later calls to that id has to tell a run's own from a wave's or a machine's (ISS-2396). */
export const describe = (lease, source = null) =>
  `session ${lease.holder} (${source ? `id from ${source}; ` : ""}${lease.agent}, pid ${lease.pid}), renewed `
  + `${stamp(Date.parse(lease.renewedAt))} for ${lease.minutes} minute(s), expiring `
  + `${stamp(expiryOf(lease))}`;

/* A live lease's own, minted holder: trusted as an alias because any write that could land already
   has to be made by it, the precondition refusing every other caller, so it credits no wider than a
   landing write already trusts where a hook's own directory cannot follow a shell's `cd` (ISS-1558). */
export const liveAlias = async (documentId, now = null) => {
  const held = await scoped("forge_issues", { action: "get", documentId }, true);
  if (held?.refused) return null;
  const lease = leaseOf(held?.sessionContext);
  if (!lease || !MINTED_FOR.test(lease.holder) || expiryOf(lease) <= (now ?? sharedNow())) return null;
  return lease.holder;
};

export const STOPPED = "--stopped";

/* How far past expiry the record still cannot tell a working run from a stopped one: the holder's own estimate again, so a run that asked for ten minutes is covered for ten and one that asked for four hours for four. Strictly less, so exactly one duration past expiry is anybody's again. */
export const freshLapse = (lease, now = sharedNow()) => {
  const expiry = expiryOf(lease);
  return expiry > 0 && now < expiry + lease.minutes * 60_000;
};

/* When a lapsed lease becomes anybody's: a duration past the expiry, which is where a reclaim stops being refused rather than where it starts (ISS-1224). Unrounded, the rounding being the sentence's that prints it. */
export const anybodysAt = (lease) => {
  const expiry = expiryOf(lease);
  return expiry ? expiry + lease.minutes * 60_000 : 0;
};

/** Which lapse the record cannot settle, each its own refusal's: younger than the duration, or at the moment the two clocks cannot order it. */
export const LAPSE_FRESH = "fresh";
export const LAPSE_UNORDERED = "unordered";

/* The one question a lapse is asked, by the claim that is typed and by the write that takes the lease for itself alike (ISS-1660): whether the record on its own separates a stopped run from a working one. It answers which of the two it is rather than only that it is one, because a caller needing the distinction for its own sentence would otherwise recompute the disjuncts here and the write would take a lease the claim refuses (ISS-1903). */
export const lapseUnproven = (lease, { now = sharedNow(), band = bandWith(lease?.slack) } = {}) => {
  if (freshLapse(lease, now)) return LAPSE_FRESH;
  return straddles(anybodysAt(lease), band, now) ? LAPSE_UNORDERED : "";
};

const agoIn = (ms) => {
  const minutes = Math.round(ms / 60_000);
  return minutes < 1 ? "less than a minute ago" : `${minutes} minute(s) ago`;
};

/* Refused rather than said, alone among the lease's notices, because here the taking is the damage: the reclaim this was filed from took a live run's issue and cost it forty minutes of writes, and a line printed by the command that has already written the field warns nobody in time. It judges nothing and withholds one flag's worth — the record it describes is the one a stopped run leaves too, which is why the caller decides and this only says what is being decided (ISS-1224). */
export const reclaimRefusal = (ref, lease, now = sharedNow(), take = null) =>
  `the lease on ${ref} ran out ${agoIn(now - expiryOf(lease))}, and this reclaim would take the `
  + `issue off ${describe(lease)}. ${RENEWED_BY_WRITING} A run inside one of those leaves the `
  + `record a stopped run leaves, so a lapse this fresh proves neither.`
  + `${lease.next ? ` The step it left named: ${lease.next}.` : ""}`
  + (take
    ? ` The landing checkpoint names your turn, so the lease is yours to take and nothing about that `
      + `run has to be established:\n  ${take}`
    : ` Ask that run: where it answers, its own next write takes the lease back. Where you have `
      + `established it stopped, say so:\n  forge claim ${ref} ${STOPPED}`);

export const UNHELD = "--unheld";

/** The line a lease left, off a field `leaseOf` reads as no lease at all: whatever emptied it took the holder and may have left the rest, and that line is the last thing the record says about the run that is gone. */
export const nextLeft = (context) => {
  const held = leaseRecordOf(context);
  return typeof held?.next === "string" && held.next ? held.next : null;
};

/* What the field keeps once the holder comes off, and the mark saying the holder came off on purpose. Without the mark a field a release emptied is the field a run that died leaves — three readings a person has to pick between rather than one write's own doing — so a take reaches a released field wherever the issue stands, while an unmarked empty one is refused past the dispatch statuses exactly as it was. A holder back on the row means a later take wrote over the mark, which is why the two are read together and never apart (ISS-1617). */
const asRecord = (held) => (held && typeof held === "object" && !Array.isArray(held) ? held : null);

/* cm:why core refuses a sessionContext.lease that is not { holder, renewedAt, minutes } and takes null (core ISS-995), so a given-back lease is null and what it kept moves to LEFT (ISS-99) */
export const LEFT = "leaseLeft";

/** The lease the field holds, or else the remnant a release left beside it: what the claim history, the line left and the release mark are read from. */
export const leaseRecordOf = (context) => asRecord(context?.[KEY]) ?? asRecord(context?.[LEFT]);

const without = (record, key) => Object.fromEntries(Object.entries(record ?? {}).filter(([name]) => name !== key));

/** The value as core takes it: a lease naming no holder, which an older release wrote in place, moves to LEFT and leaves null. */
export const leaseShaped = (value) => {
  const held = asRecord(value?.[KEY]);
  if (!held || (typeof held.holder === "string" && held.holder)) return value;
  /* Only an older release's own remnant is moved: it carries the mark a release writes. A holder-less lease without it is no release but a claim that lost its holder, and sending it as null would free an issue nobody asked to free, so it is refused where the tracker would refuse it, by name (ISS-1730). */
  if (typeof held[RELEASED] !== "string") {
    fail("the lease this write would send names no holder, and the tracker refuses it as BAD_REQUEST `holder is not a "
      + "non-empty string`; nothing was written. A claim carries the holder this session writes under, so read the "
      + "record and take the issue again:\n  forge claim <ISS-nn>");
  }
  return { ...value, [KEY]: null, [LEFT]: without(held, "holder") };
};

const RELEASED = "released";

export const releasedIn = (context) => {
  const held = leaseRecordOf(context);
  if (typeof held?.holder === "string" && held.holder) return "";
  return typeof held?.[RELEASED] === "string" ? held[RELEASED] : "";
};

export const takeableFree = (status, context) =>
  TAKEABLE.includes(String(status)) || Boolean(releasedIn(context));

const workBlock = (work) => {
  if (work === null) return "";
  return work.length
    ? `${work.map((one) => `  ${one}`).join("\n")}\n`
    : "  the worklog names no branch, so the record says nothing about where the work went.\n";
};

const pastHolds = (ref, status) =>
  `${ref} is at \`${status}\`, past the statuses a run is dispatched at, and its lease field holds `
  + `no lease. Every write that carries an issue this far renews one, so the field is a run that `
  + `died, a write that erased it, or a filing sent straight to this status — and not an issue `
  + `waiting to be started, which is the one reading that would have the work built twice.`;

/* The reporter's status is before the dispatch statuses rather than past them, so the empty field
   there is first of all a filing nothing has started; a write that erased a lease reads the same,
   which is why the claim still asks rather than takes (ISS-3093). */
const draftHolds = (ref) =>
  `${ref} is at \`${DRAFT}\`, the reporter's status before the ones a run is dispatched at, and its `
  + `lease field holds no lease. That is how a filing stands before anything has started it, and `
  + `also how a field a write erased reads, so the claim asks which this is rather than taking it.`;

/* Refused for the reason the fresh lapse is, on the other shape the same loss takes: nobody is named here, so the caller cannot ask the holder and the flag says instead that no run is on the issue. The work lines are handed in rather than read, because the opening that prints them runs past this refusal and the branch is the whole of what a second arrival needs to take the work up rather than cut it again (ISS-1183, ISS-1184); `null` is the caller that read no worklog at all, which is the payload write that meets this state, and a block it could not fill is left out rather than filled with a silence it cannot vouch for (ISS-1260). */
export const unheldRefusal = (ref, status, { next = null, work = null } = {}) =>
  `${status === DRAFT ? draftHolds(ref) : pastHolds(ref, status)}`
  + `${next ? ` The step the last write named: ${next}.` : ""}\n`
  + workBlock(work)
  + `Where you have established no run is on it, say so and the claim history keeps that it was `
  + `taken this way${status === DRAFT ? ", and that claim names the status that puts it on the ladder" : ""}:`
  + `\n  forge claim ${ref} ${UNHELD}`;

/* Read, not passed: a caller that could supply the writer's own identity could supply a false one.
   Silence about `next` means unchanged, or a claim would drop the note the dead run left. */
export const claimed = (context, { holder, at = sharedStamp(), minutes, next, worklog, landing, how = null, status = null, over = null }) => {
  /* The remnant and not the lease: a field a release emptied answers `null` to `leaseOf`, so reading through it would drop every earlier row at the next take and the line the release left with them. What the remnant holds is unjudged, hence the two guards below — a history that is not a list spreads into a throw. The row this builds carries no release mark, the field being held again. */
  const held = leaseRecordOf(context);
  const history = [...historyOf(held)];
  const line = typeof held?.next === "string" && held.next ? held.next : null;
  const state = landing?.state ?? landingOf(context)?.state ?? null;
  /* The outgoing line, not the incoming one: what a crash loop is asked is where each attempt died. */
  /* `over` is the lease this row's claim went over the top of, carried only where the caller never read a refusal naming it: a run that typed a reclaim was shown the holder and the expiry by the refusal it answered, and the write that takes a lapsed lease for itself is shown nothing before it writes. Without it the displaced run is recoverable only from an earlier row, which the history's own window drops, and the moment its lease ran out from nowhere at all (ISS-1660). */
  /* A step is carried to whoever comes next, and a declaration that nothing was worked is not a step: it speaks for the lease that wrote it, so a new holder's silence leaves its own lease with no line rather than one that says its work never happened — which the count of reclaims would otherwise read as a reading when that holder dies (ISS-1537). */
  const inherited = how && declaresNothingWorked(line) ? null : line;
  if (how) {
    history.push({
      holder, at, how, status, next: line,
      ...(state ? { landing: state } : {}),
      ...(over ? { from: over.holder, ranOut: stamp(expiryOf(over)) } : {}),
      ...(held?.[WROTE] === true ? { [WROTE]: true } : {}),
    });
  }
  /* Written by `markOwed` once a payload landed and kept across its holder's own renewals; a take starts the new holder's lease unmarked, the row above keeping the mark of the lease it went over (ISS-2531). */
  const marked = !how && held?.holder === holder && held?.[WROTE] === true;
  return {
    ...without(asRecord(context), LEFT),
    ...(worklog ? { [WORKLOG]: worklog } : {}),
    ...(landing ? { [LANDING]: landing } : {}),
    [KEY]: {
      holder,
      agent: agentOf(),
      pid: pidOf(),
      ...(placeOf() ? { place: placeOf() } : {}),
      ...(treeHere() ? { tree: treeHere() } : {}),
      ...(sessionNameOf() ? { session: sessionNameOf() } : {}),
      renewedAt: at,
      ...(slackNow() === null ? {} : { clock: slackNow() }),
      minutes,
      next: next === undefined ? inherited : nextLine(next),
      ...(marked ? { [WROTE]: true } : {}),
      history: history.slice(-HISTORY_KEPT),
    },
  };
};

/* Rounded up for the sentence below, a truncated minute still being held. */
const anybodysFrom = (lease) => {
  const at = anybodysAt(lease);
  return at ? Math.ceil(at / 60_000) * 60_000 : 0;
};

const freeFrom = (lease) =>
  `unless a write renews it, the lease is anybody's from ${stamp(anybodysFrom(lease))}`;

const waitItOut = (ref, lease) => `Wait for it: ${freeFrom(lease)}:\n  forge claim ${ref}`;

/* The one refusal whose route out was the refusal: a run whose id changed under it reads its own
   lease as another run's, and the `forge claim` it is sent to is refused for the same reason. Two
   conditions keep the sentence off the callers with a better route — the holder is the run this
   issue was dispatched to, and this call is not a second one, whom `notHandedHere` answers. */
export const asItsHolder = (ref, lease, { held = sessionSourced(), at = process.cwd(), call = thisCall() } = {}) => {
  const key = String(ref).trim().toLowerCase();
  if (!call || !runNames(lease?.holder, key) || runNames(held.id, key)) return null;
  if (!writtenHere(lease) || runIdAt(at) === lease.holder) return null;
  return `That holder is a run dispatched to ${ref}, and the lease records pid ${lease.pid}, which `
    + `is this call's own process — the process and not the run inside it, every agent a session `
    + `dispatched sharing one, so nothing here is taken on it. A caller that is not that run waits: `
    + `${freeFrom(lease)}, and \`forge claim ${ref}\` takes it then. Where this call IS that run, `
    + `under an id it has lost, carry the id it named back:\n  ${RUN_ID_VAR}=${lease.holder} ${call}`;
};

export const claimRefusal = (ref, lease, said = "", take = null) =>
  `${ref} is claimed: ${describe(lease)}. A live lease is that run's, and this claim is refused. `
  + `${alsoSay(idsHere(lease))}${lease.next ? `The step it left named: ${lease.next}. ` : ""}`
  + `${alsoSay(said)}${take
    ? `The landing checkpoint names your turn, so this lease is yours to take:\n  ${take}`
    : asItsHolder(ref, lease) ?? waitItOut(ref, lease)}`;

const WRITE_REFUSAL = {
  free: (ref) =>
    `${ref} carries no lease, and a payload write is the holder's. Take it first:\n  forge claim ${ref}\n`
    + nothingWorked(ref),
  live: (ref, lease) =>
    `${ref} is held by another run: ${describe(lease)}. Its payload writes are that run's, so this `
    + `one is refused. ${alsoSay(idsHere(lease))}${asItsHolder(ref, lease) ?? waitItOut(ref, lease)}`,
  expired: (ref, lease) =>
    `the lease on ${ref} is another run's and has expired: ${describe(lease)}. A write of yours `
    + `beside it is stale. ${alsoSay(idsHere(lease))}Reclaim it first:\n  forge claim ${ref}`,
  /* Reached by the callers that ask rather than take — an edge, and the question a write already made asks of the record it left. `renew` takes this lease instead, so no ordinary payload write is sent here. */
  gone: (ref, lease) =>
    `the lease on ${ref} is another run's and the record proves that run is gone: ${describe(lease)}. `
    + `${holderGoneSaid(lease)} ${alsoSay(idsHere(lease))}Take it:\n  forge claim ${ref}`,
};

export const writeRefusal = (state, ref, lease) => WRITE_REFUSAL[state](ref, lease);

/** The word a take made by a payload write keeps in the claim history, which no other claim writes: a first claim typed by hand is `claim` and an anomaly taken past the dispatch statuses is `unheld`, so a reader counting how an issue was picked up can tell a run that took it from a write that did. */
const TAKEN_BY_WRITING = "write";

/** And the word both a typed reclaim and a write that reclaims for itself keep, which is what the count a reclaim prints reads. */
export const RECLAIM = "reclaim";

/** Beside it, the word a take the record calls a handoff keeps, which that count leaves out. */
export const HANDED = "handed";

/* Which of the two a payload write owes a field holding no lease, and the only place the question is answered: take it where a bare `forge claim` would have granted it, refuse in that claim's own words where the claim is itself refused (ISS-1260, ISS-1252). Past the dispatch statuses the empty field names three readings — a run that died, a write that erased one, a filing sent straight there — and a silent take would pick one of them; that judgement is what the flag exists to ask a person for. */
export const freeRefusal = (ref, status, context = null) => {
  if (TAKEABLE.includes(String(status))) return WRITE_REFUSAL.free(ref);
  const at = releasedIn(context);
  if (!at) return unheldRefusal(ref, status, { next: nextLeft(context) });
  return `${ref} is at \`${status}\` and the write before it gave the lease back at ${stamp(Date.parse(at))}, `
    + `so nothing is on the issue and nothing died holding it. Take it:\n  forge claim ${ref}`
    + `${nextLeft(context) ? `\nThe step that write named: ${nextLeft(context)}.` : ""}`;
};

/* Said rather than refused, on ISS-65's shape and for the emptier state (ISS-1260): there a lease existed and lapsed, here no run ever held the issue, and what separates two callers is the tracker's compare either way rather than the order two commands were sent in. What it names is the duration, because a lease nobody asked for is one nobody would otherwise know the length of. */
const tookByWriting = (ref, lease, left = null) =>
  `${ref} carried no lease and this write took one: ${describe(lease)}. Nobody held the issue, so the `
  + `claim the refusal here used to name is one this write could make, and it made it. The lease `
  + `covers the write and not this run: it goes back when the write lands, because a call that had to `
  + `take its own lease is the whole of what it does to the issue, and the duration above is only what `
  + `stands if the call does not finish.`
  + `${left ? ` The step the field still named: ${left}.` : ""}`
  + ` Work that follows this says so by claiming, which is the lease that is kept:\n  forge claim ${ref}`;

const displacedAs = (over, { gone, settled, now }) => {
  if (gone) return "whose holder the record proves gone";
  if (settled) return `on an issue at \`${settled}\``;
  return `that ran out ${agoIn(now - expiryOf(over))}`;
};

const tookWhy = (over, { gone, settled }) => {
  if (gone) return holderGoneSaid(over);
  if (settled) {
    return `Nothing is worked at \`${settled}\`, so a lease there protects no work in progress however `
      + `long it has left to run.`;
  }
  return "A lapse that old is one a reclaim needs nothing established about.";
};

/* The same sentence one rung down, where the field holds a lease rather than nothing (ISS-1660): a bare `forge claim` grants the reclaim outright at this age, the lapse outlasting the duration the holder itself named, so the write makes that claim. It names the run it came off and how long ago that lease ran out, or the settled status that left its window guarding nothing (ISS-491), because this caller reads no refusal before the write and is the one caller a takeover is invisible to. */
const reclaimedByWriting = (ref, lease, over, { gone = false, handed = false, settled = null, now = sharedNow() } = {}) =>
  `${ref} was held by a lease ${displacedAs(over, { gone, settled, now })} and this write `
  + `${handed ? "took the turn it was dispatched for" : "reclaimed it"}: it came off ${describe(over)}, `
  + `and ${describe(lease)} holds the issue now. ${tookWhy(over, { gone, settled })} ${settled
    ? "A claim still waits out that window, so this write is the route that does not."
    : "The claim the refusal here used to name is one this write could make, and it made it."}`
  + `${over.next ? ` The step that run left named: ${over.next}.` : ""}`
  + ` The lease covers the write and not this run: it goes back when the write lands. Work that `
  + `follows this says so by claiming, which is the lease that is kept:\n  forge claim ${ref}`;

/* The one read a take costs, made here and on no other path: the status separates the take from the refusal and the issue's own key separates a handoff from a reclaim, and reading either for every payload write would be a round trip per write (ISS-1252). The key is the issue's and never the caller's spelling of it, `ref` taking a uuid too (ISS-919). */
const issueFor = async (documentId) => scoped("forge_issues", { action: "get", documentId, fields: [] });

/* Said rather than refused (ISS-65): the command the old refusal named is one this write can make. */
export const renewedLapsed = (ref, lease) =>
  `your lease on ${ref} had expired at ${stamp(expiryOf(lease))} and this write renewed it: the read `
  + `before it still named ${lease.holder}, so no other run had taken the issue by then. A reclaim is `
  + `a handoff and this was none, so the claim history is unchanged.`;

/** What a finder's write says about the lease it did not take, here rather than at either of its call sites because every other lease sentence is here; `renew`'s `{ finder: true }` answer is the argument. */
export const finderSaid = (ref, renewed) => (renewed
  ? `The lease on ${ref} is yours and this post renewed it.`
  : `No lease on ${ref} is yours, so this post is a finder's and renewed none.`);

/* Key-order-blind: the tracker returns what it stored in its own order, so a plain compare differs. */
export const canonical = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
};

/* Where the lease is read from, in one place. Softly, the transport's own refusal comes back in place of the context: a caller that asks for it has a record up already, and every failure it meets owes a message naming that record. */
export const readContext = async (documentId, soft = false) => {
  const answer = await (soft ? tried : scoped)("forge_issues", { action: "get", documentId, fields: [] });
  return answer?.refused ? answer : answer?.[FIELD] ?? null;
};

/* What a far end with no precondition still gets: the compare-and-set made here, which cannot stop another run's write and only refuses to build on it. `sessionContext`'s row in the field writer is where these three are spent, and where the tracker's own refusal replaces them. */
export const leaseLandedAs = (held, sent) => canonical(held) === canonical(sent);

export const leaseMismatch = (ref, back) => {
  const held = leaseOf(back);
  return `The lease on ${ref} did not read back as written${held ? `: ${describe(held)} holds it` : ""}. `
    + `Another run wrote the field between the read and the write, and nothing here is yours to `
    + `build on. Read the record, then claim again:\n  forge claim ${ref}`;
};

/* `on` answers with the context the value was built from, which is what the write is conditional on: a function rather than the value itself because the two writes whose value is built inside the write's own callback read that context there, after this call was made. A caller naming none conditions nothing — the safe way for a call site to be missed, where an expectation of `null` would read as *the field is empty* and refuse every write to an issue that has a lease. */
export const setLease = async (documentId, value, ref, on, said = {}) =>
  writeField(documentId, FIELD, leaseShaped(value), { ref, refuse: fail, expect: on, ...said });

/* An edge touches two issues and one of them is being worked: the other is only checked, so a blocker just filed, holding no lease at all, can still be named. */
export const notAnothers = async (documentId, ref) => {
  const lease = leaseOf(await readContext(documentId));
  if (stateOf(lease, sessionOf()) === "live") fail(writeRefusal("live", ref, lease));
};

/** The same question asked rather than asserted, for the caller that has already written: the answer comes back instead of exiting — as another run's hold or as an `unknown` the transport would not say — because whoever stops here owes a message about the record it left standing. */
export const anothersHold = async (documentId, ref) => {
  const context = await readContext(documentId, true);
  if (context?.refused) return { unknown: true, said: context.refused };
  const lease = leaseOf(context);
  const state = stateOf(lease, sessionOf());
  if (HOLDING.includes(state)) return null;
  return { unknown: false, said: writeRefusal(state, ref, lease) };
};

/* The take a payload write makes for itself, which is a claim in everything but the typing: the caller asked for the write, the field is empty, and the tracker's compare is what separates two callers who both read it empty — the refusal this replaces separated nobody (ISS-1260). The lease is the short one and carries the line that says so, derived rather than asked for, because a call that had to take its own lease is by construction the whole of what it does to the issue; the notice waits for the write, as the lapsed one does, a claim printed before the update being one a failed update would leave standing. It sits before the refusal below and after the finder, which claims nothing anywhere; and a `null` line reaching it is the transition clearing a line the issue was carrying, which a field holding no lease never had, so silence resolves to the derived line and a caller with a line of its own still writes it. A release emptied the field leaves a line that IS one write's own doing: silence carries it forward and the transition's null clears it, which is the one place the two answers differ (codex F2, then F1 of the read after it). */
const takenByWriting = async (documentId, ref, context, next, patch, over = null, { gone = false, settled = null, read = null } = {}) => {
  const issue = read ?? await issueFor(documentId);
  const status = String(issue?.status ?? "");
  /* The same question `forge claim` asks of the same record, so a run cannot be handed the issue when it types the claim and charged a crash when it writes instead (ISS-919). */
  const handed = Boolean(over) && handedOn(issue?.issueId ?? ref, context, status);
  /* Asked of the empty field alone: the three readings that guard names are what an empty field at such a status could be, and a field naming a holder and an expiry is none of them — the record says who was on it and that the lapse outlived the duration, which is the whole of what a bare reclaim asks anywhere (ISS-1660). */
  if (!over && !takeableFree(status, context)) fail(freeRefusal(ref, status, context));
  const left = nextLeft(context);
  const carried = releasedIn(context) ? left : null;
  const derived = next === undefined ? carried ?? NOTHING_WORKED : next ?? (releasedIn(context) ? null : NOTHING_WORKED);
  const sent = claimed(context, {
    holder: sessionOf(),
    minutes: READING_MINUTES,
    /* Where a lease was displaced the line is handled as any reclaim handles it — silence carries the dead run's step forward and a transition clears it — because the two calls this replaces did exactly that, and a run that came back to read where its predecessor died would find the step gone instead (codex F1). The derived line is the empty field's alone, which had no step to carry. */
    next: over ? next : derived,
    worklog: worklogFor(context, patch),
    /* The word a typed reclaim writes, because that is the call this replaces: the count a reclaim prints reads the reclaims of a status to show where runs stop, and a pickup that stopped being typed is no less a run that died there. */
    how: over ? (handed ? HANDED : RECLAIM) : TAKEN_BY_WRITING,
    status,
    over,
  });
  await setLease(documentId, sent, ref, () => context);
  saidWritten(patch);
  console.error(over
    ? reclaimedByWriting(ref, leaseOf(sent), over, { gone, handed, settled })
    : tookByWriting(ref, leaseOf(sent), left));
  RELEASES.set(documentId, { ref, turn: false });
  return sent;
};

/* Registered here and spent by `plugin/src/cli.mjs`, the only place a verb's success is known: `renew` runs before the payload write on every route that calls it, so none of them can tell the write landed. Process state because that is the fact it carries — one call, one lease it did not ask for — and a call exiting through `fail` never reaches the spend, which is how a call that did not complete keeps what it took (ISS-1617). A release the call has already written stays here too, marked `given`, so `heldBy` reads what the call did to the lease off this one record (ISS-3125). */
const RELEASES = new Map();

/* The same give-back, asked for by a verb that is ending a turn rather than by a write that took a lease for itself. What the two share is the moment: the lease goes back once the call has completed, so a hand-back that fails past its own write keeps the issue rather than freeing one it left half-finished. What only this one knows is that the turn is over, which no lease can be read for — the lease was claimed by hand and says nothing about what the run meant to do under it — so the caller says it and this file does not guess. docs/cli/the-turn.md. */
export const oweRelease = (documentId, ref) => RELEASES.set(documentId, { ref, turn: true });

/* What a release says and what it writes. The sentence is for whoever reads the terminal the run ran in, and it is two sentences because the two releases are two different facts: one lease was taken by the write that is now landing, the other was claimed by hand and covered a turn the caller has just ended, and a run told the first about the second would read that its own claim had been a write's doing. The value takes the holder off so `leaseOf` reads no lease and records the moment so the field is not the one a run that died leaves, touching nothing else — the line the write left and every row of the claim history are the record of what happened here, and a release is not a reclaim and adds no row of its own. */
const releasedSaid = (ref, turn = false) =>
  `${ref} is free again: ${turn
    ? `the turn this run held is over, and the lease it was held under went back with it`
    : `the lease this write took covered the write, and the write has landed`}. `
  + `Nothing holds the issue, so the run after it claims with no wait.`;

/** A release written, and recorded as given back: every write taking the holder off goes through here. */
export const writeRelease = async (documentId, value, ref, on, said = {}) => {
  await setLease(documentId, value, ref, on, said);
  RELEASES.set(documentId, { ref, given: true });
};

export const releasedWrite = (context, at = sharedStamp()) => ({
  ...(asRecord(context) ?? {}),
  [KEY]: null,
  [LEFT]: { ...without(leaseRecordOf(context), "holder"), [RELEASED]: at },
});

/** Every lease a write took for itself in this process, given back. Read back first and judged on what came back: a take that landed between the write and here is a run this must not write over, and a lease already gone is nothing to give back. Its write is the writer's settling one, which no other lease write is: everything the call was asked for is already on the tracker by the time this runs, and `writeFields` carries what that buys. */
export const releaseOwed = async (say = console.error) => {
  const owed = [...RELEASES.entries()].filter(([, one]) => !one.given);
  for (const [documentId] of owed) RELEASES.delete(documentId);
  for (const [documentId, { ref, turn }] of owed) {
    try {
      const context = await readContext(documentId, true);
      if (context?.refused) {
        say(`${ref}'s lease was not given back: the field did not read back. ${context.refused}`);
        continue;
      }
      const state = stateOf(leaseOf(context), sessionOf());
      if (!HOLDING.includes(state)) continue;
      await writeRelease(documentId, releasedWrite(context), ref, () => context, { refuse, settling: true });
      say(releasedSaid(ref, turn));
    } catch (error) {
      say(`${ref}'s lease was not given back and stands until it lapses: ${error?.message ?? error}`);
    }
  }
};

/* Every payload write renews the lease; another run's is refused, a read needs none, and `finder` is the one conditional renewal, answered by the return, which is the `sessionContext` this call SENT — the object the write after it is conditional on, and the one the tracker certainly holds, a reply having passed the transport's fence strip (ISS-1219): asked for by the two writes a finder may make, a comment and an edge, and inherited by nobody, because the field writer awaits this and reads none of it, and a `false` handed back unasked would license a write on another run's issue. What it answers nothing about is whether a LIVE lease may be written past: a comment is additive and is posted anyway, an edge moves what a dispatch may take and is not, so the caller that cares reads `notAnothers` or `anothersHold` for itself — after this call, so that nothing is written having read another run's lease. The lapsed reread below is outside the option — a handoff mid-write is a handoff whoever is writing. */
export const renew = async (documentId, ref, next = undefined, patch = null, { finder = false } = {}) => {
  const holder = sessionOf();
  const context = await readContext(documentId);
  const lease = leaseOf(context);
  const state = stateOf(lease, holder);
  if (state === "free" && !finder) return takenByWriting(documentId, ref, context, next, patch);
  /* The second rung of the same reading: a lease the record proves dead is as free as no lease at all, and the round the refusal charged bought nothing the caller had not already read off it. A lapse the record cannot vouch for keeps the refusal below, which is `forge claim`'s own answer at that age — one seam, read from `lapseUnproven`, so no write takes a lease that claim would refuse (ISS-1660). */
  /* And the same reading the typed claim makes, on the one route that takes a lease with no refusal in front of it: a write taking what the claim refuses is the seam this closes, and `gone` needs none, having been reached through it (ISS-1903). */
  const stale = state === "expired" && !lapseUnproven(lease);
  if ((state === "gone" || (stale && !(workUnder(lease) ?? []).length)) && !finder) {
    return takenByWriting(documentId, ref, context, next, patch, lease, { gone: state === "gone" });
  }
  if (!HOLDING.includes(state)) {
    if (finder) return false;
    /* The third rung, read only where the write would otherwise be refused, so no write the lease already admits pays the round trip: an issue nothing moves on from has no work in progress for a lease to protect, so the holder's window guards nothing and a correction to a settled record is not made to wait it out (ISS-491). */
    const read = await issueFor(documentId);
    const settled = NO_LONGER_OWES.find((one) => one === String(read?.status ?? ""));
    if (settled) return takenByWriting(documentId, ref, context, next, patch, lease, { settled, read });
    fail(writeRefusal(state, ref, lease));
  }
  let sent = null;
  const value = (from, held) => (sent = claimed(from, {
    holder,
    minutes: held.minutes,
    next,
    worklog: worklogFor(from, patch),
  }));
  /* A comment or an edge renews as a finder and is no record of the holder's work, so it is owed no mark. */
  const owe = () => {
    if (!finder && sent?.[KEY]?.[WROTE] !== true) OWED.set(documentId, ref);
  };
  if (state === "mine") {
    await setLease(documentId, value(context, lease), ref, () => context);
    saidWritten(patch);
    owe();
    return sent;
  }
  /* Lapsed is the one another run may take: the last read decides, and the notice waits for the write. */
  let renewed = null;
  let read = null;
  await setLease(documentId, async () => {
    const again = await readContext(documentId);
    const now = leaseOf(again);
    const state = stateOf(now, holder);
    if (!HOLDING.includes(state)) fail(writeRefusal(state, ref, now));
    if (state === "lapsed") renewed = now;
    read = again;
    return value(again, now);
  }, ref, () => read);
  saidWritten(patch);
  owe();
  if (renewed) console.error(renewedLapsed(ref, renewed));
  return sent;
};

/* Every landing state is written here and nowhere else, which is what makes the landing's own writes one function's business to hold to (ISS-673): the state it moves from is the one the field holds at the moment of the write, not the one the caller last read, and a move the table refuses is refused before the field is touched. The lease is checked and renewed here rather than by the field writer, whose `sessionContext` row renews nothing — that row is how a claim writes a lease without recursing, and a landing step is a payload write like any other: a gate outlasting the lease must not push under another run's. */
export const landingSaved = async (documentId, ref, patch, { was = null } = {}) => {
  /* Every landing write passes here, so the one shape the judging rung compares is held here too: a
     deployment identity that is no commit can equal no commit a verdict cites (ISS-2918). */
  if (notACommit(patch.deployment)) {
    fail(`the landing on ${ref} cannot record \`${patch.deployment}\` as its deployment, which is no `
      + `commit: a verdict cites the commit the deployment serves, and an identity no commit can equal `
      + `leaves every verdict unearnable. ${READ_THE_STATE(ref)}`);
  }
  const holder = sessionOf();
  let saved = null;
  let read = null;
  await setLease(documentId, async () => {
    const context = await readContext(documentId);
    read = context;
    const lease = leaseOf(context);
    const state = stateOf(lease, holder);
    /* Refused where `renew` takes, this being no first write on untouched work: a landing state exists only where a build already carried the issue past the statuses a run is dispatched at, so an empty field here is the anomaly and not the opening. What it owed and did not have was the right claim to name (ISS-1252). */
    if (state === "free") fail(freeRefusal(ref, String((await issueFor(documentId))?.status ?? ""), context));
    if (!HOLDING.includes(state)) fail(writeRefusal(state, ref, lease));
    const held = landingOf(context);
    /* Before the table, which would allow the same move off a checkpoint somebody replaced. */
    const moved = landingMoved(was, held);
    if (moved) {
      fail(`the landing on ${ref} moved between the read this write was decided on and the write: `
        + `${moved}. ${READ_THE_STATE(ref)}`);
    }
    const refused = landingNext(held, patch.state);
    if (refused) {
      fail(`the landing on ${ref} cannot move to \`${patch.state}\`: ${refused}. ${READ_THE_STATE(ref)}`);
    }
    saved = { ...held, ...patch };
    return claimed(context, {
      holder, minutes: lease.minutes, landing: saved,
    });
  }, ref, () => read);
  return landingOf({ [LANDING]: saved });
};
