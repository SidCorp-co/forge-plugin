/* `forge advance <ref> --dry-run`: the lane's move tried (forge REQ-137 BC-3). It runs every check the
   move runs — the flags, the entry check, the target, the release's close, the lease the write would
   renew or take, and the moves core serves from where the issue stands — and writes nothing: no lease,
   no transition, no step, no comment. What it prints is the call it would have sent. It answers
   `--owed`'s question only in part: that one rehearses what a status is owed and moves nothing, and
   this one says whether the move typed would be sent, so it is refused beside it. */
import { refuse } from "../../refusal.mjs";
import { sessionOf } from "../../resolve/config.mjs";
import { tried } from "../../tracker/rest.mjs";
import { statusOfPlace, stepOfPlace } from "../../tracker/declared/issue-machine.mjs";
import { HOLDING, describe, freeRefusal, lapseUnproven, leaseOf, readContext, stateOf, takeableFree, writeRefusal }
  from "../lease.mjs";
import { workUnder } from "../lease/holder.mjs";

export const DRY_FLAG = "--dry-run";

/** Where --dry-run may ride: the lane's move alone, plain or `--to`. A park and a drop are rehearsed by
 *  `--owed`, and `--set` and `--reopen` are no step of the lane. */
export const dryRunChecked = (given, wrote) => {
  const dry = Boolean(given["dry-run"]);
  if (!dry) return false;
  if (given.owed) refuse(`${DRY_FLAG} tries the move and --owed rehearses what it is owed; both write nothing. Ask for one.`);
  if (wrote === "park" || wrote === "drop") {
    refuse(`${DRY_FLAG} tries the lane's move, and a ${wrote} is rehearsed by --owed beside it, which prints what it sends and posts or what refuses it.`);
  }
  if (wrote) refuse(`${DRY_FLAG} tries the lane's move, plain or with --to; --${wrote} is no step of the lane and has no dry run.`);
  if (given.next !== undefined) refuse(`${DRY_FLAG} writes nothing, and --next is a line the move writes. Ask for one.`);
  return true;
};

/* The move, then the step, through the field writer: a refused move leaves the step where it was,
   and an issue already at the status sends its step alone, the tracker refusing a move to the status
   it is at. A failed step names the move that landed before it. */
export const moveSent = (view, status) =>
  statusOfPlace(status) !== statusOfPlace(view.issue.status) || !stepOfPlace(status);

/* Asked before a move up the ladder is sent. An unreadable standing leaves the move to core's own
   transition, which refuses it by name either way, so this is the earlier answer and never the only one. */
export const unservedMove = async (view, status) => {
  const key = view.issue.issueId;
  if (!key) return null;
  const standing = await tried("forge_issues", { action: "moves", key });
  const moves = Array.isArray(standing?.moves) ? standing.moves.map((one) => one?.to ?? one) : null;
  const to = statusOfPlace(status);
  if (!moves || moves.includes(to)) return null;
  return `core serves no move from ${statusOfPlace(view.issue.status)} to ${to} for ${key}: the moves it `
    + `serves from where the issue stands are ${moves.length ? moves.join(", ") : "none"}. Nothing was sent.`;
};

/* The lease `renew` would write, read the way it reads it and written nowhere: renewed where this run
   holds it, taken where nothing does or the record proves its holder gone, refused otherwise. */
const leaseTried = async (view, ref) => {
  const context = await readContext(view.documentId);
  const lease = leaseOf(context);
  const state = stateOf(lease, sessionOf());
  if (HOLDING.includes(state)) return "renew the lease this run holds";
  if (state === "free") {
    const status = String(view.issue.status ?? "");
    if (!takeableFree(status, context)) refuse(`${freeRefusal(ref, status, context)}\nNothing was written: ${DRY_FLAG}.`);
    return "take the lease, which nothing holds";
  }
  if (state === "gone") return `take the lease from ${describe(lease)}, whose run is gone`;
  if (state === "expired" && !lapseUnproven(lease) && !(workUnder(lease) ?? []).length) {
    return `take the lease from ${describe(lease)}, whose lapse the record proves`;
  }
  return refuse(`${writeRefusal(state, ref, lease)}\nNothing was written: ${DRY_FLAG}.`);
};

/** The move tried to its last check and printed as the calls it would send. `said` is the payload a
 *  close carries; `routed` the park a triage decided, which the move would write instead. */
export const dryRunMove = async (view, ref, status, { said = null, routed = null } = {}) => {
  const lease = await leaseTried(view, ref);
  const lines = [`advance ${ref} ${DRY_FLAG}: every check passed and nothing was written. The call would:`,
    `  1. ${lease}`];
  if (routed) {
    lines.push(`  2. post a ${routed.kind} park record naming ${routed.left} as the status it left, then move to its side status`);
    return console.log(lines.join("\n"));
  }
  const sends = moveSent(view, status);
  const unserved = sends && !said ? await unservedMove(view, status) : null;
  if (unserved) refuse(unserved);
  const data = { status: statusOfPlace(status), ...(said ?? {}), ...(view.voids ? { voidQuestions: view.voids } : {}) };
  if (sends) lines.push(`  2. send the transition ${view.issue.status} -> ${statusOfPlace(status)}: ${JSON.stringify(data)}`);
  const step = stepOfPlace(status);
  if (step) lines.push(`  ${sends ? 3 : 2}. write the work step \`${step}\``);
  return console.log(lines.join("\n"));
};
