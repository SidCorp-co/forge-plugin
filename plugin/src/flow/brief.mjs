/* One issue's whole context assembled out of the record and the worklog, and nothing formatted:
   the printer is resume.mjs and `--json` is this object, so the screen and a tool's reading cannot
   disagree. Under earned.mjs's rule about what it may touch, for the same reason (ISS-44). */
import { SEAT, holderSourced } from "../resolve/config.mjs";
import { FIELD, leaseOf, stateOf } from "./lease.mjs";
import { sharedHolder } from "./lease/dispatched.mjs";
import { workUnder } from "./lease/holder.mjs";
import { SHAPES, atMinute, unwrap } from "./machine.mjs";
import { rebuiltSaid } from "./landing/reconstruction.mjs";
import { PARK_STATUS, SIDE, holdsBack, parkRecord, rungFieldsOf, sameLanding } from "./earned.mjs";
import { blockerEnded } from "./earned/blockers.mjs";
import { edgeExpired } from "../tracker/edges/kinds.mjs";
import { finishedAtHead, methodOf } from "../guides/phases.mjs";
import { rungOf } from "../ladder.mjs";
import { parseAll } from "./record/page.mjs";
import { markedLanding } from "./record/judged/landing.mjs";
import { lookAhead, owedIn } from "./route.mjs";
import { judgeProblems } from "./qa/verdicts.mjs";

const MARK = { pass: "✓ pass", fail: "✗ fail", skipped: "· skipped", short: "≈ short" };
const NONE = "– none";
const HEADLINE_CHARS = 200;

/* The fields of each kind a reader wants on one line, in the order they are read. The whole record
   is `forge resume <ref> --report`. A correction carries two of them because what moved and why are
   one claim split over two fields, and a line carrying only the first sends a reader who wants the
   reason to the thread to look for something the record already holds (ISS-2079). */
const HEADLINE = {
  confirmation: ["is"],
  decision: ["decision"],
  review: ["outcome", "commit"],
  correction: ["moved", "why"],
  park: ["why"],
  finding: ["seen"],
  triage: ["outcome"],
};
/* The review in lane order after the decision, because a run resuming at `in_progress` needs the
   head that was judged before anything else (ISS-47). */
const LATEST = ["confirmation", "decision", "review", "correction", "finding", "triage"];
const JOIN = " — ";

const flat = (one) => String(Array.isArray(one) ? one.join("; ") : one ?? "").replace(/\s+/gu, " ").trim();

/* An equal share of the line each, and what a short field leaves goes to the fields after it, so a
   long field cannot truncate away every field behind it. One field takes the whole share. */
const oneLine = (parts) => {
  let left = HEADLINE_CHARS - JOIN.length * (parts.length - 1);
  return parts.map((one, index) => {
    const share = Math.max(Math.floor(left / (parts.length - index)), 0);
    left -= Math.min(one.length, share);
    return one.length > share ? `${one.slice(0, share)}…` : one;
  }).join(JOIN);
};

const headlineOf = (held, kind) => {
  if (!held) return null;
  const fields = held.record.fields;
  const named = (HEADLINE[kind] ?? []).map((name) => flat(fields[name])).filter((one) => one !== "");
  const parts = named.length ? named : [flat(fields.none ?? Object.values(fields)[0])];
  return { at: atMinute(held.at), said: oneLine(parts) };
};

/* On the verdict's own row and not only on the checkpoint's line, which `rebuiltSaid` is for: a
   reader who asks for the criteria asks for verdicts and need never have read the checkpoint one
   was judged against (ISS-2045). */
/* A verdict the entry check to `in_progress:release` would refuse is flagged through that check's own predicate,
   so a builder's pass under an independent judgement stops reading like a judge's (ISS-1497). */
/* Core's own weighing where it was read, the thread's row elsewhere: a criterion core holds a latest
   verdict on is earned by that verdict whatever an older thread row says, so the mark and the count
   read off core and never the superseded row, and `judgeProblems` weighing the same set refuses no such criterion (FB-19). */
const markedCriteria = (view) => {
  const rebuilt = rebuiltSaid(view.landing).replace(/^ — /u, "");
  const refused = new Set(judgeProblems(view).map((one) => one.number));
  const core = view.coreVerdicts?.verdicts;
  return view.criteria.map((one) => {
    const held = view.verdicts.get(one.number);
    const earned = core?.get(one.number);
    const fields = earned ?? held?.record.fields;
    return {
      number: one.number,
      text: one.text,
      mark: fields ? MARK[fields.verdict] ?? `? ${fields.verdict ?? "unreadable"}` : NONE,
      ...(fields?.commit ? { commit: fields.commit } : {}),
      ...(held && rebuilt && !earned ? { judgedAgainst: `a checkpoint ${rebuilt}` } : {}),
      ...(refused.has(one.number) ? { counts: false } : {}),
    };
  });
};

/* How much of the set a restarted judge finds done, and where it resumes: a run killed mid-judgement
   leaves what it wrote, and a set that is partial has to read as partial (ISS-1497). Null where
   nothing is judged yet or everything counts, since neither leaves a remainder to point at. */
const coverageOf = (criteria) => {
  const judged = criteria.filter((one) => one.mark !== NONE);
  const next = criteria.find((one) => one.mark === NONE || one.counts === false);
  if (!judged.length || !next) return null;
  return { counted: judged.filter((one) => one.counts !== false).length, of: criteria.length, next: next.number };
};

/* Every edge, with the kind the tracker gave it and whether it holds this status back read by the
   entry check's own predicate, so the brief cannot say of an edge other than what that check did. */
const blockersOf = (view) =>
  (view.issue.relations?.blockedBy ?? []).map((one) => ({
    ref: one.otherDisplayId,
    status: one.otherStatus,
    kind: one.kind,
    gates: holdsBack(one),
    satisfied: blockerEnded(one.otherStatus, one.otherMergedAt),
    expired: edgeExpired(one),
  }));

const leaseIn = (view) => {
  const held = leaseOf(view.issue?.[FIELD]);
  if (!held) return null;
  const { history, ...rest } = held;
  const mine = holderSourced();
  const state = stateOf(held, mine.id);
  const working = workUnder(held) ?? [];
  return {
    ...rest,
    state,
    claims: history.length,
    ...(sharedHolder(held, mine) ? { holderShared: true, ...(mine.source === SEAT ? { holderSharedBy: SEAT } : {}) } : {}),
    ...(working.length ? { holderWorking: working } : {}),
  };
};

const commentsRead = (view) =>
  view.comments.map((one) => ({
    at: atMinute(one.createdAt),
    kind: one.body && /forge-record: ([a-z]+)/u.exec(unwrap(one.body))?.[1],
  }));

/* Counts and not headlines: the one line above says the latest correction, and this says how many
   more there are, so a brief admits what only `--report` can show. */
const repeatedIn = (view) => Object.fromEntries(
  Object.entries(view.repeated ?? {})
    .map(([kind, held]) => [kind, held.length])
    .filter(([, held]) => held > 1),
);

/* Three counts, because two differences are said: `standing` is the selection `--report` prints —
   every record of a kind that repeats, the latest of any other, the latest verdict per criterion —
   so the pointer promises only what that reading shows, and what `seen` holds beyond it is history a
   later record of its kind superseded. `shown` is each headline, the park, and the verdict a
   criterion's mark stands for (ISS-47). */
const standingIn = (view) =>
  Object.keys(view.latest).reduce((sum, kind) => sum + (SHAPES[kind].repeats ? view.repeated[kind].length : 1), 0)
  + view.verdicts.size + (view.unreadable?.length ?? 0);

const recordsIn = (view, latest, park) => ({
  seen: view.comments.reduce((sum, one) => sum + parseAll(one.body ?? "").length, 0),
  standing: standingIn(view),
  shown: Object.keys(latest).length + (park ? 1 : 0) + view.criteria.filter((one) => view.verdicts.has(one.number)).length,
});

/* What the row says of the work, beside the thread: a run whose records never reached the tracker
   still leaves a merged mark or a branch on the row, and an empty record read alone says no work was
   done where the change may be serving (ISS-607). The branch is the first of the three places a
   branch is written, each named, so a reader can tell the CLI's capture from core's own field. */
const BRANCH_FROM = [
  ["the worklog", (view) => view.work?.branch],
  ["the landing checkpoint", (view) => view.landing?.branch],
  ["sessionContext.branch", (view) => view.issue?.[FIELD]?.branch],
];

const rowWork = (view) => {
  const at = view.issue?.mergedAt;
  const found = BRANCH_FROM.map(([from, read]) => [from, read(view)])
    .find(([, name]) => typeof name === "string" && name.trim());
  return {
    merged: at ? { at: String(at), commit: view.issue.mergedCommitSha ? String(view.issue.mergedCommitSha) : null,
      ...(markedLanding(view.issue) ? { landing: markedLanding(view.issue) } : {}) } : null,
    branch: found ? { name: found[1].trim(), from: found[0] } : null,
  };
};

export const briefOf = (view, ref) => {
  const status = view.issue.status;
  const method = methodOf(status, finishedAtHead(view));
  const held = leaseIn(view);
  const latest = Object.fromEntries(
    LATEST
      .map((kind) => [kind, headlineOf(view.latest[kind], kind)])
      .filter(([, one]) => one),
  );
  /* The park the route resumes from, chosen the way the route chooses it: the newest park may
     land in another side status, and a brief showing that one would disagree with its own owed. */
  const criteria = markedCriteria(view);
  const park = SIDE.includes(status) ? headlineOf(parkRecord(view, (one) => sameLanding(PARK_STATUS[one], status)), "park") : null;
  return {
    ref,
    documentId: view.documentId,
    status,
    ...(method ?? {}),
    /* The answer and never the fields it came off, so a tool measuring against a rung reads the one the lane prints instead of a climb out of a page: the ship's ceiling took one from a verdict quoting the form (ISS-1012). */
    rung: rungOf(rungFieldsOf(view)),
    plan: unwrap(view.issue.plan) || null,
    criteria,
    coverage: coverageOf(criteria),
    latest,
    repeated: repeatedIn(view),
    records: recordsIn(view, latest, park),
    row: rowWork(view),
    next: held?.next ?? null,
    worklog: view.work,
    lease: held,
    /* Printed here because nothing else printed it: a checkpoint naming whose turn it is was written
       by one run and readable by none. */
    landing: view.landing,
    park,
    blockers: blockersOf(view),
    /* The one fact that says this has happened before, and the tracker keeps it as a field rather
       than a record, so nothing on the record would show it. */
    reopens: view.issue.reopenCount ?? 0,
    owed: owedIn(view, ref),
    ahead: lookAhead(view, ref),
    comments: commentsRead(view),
    whole: view.whole,
  };
};
