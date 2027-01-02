/* The ask behind `resolve/session/seat.mjs`, made once a process by the lease's own reads and writes
   in `flow/lease.mjs`, so whichever verb reaches a lease first has the seat in hand before it reads a
   holder. Never where a run id was handed in: a run that named itself leases under that name, and
   sends no request for a seat. */
import { DECLARED_SOURCES, configDir, sessionSourced, userConfig } from "../../resolve/config.mjs";
import { DOOR, NO_DOOR, keepSeat, runnerSeat, seatAnswered, seatEntry, seatKey } from "../../resolve/session/seat.mjs";
import { routeAbsent } from "../../tracker/declared/no-route.mjs";
import { RUN_VAR, tried } from "../../tracker/rest.mjs";

const asking = new Map();

// cm:why only a route absent is an older core; any other refusal, an unknown project's 404 among them, places and keeps nothing, and the write it precedes meets the same tracker and says why (ISS-186)
const asked = async (dir, key) => {
  const answer = await tried("forge_issues.lease_seat", {});
  if (answer?.refused && !routeAbsent(answer.refused)) return null;
  const entry = answer?.refused
    ? { seat: runnerSeat(), from: NO_DOOR }
    : { seat: seatAnswered(answer), from: DOOR };
  keepSeat(dir, key, entry, { own: entry.from === DOOR && !entry.seat && Boolean(process.env[RUN_VAR]) });
  return entry.seat;
};

/** The seat this process writes under, or null where a run id was handed in or core placed none; the
 *  holder then falls to the rows below the seat, as it did before core knew seats. */
export const seatAsked = () => {
  if (DECLARED_SOURCES.includes(sessionSourced().source)) return Promise.resolve(null);
  const dir = configDir("forge");
  const config = userConfig();
  const key = seatKey(config);
  if (!key) return Promise.resolve(null);
  const held = seatEntry(dir, config);
  if (held) return Promise.resolve(held.seat ?? null);
  if (!asking.has(key)) asking.set(key, asked(dir, key));
  return asking.get(key);
};
