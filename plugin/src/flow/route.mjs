/* Where an issue goes next, and what that costs: the park it resumes from, the reopen a person's
   word left it at, and the one target the verb may move it to. What each status is earned by, and
   the record it is read out of, is earned.mjs. The flow: `forge guide contract the-flow`. */
import { citedClauses } from "../spec/checked.mjs";
import { sayIfChanged, sessionKey } from "../shown/ledger.mjs";
import { Refused, refuse } from "../refusal.mjs";
import { CLOSES_FROM, TRIAGES, atMinute, commandAt, criterionNumber, looksIn, missingLines, need, planFlags, unwrap }
  from "./machine.mjs";
import { statusKind } from "../tracker/rest.mjs";
import { unreadId, withRuntime } from "./earned/asks.mjs";
import { closeHeld } from "./route/close.mjs";
import { movedByRelease } from "./route/release-moves.mjs";
import { coreJudged, coreReadLines, withCoreVerdicts } from "./earned/core-verdicts.mjs";
import { designReadLines } from "./earned/core-design.mjs";
import {
  BUILD_AT,
  CHECKS,
  JUDGED_AT,
  LADDER,
  PARK_STATUS,
  SIDE,
  SILENT,
  announcedAt,
  atLeast,
  atThisReopen,
  buildsAt,
  blockersOwed,
  correctedForm,
  holdsBack,
  nextOf,
  lookAnswered,
  parkRecord,
  parkThatSet,
  personLooks,
  relayedSince,
  rulingAtThisReopen,
  sameLanding,
  setForm,
  shapeGaps,
  stepAfter,
  viewFrom,
} from "./earned.mjs";
import { asksIndependent, releasePolicy, stagingDeploy } from "../tracker/project-config.mjs";
import { REBUILT_FORM, builderProblem } from "./landing/reconstruction.mjs";
import { landsOutsideGit } from "./record/judged/landing.mjs";
import { markReadLines, markedCommit } from "./record/judged/mark-read.mjs";
import { blockedClearedBy } from "./park/blocked.mjs";
import { draftSaid, draftTarget } from "./route/aboard.mjs";
import { DRAFT } from "../rank/weights.mjs";
import { shortSha } from "../tracker/evidence.mjs";
import { HELD } from "../tracker/declared/issue-machine.mjs";

/* What a `blocked` park waits on where no edge speaks for its blocker, said beside the answer route
   every other unanswered park names. */
const NO_EDGE = ", and no edge that gates dispatch blocks this issue, so nothing on the record stands "
  + "for the blocker it waits on but the word of whoever saw that blocker clear";

/* A park is a checkpoint with a person at it: the reply that resumes it is a comment by somebody
   other than whoever parked the issue, or that person's answer relayed on the record, which is the
   only one a run on the parker's own credential can present. A hold nobody was asked to answer
   resumes by hand. A blocked hold is a person's to answer where no edge speaks for its blocker, and
   otherwise the edges' to lift, or the builder's where the landing parked it (park/blocked.mjs). */
const resumeOwed = (view, held, ref) => {
  const kind = held.record.fields.kind;
  const left = held.record.fields.left;
  const since = held.comment.createdAt ?? "";
  const replied = relayedSince(view, since) || view.comments.some(
    (one) => (one.createdAt ?? "") > since && one.authorId && one.authorId !== held.comment.authorId,
  );
  if (view.issue.status === SILENT) {
    if (kind !== "blocked") {
      return [need(`the hold is kind ${kind}, which a person lifts, and lifting it writes a status no `
        + "entry check read", setForm(ref, left))];
    }
    if (blockedClearedBy(view, held) !== "answer") return blockersOwed(view);
  }
  return replied
    ? []
    : [need(
      `the park is kind ${kind} and nobody has answered it since ${atMinute(since)}`
        + `${view.issue.status === SILENT ? NO_EDGE : ""}. An answer is `
        + "a comment by an author other than whoever parked it, or the answer of whoever the park "
        + "asks, carried onto the record naming who gave it; a comment on the parker's own credential "
        + `answers nothing, whoever composed it. The advance that reads one resumes the issue to ${left}`,
      `forge record answer ${ref} --from "<who answered>" --quoted "<their words>"`,
    )];
};

/* The tracker's own status for a reopen, which is no step of the flow: it is where a finding leaves
   an issue — a person's, or a judging run's — and the agent's triage of it routes what follows. */
export const REOPEN = "reopen";
// cm:why wrong-commit falls to the judging rung, not the build one: the verdicts named a commit other than the one that landed, so the answer is fresh verdicts at the landing and never a fail or a criterion rewrite — the code was never in question (ISS-32).
const FALLS_TO = { "wrong-test": HELD.test, "not-met": HELD.build, "wrong-commit": HELD.test };

/** Whether the issue is being built again: at the reopen itself, or at a status of the flow below the
 *  one a build hands over at. A side status says nothing of a rebuild, so it answers no. This is what
 *  lets a second landing begin over the `done` a first one left (ISS-2073). */
export const landsAgain = (status) => status === REOPEN || (LADDER.includes(status) && buildsAt(status));

/* Where a reopen goes back to, read from the record: a merged mark means code landed, so this is the reopen of a close and the contract sends it to the rung merged work waits on. No mark means nothing landed, so it is the reopen of a drop and it goes back to the status the dropped park recorded. Null where the record says neither, which is the one answer both readers of this part. No status of the issue's own is read, so which rung a judging run holds when it blocks is not a fact this has to be told. */
const landedFrom = (view) => {
  if (view.issue.mergedAt) return CLOSES_FROM;
  const left = parkRecord(view, (one) => one === "dropped")?.record.fields.left;
  return LADDER.includes(left) ? left : null;
};

/* Said once by both: the one refusing to send an issue there, and the one finding it there already. */
const NOTHING_LANDED = "has no merged mark, so nothing landed, and no park record of kind dropped "
  + "on the page names the status a drop left, so nothing says where a reopen goes back to.";
const behindTheCut = (view) => (view.cut ? `${view.cut} The record that would say may be behind the cut. ` : "");

export const reopenForm = (ref) => `forge advance ${ref} --reopen --why "<what the finding is>"`;

export const reopenDefectForm = (ref) => `${reopenForm(ref)} --cause defect --live-read "<what the running product did>"`;

/** Why one may not be written, before the status moves: what cannot be routed out of is never entered. */
export const reopenProblem = (view, ref) => {
  if (landedFrom(view)) return null;
  return `${ref} ${NOTHING_LANDED} ${behindTheCut(view)}Nothing was sent. Whoever knows where it `
    + `belongs sets the status, and that writes one no entry check read:\n  ${setForm(ref, REOPEN)}`;
};

const landedOn = (view, ref) => {
  const left = landedFrom(view);
  if (!left) {
    refuse(`${ref} is ${REOPEN} and ${NOTHING_LANDED} ${behindTheCut(view)}Whoever knows where it `
      + `belongs sets it, and this writes a status no entry check read:\n  ${setForm(ref, "<status>")}`);
  }
  return left;
};

const FOUND = (ref, about = "") => `forge record finding ${ref} ${about}--expected "<what was `
  + `expected>" --seen "<what was seen>" --evidence <attachment|url|sha>`
  + `    (--quoted "<their words>" where a person reported it rather than this run seeing it)`;

const REOPEN_OWED = [
  [
    "finding",
    "no finding: what was expected, what was seen, and either the words of whoever reported it or "
      + "the evidence this run captured when it saw the defect itself",
    FOUND,
  ],
  [
    "triage",
    `no triage of the finding: one of ${TRIAGES.join(", ")}, and what would have caught it`,
    (ref) => `forge record triage ${ref} --outcome ${TRIAGES[1]} `
      + `--would-have-caught "<the criterion or review that would have caught it>"`,
  ],
];

const reopenOwed = (view, ref) =>
  REOPEN_OWED.flatMap(([kind, what, ask]) => {
    const held = atThisReopen(view, kind);
    if (!held) {
      const before = (view.repeated?.[kind] ?? []).length;
      return [need(
        before ? `${before} ${kind} record(s), and none of them this reopen's: each look is its own` : what,
        ask(ref),
      )];
    }
    const gaps = shapeGaps(kind, held.record, view.names);
    return gaps.length
      ? [need(`this reopen's ${kind} is not a whole payload: it lacks ${gaps.join(", ")}`, ask(ref))]
      : [];
  });

/* A triage that puts the expectation outside the specification says another issue owes it, and only
   an edge says which: prose gates nothing, so the park is refused until one gates this issue. */
const blockingOwed = (view, ref) =>
  (view.issue.relations?.blockedBy ?? []).some(holdsBack)
    ? []
    : [need(
      "the triage puts the expectation outside the specification, and no edge that gates dispatch "
        + "blocks this issue: the spec change or the new issue that owes it is the blocker",
      `forge issue <the issue that owes it> --blocks ${ref}`,
    )];

/* The outcome says how far back the work goes and never how far forward, so the status the reopen
   landed on is the ceiling: a reopened drop that landed at `approved` is not sent to `in_progress:test`. */
const lowerOf = (one, two) => (LADDER.indexOf(one) <= LADDER.indexOf(two) ? one : two);

const QUOTED = /^\d+\s*—\s*/u;

/* Each outcome names one write of its own, owed before the fall rather than after it: a triage is a
   ruling about the record as it stands, and the record has to change to match it. Presence, recency
   and the criterion named are what is checked, as everywhere here — whether a correction really
   moved the right line is the reviewer's, and a check attempting it would pass a dishonest one. */
const OUTCOME_OWED = {
  /* Which criterion was the wrong test is the finding's to name, and its record quotes that line as
     it stood: so whether the field moved is on the record too, and needs no repository. */
  "wrong-test": (view, ref, since, found) => {
    const cited = String(found?.record.fields.criterion ?? "");
    const number = criterionNumber(cited);
    if (!number) {
      return [need(
        "the triage rules a criterion the wrong test, and the finding names none, so nothing says which",
        FOUND(ref, "--criterion <n> "),
      )];
    }
    const fixed = view.latest.correction;
    if (!(fixed?.at >= since) || shapeGaps("correction", fixed.record, view.names).length) {
      return [need(
        "the triage rules the criterion the wrong test, and no whole correction since it says what moved in the criteria",
        `forge record correction ${ref} --corrects criteria:${number} --moved "<the criterion as corrected>" --why "<the finding that showed it>"`,
      )];
    }
    return view.criteria.find((one) => one.number === number)?.text === cited.replace(QUOTED, "")
      ? [need(
        `criterion ${number} still reads as the finding quoted it, so nothing was corrected`,
        `forge record criteria ${ref} <criteria.md>`,
      )]
      : [];
  },
  "not-met": (view, ref, since, found) => {
    const named = criterionNumber(found?.record.fields.criterion);
    /* Whole, because a comment carrying the tag and little else reaches this the same way the
       finding and the triage do, and a verdict with no commit or no evidence supersedes nothing. */
    const failed = [...view.verdicts].some(([number, one]) =>
      one.at >= since && one.record.fields.verdict === "fail" && (!named || number === named)
      && !shapeGaps("verdict", one.record, view.names).length);
    if (failed) return [];
    return [need(
      "the triage rules the criterion not met, and no failing verdict since it"
        + `${named ? ` on criterion ${named}, which the finding names,` : ""} supersedes the passing one`,
      `forge record verdict ${ref} --criterion ${named || "<n>"} --verdict fail ${withRuntime(view, unreadId(view))} --evidence <attachment|url|sha>`,
    )];
  },
  /* Every criterion that carries a verdict is owed a new whole one since the triage; whether that
     verdict names the landing is the reopen rule's to judge — it bounced the issue — so this reads
     presence and recency alone, as the others here do (ISS-32). */
  "wrong-commit": (view, ref, since) => {
    const stale = [...view.verdicts]
      .filter(([, one]) => !(one.at >= since) || shapeGaps("verdict", one.record, view.names).length)
      .map(([number]) => number);
    if (view.verdicts.size && !stale.length) return [];
    return [need(
      "the triage rules the verdicts named the wrong commit, and not every criterion has a fresh verdict since it at the landed commit",
      `forge record verdict ${ref} --criterion ${stale[0] ?? "<n>"} --verdict pass ${withRuntime(view, unreadId(view))} --evidence <attachment|url|sha>`,
    )];
  },
};

const reopenTarget = (view, ref) => {
  const landed = landedOn(view, ref);
  const missing = reopenOwed(view, ref);
  /* The landed status is only the ceiling the triage falls under: printed as the next status, it
     told the reader of a destination nobody had chosen yet (ISS-45). */
  if (missing.length) return { next: landed, missing, resumed: false, undecided: true };
  const ruling = rulingAtThisReopen(view);
  const held = ruling.record.fields;
  if (held.outcome !== TRIAGES[2]) {
    return {
      next: lowerOf(landed, FALLS_TO[held.outcome]),
      missing: OUTCOME_OWED[held.outcome](view, ref, ruling.at, atThisReopen(view, "finding")),
      resumed: false,
    };
  }
  return {
    next: PARK_STATUS.blocked,
    missing: blockingOwed(view, ref),
    resumed: false,
    park: { kind: "blocked", left: landed, why: `the triage rules the expectation not in the specification: ${held["would-have-caught"]}` },
  };
};

/* What the last rung will want, said at the rehearsal rather than at the refusal two statuses later:
   ISS-3's run showed that an obligation nobody is told about early is one that slips. */
export const lookAhead = (view, ref) => {
  const said = personLooks(view.flags, view.release, view.witnessed);
  if (!said || atLeast(view.issue.status, CLOSES_FROM) || lookAnswered(view)) return null;
  return `Ahead: the release that moves this issue to ${CLOSES_FROM} owes a person's look first, because the plan declares ${said}. Ask for it with
`
    + `  forge advance ${ref} --park ${looksIn(view.flags)} --why "<why>" --evidence <attachment|url|sha>`;
};

/* One gate, read by the line and by the fetch that feeds it: a screen change below the judging rung,
   and not that rung being next, nothing arriving there until the change has landed. */
const credentialOwed = (flags, status) =>
  (flags.screen === "yes" && !atLeast(status, JUDGED_AT));

/* Said while a run can still do something about it, and not from the entry check, whose every item
   is one owed. An unread deploy is null or refused, never empty. advance.md. */
export const credentialAhead = (view, ref) => {
  if (!credentialOwed(view.flags, view.issue.status)) return null;
  if (!view.deploy || view.deploy.refused || view.deploy.withheld.length) return null;
  return `Ahead: ${JUDGED_AT} wants an attachment on every verdict that is not skipped, and this project
`
    + `holds no test credential, so no login reaches the rendered state. Two verdict shapes get past
`
    + `it without one — a render taken where no login is needed, cited as the evidence, and a skip —
`
    + `and each names the credential nobody has in \`--why\`. A skip taken here holds the close
`
    + `until it is judged again (ISS-1875, ISS-2430): the fresh verdict once a credential
`
    + `arrives, or, where none is ever coming, a correction of the criterion in the open instead:
`
    + `  forge record verdict ${ref} ${unreadId(view)} --criterion <n> --verdict skipped --why "<which credential>"
`
    + `  ${correctedForm(ref, "<n>")}
`
    + "  forge guide issue-flow verification";
};

/* Said to the builder, because only its capture names it: under an independent judgement every
   verdict is read against a checkpoint naming the run that built the change (`builderProblem`), the
   entry check at the judging rung is where that is found missing, and by then the capture's window
   has closed at the merge (ISS-1798). Refusing nothing: `in_progress:test` is not earned by a checkpoint.
   The ship mode is not read, a `ship ready` capture being this same write and silencing the line. */
export const checkpointAhead = (view, ref) => {
  if (!asksIndependent(view.release) || landsOutsideGit(view.issue)) return null;
  const at = LADDER.indexOf(view.issue.status);
  if (at < LADDER.indexOf(BUILD_AT) || at >= LADDER.indexOf(JUDGED_AT)) return null;
  const problem = builderProblem(view.landing, view.holders ?? []);
  if (!problem) return null;
  const opens = `Ahead: ${JUDGED_AT} is earned here by an independent judge's verdicts, each read `
    + `against a landing checkpoint naming the run that built the change, and ${ref} ${problem}.`;
  const merged = markedCommit(view);
  if (merged) {
    return `${opens} The change has landed at ${shortSha(merged)}, which closes the window a capture `
      + `is taken in, so the late write is what is left, naming the builder the claim history holds:\n`
      + `  ${commandAt(REBUILT_FORM(ref, shortSha(merged)), "  ")}`;
  }
  return `${opens} The capture is this run's and closes at the merge, so take it before the merge, `
    + `and once the default branch carries the change say the landing is over, where this run is `
    + `what lands it:\n  forge claim ${ref} --pushed --ready\n  forge claim ${ref} --landed`;
};

/* Said only where a park of the right kind is on the page and nothing pairs it with the move. */
const unpaired = (view, status) => {
  const stale = status !== SILENT && parkRecord(view, (one) => sameLanding(PARK_STATUS[one], status));
  if (!stale) return "";
  const carries = `The page carries a park of kind \`${stale.record.fields.kind}\`, and `;
  return announcedAt(view)
    ? `${carries}the tracker's announcement of this entry into ${status} does not sit beside it, so `
      + `nothing pairs the two: that park may already have caused a move of its own, and reading it `
      + `twice would send the issue to a status this entry does not earn. `
    : `${carries}the page carries no announcement at all, though the tracker announces every entry `
      + `into ${status}, so nothing says that park is what moved it. `;
};

/* Where a park's move landed and its record did not, the record alone finishes it, stamped from the
   tracker's history. The record is a comment and core reads nothing from it to move the status, so
   this route is offered at `needs_info` as at every other park landing (ISS-51). */
const finishedBy = (ref, status) => {
  const kinds = Object.keys(PARK_STATUS).filter((one) => sameLanding(PARK_STATUS[one], status));
  return `Where a park moved it and its record is what did not go up, write that record: it names the `
    + `status the tracker's history says ${ref} left, and the advance after it reads it:\n`
    + `  forge record park ${ref} --kind <${kinds.join("|")}> --why "<why it was parked>"\n`
    + "Where nothing parked it, whoever";
};

export const targetOf = (view, ref) => {
  const status = view.issue.status;
  const held = SIDE.includes(status) ? parkThatSet(view, status) : null;
  if (SIDE.includes(status)) {
    if (!held) {
      refuse(`${ref} is ${status} and no park record on the page is paired with the entry into it, `
        + `so nothing says where it came from. ${unpaired(view, status)}`
        + `${view.cut ? `${view.cut} The record that would say may be behind the cut. ` : ""}`
        + `${finishedBy(ref, status) ?? "Whoever"} knows where it belongs sets it, and this writes a `
        + `status no entry check read:\n  ${setForm(ref, "<status>")}`);
    }
    const left = held.record.fields.left;
    if (!LADDER.includes(left)) {
      const took = statusKind(left)?.replacedBy ?? null;
      refuse(`the park record on ${ref} names \`${left}\` as the status it left, which is no step of the flow. `
        + (took
          ? `The rung that took it over is \`${took}\`, which asks for more than \`${left}\` did, so the `
            + `way back is a set and not a step: `
          : `Whoever knows where it belongs sets it, and this writes a status no entry check read:\n  `)
        + `${setForm(ref, took ?? "<status>")}`);
    }
    return { next: left, missing: resumeOwed(view, held, ref), resumed: true };
  }
  if (status === REOPEN) return reopenTarget(view, ref);
  if (status === DRAFT) return draftTarget(view, ref);
  // cm:edge contract -> plugin/src/flow/route/close.mjs — the close's shortfall and its --unmet are read there
  if (status === CLOSES_FROM) return { next: "closed", missing: closeHeld(view, ref), resumed: false };
  const next = nextOf(status, view);
  if (!next) {
    refuse(`${ref} is ${status}; nothing advances from it. What sends work back from here is a `
      + `finding — a person's, or that of a run sent to judge the change — and this verb routes what `
      + `follows one, a finding then a triage:\n  ${reopenForm(ref)}`);
  }
  return { next, missing: CHECKS[next](view, ref), resumed: false };
};

/* A reading that died where `targetOf` refuses would be useless exactly where it is needed most. */
export const owedIn = (view, ref) => {
  try {
    const { next, missing, resumed, undecided = false } = targetOf(view, ref);
    return { next, missing, resumed, undecided };
  } catch (error) {
    if (error instanceof Refused) return { next: null, missing: [], refused: error.message };
    throw error;
  }
};

/** Where a reopen goes back to while its finding or triage is missing, said for the owed line and the refused move alike. */
export const undecidedSaid = (ceiling) =>
  `where it goes back to is undecided until this reopen's finding and triage are written, and no higher than ${ceiling}`;

/* Where the issue stands, in one line and one place — `advance` heads its answer with it, `resume`
   prints it, a record write ends with it (ISS-285); a refusal gives its first line, not the command. */
const owedLine = (view, ref, held) => {
  if (held.refused) return held.refused.split("\n")[0].replace(/:$/u, ".");
  const at = `${ref} is ${view.issue.status}`;
  if (!held.next) return `${at}; nothing advances from it.`;
  if (held.undecided) return `${at}; ${undecidedSaid(held.next)}: ${held.missing.length} item(s) owed.`;
  /* The one place a run's record readies and never earns: a release makes the move (REQ-137 BC-2). */
  if (movedByRelease(held.next) && !held.resumed) {
    return held.missing.length
      ? `${at}; ${held.next} is next, and only a release moves it there: what that release and the close read lacks ${held.missing.length} item(s).`
      : `${at}; ${held.next} is next, and only a release moves it there: the record is whole for it, and no move of this run's is owed.`;
  }
  return held.missing.length
    ? `${at}; ${held.next} is next and the record does not earn it: ${held.missing.length} item(s) owed.`
    : `${at}; ${held.next} is next and the record earns it. \`forge advance ${ref}\` moves it.`;
};

/* A call made only where its answer is read: a plan declaring neither line owes no person, and the
   policy is fetched only where the place being entered reads it — the test, whose rehearsal asks
   who judges before the checkpoint line speaks, and the two places at the end, one asking who judges
   and one what deploys — or where the issue stands at the top, whose refusal says whose release
   closes it. The step is `stepAfter`'s, null for a status the flow does not hold. `draft` reads it
   too, for route/aboard.mjs. */
export const policyFor = async (plan, status = null) =>
  (personLooks(planFlags(unwrap(plan))) || status === DRAFT || status === CLOSES_FROM
    || [stepAfter(BUILD_AT), JUDGED_AT, CLOSES_FROM].includes(stepAfter(status))
    ? releasePolicy()
    : null);

/* Gated as `policyFor` is, on `credentialOwed`: the fetch is async and the line is not. */
export const deployFor = async (plan, status = null) =>
  (credentialOwed(planFlags(unwrap(plan)), status) ? stagingDeploy() : null);

const ROUTES_FROM = LADDER.slice(LADDER.indexOf(BUILD_AT), LADDER.indexOf(CLOSES_FROM));

/** The one kind no entry check may ask for and every reader reads: docs/cli/record-the-unwritten.md. */
export const unaskedLines = (view, ref) => {
  if (!view.whole || !ROUTES_FROM.includes(view.issue.status) || view.repeated?.routed?.length) return [];
  return ["\n  nothing on the record says whether this run met anything that is not this issue's, "
    + "and the report reads that silence as none filed",
  `    forge record routed ${ref} --what "<what was found>" --to "<where it went>"`,
  `    forge record routed ${ref} --none "<why there was nothing>"`];
};

/** Where the issue stands and what stands in its way, as one set of lines for all three printers. */
export const owedBlock = (view, ref, held) =>
  [owedLine(view, ref, held), ...(view.issue.status === DRAFT && !held.refused ? [draftSaid(view)] : []),
    ...missingLines(held.missing), ...coreReadLines(view), ...designReadLines(view), ...markReadLines(view), ...unaskedLines(view, ref)];

/** That block printed, for `advance` and `resume` alike. */
export const shortfall = (ref, view, held) => {
  for (const line of owedBlock(view, ref, held)) console.log(line);
};

/* The line and the items it counts, said together and held together: the line carries a number and
   not the names, so a second shortfall of the same size would be deduped away whole (ISS-1103).
   Answers `{ said, changed }`, the caller printing on `changed`. */
export const owedSaid = async (documentId, issue, comments, ref, cut = null) => {
  const [release, judged] = await Promise.all([policyFor(issue.plan, issue.status), coreJudged(documentId)]);
  const view = withCoreVerdicts(viewFrom(documentId, issue, comments, cut, release, () => citedClauses(issue)), judged);
  const owed = owedIn(view, ref);
  const said = owedBlock(view, ref, owed).join("\n");
  return sayIfChanged(sessionKey(), `owed-next ${documentId}`, said);
};
