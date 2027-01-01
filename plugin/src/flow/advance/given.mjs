/* What `forge advance` was given, judged whole before an endpoint is resolved or a credential spent:
   every flag is used or refused here, and a refusal names the call that does what was meant. */
import { exclusive, flags, pullRepeated } from "../../resolve/flags.mjs";
import { reasonRefusal } from "../../tracker/caps/reason-cap.mjs";
import { refuse } from "../../refusal.mjs";
import { unmetOf } from "../route/close.mjs";
import { movedByRelease, releaseMovesSaid } from "../route/release-moves.mjs";
import { ASKS_A_QUESTION, needsProblem } from "../park/compose.mjs";
import { PARK_LANDINGS, parkForm } from "../earned.mjs";
import { LEGACY_STATUSES } from "../../tracker/declared/issue-machine.mjs";
import { reopenDefectForm } from "../route.mjs";
import { nextLine } from "../lease.mjs";
import { voidsChecked } from "../park/void-questions.mjs";
import { DRY_FLAG, dryRunChecked } from "./dry-run.mjs";

/* Both names are in argv, so a --needs the tracker would mint nothing from is turned away in the parse — before an endpoint is resolved and before a credential is spent — rather than dropped on the way to a payload. */
const needsChecked = (given, ref) => {
  if (given.needs === undefined) return null;
  if (given.park !== ASKS_A_QUESTION) {
    refuse(`--needs is what would settle the question, and only a ${ASKS_A_QUESTION} park mints `
      + `the answer box that carries it:\n`
      + `  forge advance ${ref} --park ${ASKS_A_QUESTION} --why "<why>" --needs "<what would settle it>"`);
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

export const readFlags = (rest, ref, usage) => {
  const pulled = pullRepeated(rest, "--evidence", "advance", { usage });
  const given = flags(pulled.rest, "advance", ["--owed", "--drop", "--reopen", DRY_FLAG], { usage });
  const evidence = pulled.values;
  const [wrote] = exclusive(given, ["park", "drop", "set", "reopen"], "advance",
    "forms: a drop is the park kind `dropped`, --reopen is the one status a finding earns, and --set names the status outright; a park goes where its kind says");
  const writes = wrote !== undefined;
  if (given.owed && (given.set || given.reopen)) {
    refuse("--owed moves nothing: it rehearses a park or a drop, and --set and --reopen write with no rehearsal. Ask for one.");
  }
  if (writes && given.to) refuse("--to names the status to advance to; --set and a park each say where they go.");
  /* Before any read, as the --set below it: no issue standing anywhere earns this move from a run. */
  const handMove = [given.to, given.set].find((one) => one !== undefined && movedByRelease(one));
  if (handMove) refuse(releaseMovesSaid(ref, `${given.set ? "--set" : "--to"} ${handMove} names the move to it`));
  /* A park is recorded with one verb, so a set into the status a park lands in is refused before any
     read, a name core retired for one of those statuses included (ISS-2279 c58). */
  const parks = given.set === undefined ? undefined : [given.set, LEGACY_STATUSES[given.set]].find((one) => PARK_LANDINGS.includes(one));
  if (parks) {
    refuse(`--set ${given.set} would put ${ref} in ${parks}, a status only a park enters: the park writes the record `
      + `that says why and where the issue left, and a set would write the status without it. Nothing was sent:\n  ${parkForm(ref, parks)}`);
  }
  if (writes && !given.why) refuse(`--${wrote} needs --why: `
    + "the reason is what the record carries about it.");
  if (given.why && !writes && given.to !== "closed") {
    refuse("--why belongs to --park, --drop, --set or --to closed; nothing else here takes a reason.");
  }
  /* Every form here sends --why as the move's reason, and a park posts its record first. */
  const long = given.why ? reasonRefusal("forge_issues.transition", given.why) : null;
  if (long) refuse(`advance: ${long}`);
  if (evidence.length && !writes) refuse("--evidence belongs to the park record; a check reads the evidence already on the issue.");
  const asked = given.next !== undefined;
  if (asked && given.owed) refuse("--owed moves nothing and --next is a write. Ask for one.");
  if (asked && writes) refuse("a park says what it waits for in --why; the claim that resumes it sets --next.");
  if (given.unmet !== undefined && (writes || given.owed)) {
    refuse("--unmet rides the close a plain advance makes from awaiting_release, and nothing else here sends it.");
  }
  const dryRun = dryRunChecked(given, wrote);
  return { ...given, dryRun, unmet: unmetOf(given.unmet), evidence, cause: causeOf(given, ref), needs: needsChecked(given, ref), next: nextLine(given.next), voids: voidsChecked(given) };
};
