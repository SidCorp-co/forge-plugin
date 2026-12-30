/* Only a release moves an issue to `awaiting_release` (forge REQ-137 BC-2): core refuses every other
   move there `AWAITING_RELEASE_BY_RELEASE_ONLY`, so a run's lane ends at the merge mark, the issue
   standing landed at `in_progress:release`, and the release that carries it moves it on and closes
   it. Said here, before a credential is spent, by every verb that would otherwise send that move:
   the plain advance, `--to`, `--set`, a record write whose rung it would be, and the landing's walk. */
import { CLOSES_FROM } from "../machine.mjs";
import { HELD, statusOfPlace } from "../../tracker/declared/issue-machine.mjs";

export const BY_RELEASE_ONLY = "AWAITING_RELEASE_BY_RELEASE_ONLY";

/** The last place a run moves an issue to: landed, its verdicts written, waiting for a release. */
export const LANDED_AT = HELD.release;

/** Whether a move into this place is a release's and never this CLI's. */
export const movedByRelease = (place) => statusOfPlace(place) === CLOSES_FROM;

const releaseRoutes = (ref) => [
  `  forge release-batch start ${ref}   (a batch over it, which moves it and closes it)`,
  `  forge release-batch record ${ref} --commit <sha> --account "<what shipped>"   (a release already made)`,
];

/** The refusal of a hand move to `awaiting_release`, worded as core's and sent before it; `lead` is
 *  the clause saying which call asked for it. */
export const releaseMovesSaid = (ref, lead) =>
  [`${lead}, and only a release moves an issue to \`${CLOSES_FROM}\`: core refuses the move by `
    + `hand ${BY_RELEASE_ONLY}, so nothing was sent. The landing ends at the merge mark `
    + `(\`forge record merged ${ref}\`, or \`forge record landed ${ref} --sha <40-hex>\`), which moves no `
    + "status; the release that carries the issue moves it there:",
  ...releaseRoutes(ref),
  `To set the work down instead: forge advance ${ref} --park <kind> --why "<why>"`].join("\n");
