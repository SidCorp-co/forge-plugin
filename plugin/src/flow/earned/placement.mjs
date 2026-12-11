import { HELD, statusOfPlace, stepOfPlace } from "../../tracker/declared/issue-machine.mjs";
import { writeFields } from "../../tracker/field-write.mjs";
import { askedInSource } from "../../resolve/flags.mjs";
import { Refused, refuse } from "../../refusal.mjs";
import { unwrap } from "../machine.mjs";
import { renew } from "../lease.mjs";

/** The row as the plan it is: a bare `in_progress` with no plan, no work step and no merged mark is the plan, not the build, on a tracker that holds the step. */
export const placedAt = (body) => (body?.trackerStatus === statusOfPlace(HELD.plan) && body.status === HELD.build
  && body.workState !== undefined && !body.workState?.step && !body.mergedAt && !unwrap(body.plan) ? { ...body, status: HELD.plan } : body);

/** The work step written after a move, or the move's own refusal named against the step. */
export const stepped = async (view, ref, status, moved) => {
  const step = stepOfPlace(status);
  const to = moved ? statusOfPlace(status) : null;
  /* A move answered at another status is the caller's to refuse, and no step is written over it. The
     written row leaves out a status that landed as sent, so only one it names is another. */
  const answered = moved?.trackerStatus ?? moved?.status;
  if (moved?.refused || !step || (answered !== undefined && answered !== to)) return moved;
  /* A tracker whose whole read carries no workState column refuses that write, so the step is kept in the lease's worklog instead, which is where a bare in_progress reads it back from (ISS-151). */
  if (view.issue?.workState === undefined) {
    await renew(view.documentId, ref, undefined, { step });
    return { ...(moved ?? {}), status };
  }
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
