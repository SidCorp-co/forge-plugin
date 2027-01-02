import { sessionOf } from "../../../resolve/config.mjs";
import { NO_LONGER_OWES } from "../../earned/park-status.mjs";
import { HOLDING, freeRefusal, issueFor, lapseUnproven, leaseOf, stateOf, takeableFree, writeRefusal } from "../../lease.mjs";
import { workUnder } from "../holder.mjs";

/** What a payload write does to the lease `context` holds, written nowhere: `renew` acts on it and `forge advance --dry-run` prints it, so neither answers otherwise. `act`: `renew`, `take` (`why` the rung, `lease` the one taken off, `read` the issue), `none` (a finder), `refused`. */
export const leaseDecided = async (documentId, context, ref, { finder = false, read: held = null } = {}) => {
  const lease = leaseOf(context);
  const state = stateOf(lease, sessionOf());
  if (HOLDING.includes(state)) return { act: "renew", state, lease };
  if (finder) return { act: "none", state, lease };
  if (state === "free") {
    /* Asked of the empty field alone: the three readings that guard names are what an empty field at such a status could be, and a field naming a holder and an expiry is none of them — the record says who was on it and that the lapse outlived the duration, which is the whole of what a bare reclaim asks anywhere (ISS-1660). */
    const read = held ?? await issueFor(documentId);
    const status = String(read?.status ?? "");
    if (!takeableFree(status, context)) return { act: "refused", state, lease, said: freeRefusal(ref, status, context) };
    return { act: "take", why: "free", state, lease, read };
  }
  /* The second rung of the same reading: a lease the record proves dead is as free as no lease at all, and the round the refusal charged bought nothing the caller had not already read off it. A lapse the record cannot vouch for keeps the refusal below, which is `forge claim`'s own answer at that age — one seam, read from `lapseUnproven`, so no write takes a lease that claim would refuse (ISS-1660). */
  /* And the same reading the typed claim makes, on the one route that takes a lease with no refusal in front of it: a write taking what the claim refuses is the seam this closes, and `gone` needs none, having been reached through it (ISS-1903). */
  if (state === "gone") return { act: "take", why: "gone", state, lease, read: held };
  if (state === "expired" && !lapseUnproven(lease) && !(workUnder(lease) ?? []).length) {
    return { act: "take", why: "lapse", state, lease, read: held };
  }
  /* The third rung, read only where the write would otherwise be refused, so no write the lease already admits pays the round trip: an issue nothing moves on from has no work in progress for a lease to protect, so the holder's window guards nothing and a correction to a settled record is not made to wait it out (ISS-491). */
  const read = held ?? await issueFor(documentId);
  const settled = NO_LONGER_OWES.find((one) => one === String(read?.status ?? ""));
  if (settled) return { act: "take", why: "settled", state, lease, settled, read };
  return { act: "refused", state, lease, said: writeRefusal(state, ref, lease) };
};
