/* The ask behind `resolve/session/seat.mjs`, made by each lease writer before it reads its holder, once
   a process, and never where a run id was handed in: a run that named itself leases under that name,
   and sends no request for a seat. */
import { ASKED, WORKTREE, configDir, sessionSourced, userConfig } from "../../resolve/config.mjs";
import { DOOR, NO_DOOR, keepSeat, runnerSeat, seatAnswered, seatEntry, seatKey } from "../../resolve/session/seat.mjs";
import { tried } from "../../tracker/rest.mjs";

const HANDED = ["granted", ASKED, WORKTREE];
const NOT_SERVED = 404;

const asked = new Set();

/** The seat this process writes under, or null where a run id was handed in or core placed none; the
 *  holder then falls to the rows below the seat, as it did before core knew seats. */
export const seatAsked = async () => {
  if (HANDED.includes(sessionSourced().source)) return null;
  const dir = configDir("forge");
  const config = userConfig();
  const key = seatKey(config);
  if (!key) return null;
  const held = seatEntry(dir, config);
  if (held?.from === DOOR || asked.has(key)) return held?.seat ?? null;
  asked.add(key);
  const answer = await tried("forge_issues.lease_seat", {});
  /* Any other refusal places nothing: the write it precedes meets the same tracker and says why. */
  if (answer?.refused && answer.status !== NOT_SERVED) return held?.seat ?? null;
  const entry = answer?.refused
    ? { seat: runnerSeat(), from: NO_DOOR }
    : { seat: seatAnswered(answer), from: DOOR };
  keepSeat(dir, key, entry);
  return entry.seat;
};
