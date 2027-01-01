/* Whether an issue's verdicts were judged by somebody other than the run that built the change. `earned.mjs` spends the first reading at `in_progress:release`, a promotion the second; why each is the shape it is: docs/cli/the-judge-and-the-deploy.md. */
import { OWN_ID, SHARED_SOURCES, sharedMeans } from "../../resolve/config.mjs";
import { CARRIES_DEPLOYMENT, JUDGE_FROM, somebodyLooked, valuesOf } from "../machine.mjs";
import { QA_MODES, asksIndependent } from "../../tracker/project-config.mjs";
import { isCommit, sameCommit, shortSha as short } from "../../tracker/evidence.mjs";
import { HAND_WRITTEN, REBUILT_FORM, builderProblem } from "../landing/reconstruction.mjs";
import { identityAsk, landsOutsideGit } from "../record/judged/landing.mjs";
import { weighable } from "../earned/core-verdicts.mjs";

export const [INDEPENDENT] = QA_MODES;

/* Off the runtime where the verdict names one, read alone so a runtime elsewhere is superseded whatever the evidence cites; else off the evidence, written before a verdict had a runtime. Never off the commit: after a merge the deployment identity is the merged head every verdict already carries, so a commit read passes an ordinary builder verdict by accident. Commit-shaped first, or a forty-digit attachment name prefixes its way past the comparison. A served commit carrying the deployment is the deployment judged, and whether it carries it is read by the verdict's write and stamped there, this rung reading no repository (ISS-2587). */
const citesDeployment = (held, deployment) => (held.runtime !== undefined
  ? sameCommit(held.runtime, deployment)
  : (held.evidence ?? []).some((one) => isCommit(one) && sameCommit(one, deployment))
    || (isCommit(held[CARRIES_DEPLOYMENT] ?? "") && sameCommit(held[CARRIES_DEPLOYMENT], deployment)));

/** Why a verdict judged at a runtime no longer stands, or null: the checkpoint names another
 *  deployment as serving. Read off the checkpoint alone, whatever the project's judgement, so no
 *  verification, finding or prose moves it; a fail is held by its own reading already. */
export const supersededProblem = (held, landing) => {
  const deployment = landing?.deployment;
  if (held.runtime === undefined || !deployment || held.verdict === "fail" || !somebodyLooked(held.verdict)) return null;
  return sameCommit(held.runtime, deployment) ? null
    : `was judged at the runtime ${short(held.runtime)}, and the landing checkpoint names ${short(deployment)} `
      + "as what the deployment serves, so it is superseded: what it exercised is no longer what runs";
};

/* An id a run inherited is the dispatching session's, and a seat the whole box's or account's: either differs from the builder's and proves nothing, which is the reading `takeRefusal` gives an inherited builder take. Absent is not inherited — the field is `newer`, so a verdict written before it is judged as it was written (ISS-705). */
const sharedJudge = (held) => SHARED_SOURCES.includes(held[JUDGE_FROM]);

/* The half of who judged that is the writer's own, so no later write to the issue makes such a
   verdict count: the rung asks it of a standing verdict and the write asks it before sending one,
   since the page keeps the latest verdict per criterion and this one would replace a judge's
   (ISS-2206). Outside git the builder is the build-time holders as a set (ISS-2402). */
const writerProblem = (held, isBuilder) => {
  if (sharedJudge(held)) {
    return `carries the judge id \`${held.judge}\`, which the record says the run inherited: `
      + `${sharedMeans(held[JUDGE_FROM])}. ${OWN_ID}`;
  }
  return held.judge && isBuilder(held.judge) ? `carries the builder's own id \`${held.judge}\`` : null;
};

const builtBy = (landing) => (judge) => judge === landing?.builder;
const heldAmong = (holders) => (judge) => holders.includes(judge);

/** The writer half on its own, for `writerChecked`, whose caller has read `asksIndependent` first. */
export const writerRefusal = (view, held) =>
  writerProblem(held, landsOutsideGit(view.issue) ? heldAmong(view.holders ?? []) : builtBy(view.landing));

/** Why this verdict earns nothing where the project asks for a second judge, or null where it stands.
 *  The two halves are two sentences: one refusal naming both buries whichever of them is satisfied,
 *  and the builder half is the one a declared reconstruction can answer (ISS-2045).
 *
 *  It asks nothing about whether a deployment was reported. That is the verification's, read at the
 *  close, and demanded here it closed the ladder above `in_progress:test` for every project
 *  asking for a judge, no ordinary landing writing the field (ISS-1788). Independence needs no
 *  reading of one. */
export const judgeProblem = (held, landing, holders = []) =>
  whoProblem(held, landing, holders) ?? supersededProblem(held, landing) ?? citedProblem(held, landing);

/* Who wrote the verdict, which a fresh judgement answers and a re-citation cannot. */
const whoProblem = (held, landing, holders) => {
  const builder = builderProblem(landing, holders);
  if (builder) return builder;
  if (!held.judge) return "carries no judge, so nothing on it says which session wrote it";
  const writer = writerProblem(held, builtBy(landing));
  if (writer) return writer;
  /* The comparison above answers nothing where there is nothing to compare with. What the record
     still settles is the one case it settles certainly: a history naming this judge and nobody else
     names the builder, whatever the checkpoint could not recover (ISS-2045). */
  if (!landing.builder && holders.includes(held.judge)) {
    return `carries the judge id \`${held.judge}\`, which the claim history on this issue names as `
      + `a run that held it while the change was being built: the checkpoint's builder is `
      + `unrecoverable, so nothing here shows this judge apart from whoever built the change`;
  }
  return null;
};

/* What the verdict cites, once its judge stands: the judgement is the judge's and only the citation
   is owed, so the ask re-cites the value held rather than asking for it again (ISS-2252).
   Conditioned on the field and never demanding it: a checkpoint that names an identity was written
   by a route that read it off the deployment, so a verdict answering to some other head judged
   something else and the reading is worth having. A checkpoint that names none leaves nothing to
   compare, and a rung refusing a comparison it cannot make is the defect above (ISS-1788). */
const citedProblem = (held, landing) => {
  if (landing.deployment && !citesDeployment(held, landing.deployment)) {
    return `cites nothing at ${short(landing.deployment)}, which is what the deployment reported running, `
      + "nor a commit its write read as carrying it";
  }
  return null;
};

export const numbered = (verdicts) => [...verdicts].sort((one, two) => one[0] - two[0]);

/* Outside git there is no checkpoint to name a builder, so `holdersOf`'s whole set stands in for one,
   and a judge is apart only from all of it: a build a second run finished has two (ISS-2402). */
const NO_OUTSIDE_BUILDER = "lands outside git, where no landing checkpoint is written, so the builder is "
  + "read off the claim history, and it names no run that held the issue while it was being built: "
  + "nothing on the record shows this judge apart from whoever built it";

const outsideProblem = (held, holders) => {
  if (!holders.length) return NO_OUTSIDE_BUILDER;
  if (!held.judge) return "carries no judge, so nothing on it says which session wrote it";
  return writerProblem(held, heldAmong(holders));
};

export const judgeProblems = (view) => {
  if (!asksIndependent(view.release)) return [];
  const holders = view.holders ?? [];
  const outside = landsOutsideGit(view.issue);
  return numbered(weighable(view)).flatMap(([number, { record }]) => {
    const who = outside ? outsideProblem(record.fields, holders) : whoProblem(record.fields, view.landing, holders);
    /* A superseded verdict is `supersededOwed`'s to name, in every judgement mode, and once. */
    const why = who ?? (outside || supersededProblem(record.fields, view.landing) ? null : citedProblem(record.fields, view.landing));
    return why ? [{ number, why, held: record.fields, recite: !who }] : [];
  });
};

/* The grant goes in front of the write where the id is what the problem was: a role handed the bare command sends it again under the same inherited id, and reads the refusal as one it cannot act on.
   Where there is no checkpoint the ask is not another verdict but the write that puts one there: a
   route that only reports where the landing is leaves the reader following it nowhere (ISS-1784).
   Two answers and not three: a checkpoint that stands is answerable by a verdict whatever it holds,
   and the branch that stood between handed back a command reprinting the refusal (ISS-1788).
   Shared flags lead: `blocksIn` gives a block only what precedes the first --criterion (ISS-2371).
   `blocks`, where given, is each criterion's own tail in place of the shared placeholder (ISS-2252). */
/* A placeholder and never the checkpoint's value: a runtime copied off the record is one nobody read off the deployment. */
export const RUNTIME_ASK = "<the whole object id the deployment reports serving>";

/** Whether a verdict saying somebody looked owes `--runtime`: a second judge asked for, in git, at a
 *  checkpoint naming what the deployment serves. The write refuses by it and every ask prints by it,
 *  so no command handed out is one the write turns back. Elsewhere no runtime is on the record for a
 *  judge to have been sent to, and owing one would hold every such issue (ISS-1788). */
export const owesRuntime = (release, issue, landing) =>
  asksIndependent(release) && !landsOutsideGit(issue) && Boolean(landing?.deployment);

/* `runtime` is `owesRuntime`'s answer, handed in by a caller holding the view: one predicate for the
   write and every ask, so no command asks for a runtime the project's write does not owe. */
export const judgeAsk = (ref, at, landing, held = null, merged = null, identity = null, holders = [], blocks = null, runtime = false) => {
  const numbers = Array.isArray(at) ? at : [at];
  const outside = identity?.flag === "landing";
  if (!landing && !outside) return REBUILT_FORM(ref, short(merged) || "<the sha the default branch carries>");
  /* A reconstruction whose builder does not stand is answered by writing it again, which names the
     builder the history does (ISS-2608). */
  if (landing?.[HAND_WRITTEN] && builderProblem(landing, holders)) {
    return REBUILT_FORM(ref, short(landing.head) || short(merged) || "<the sha the default branch carries>");
  }
  return `${sharedJudge(held ?? {}) ? "FORGE_SESSION_ID=$FORGE_RUN " : ""}`
    + `forge record verdict ${ref} ${outside ? identityAsk(identity) : `--commit ${short(landing.head) || "<sha>"}`} `
    + (runtime ? `--runtime ${RUNTIME_ASK} ` : "")
    + "--evidence <what you exercised>"
    + (blocks ?? ` --verdict ${valuesOf("verdict", "verdict")}${numbers.map((number) => ` --criterion ${number}`).join("")}`);
};

/* What a void gives up, for a landing that has to name it: judged by somebody other than the checkpoint's builder, and citing the identity the landing is about to stop holding. Whether a verdict still standing cites what is running now is the same citation read per verdict, which is `judgeProblem`'s and is spent at `in_progress:release`, and a successor builder's verdicts are neither's on a project that asked for no judge. It asks that predicate rather than keeping two of its filters: a landing counting a verdict the transition then refuses spends a promotion on a judgement that earns nothing (ISS-2045). */
export const judgedAt = (landing, verdicts, release, holders = []) => (asksIndependent(release)
  ? numbered(verdicts)
    .filter(([, one]) => judgeProblem(one.record.fields, landing, holders) === null)
    .map(([number]) => number)
  : []);
