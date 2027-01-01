/* Which reader each park kind speaks to, and so which side status it lands in; the names one
   landing is held under, what proves them one, and the write order that follows from it:
   docs/cli/advance-what-it-sends.md. */
/* `needs_info` is the side status every park on a person lands in: a park that waits on a person,
   resumed through the question row core transitions on when the park is answered, never by reading a
   posted comment as the reply (ISS-26, ISS-51). The kind of wait is carried as `waitingKind`
   (`../park/compose.mjs:waitsFor`). */
export const NEEDS_INFO = "needs_info";

export const PARK_STATUS = {
  question: NEEDS_INFO,
  "screen-review": NEEDS_INFO,
  "destructive-migration": NEEDS_INFO,
  "release-decision": NEEDS_INFO,
  "code-review": NEEDS_INFO,
  "rolled-back": "on_hold",
  "no-way-back": "on_hold",
  unshippable: "on_hold",
  blocked: "on_hold",
  paused: "on_hold",
  crashed: "on_hold",
  dropped: "dropped",
};

export const SIDE = [NEEDS_INFO, "on_hold"];

/* Every status a park lands in. A park is recorded with one verb, so these are statuses no other
   write puts an issue in: a set there was a park's transport without a park's record (ISS-2279). */
export const PARK_LANDINGS = [...new Set(Object.values(PARK_STATUS))];

/** The one write that reaches a park landing: the drop where it is `dropped`, else a park of a kind
 *  that lands there. */
export const parkForm = (ref, status) => (status === "dropped"
  ? `forge advance ${ref} --drop --why "<why it is dropped>"`
  : `forge advance ${ref} --park <${Object.keys(PARK_STATUS).filter((kind) => PARK_STATUS[kind] === status).join("|")}> `
    + `--why "<why it is parked>"`);

/* The two statuses an issue owes nothing further from. Named beside the park kind that reaches one
   of them, because both readers of the pair ask the same question of it: the plan scope a tree no
   longer holds, and the escapes whose promise ended when the owing did (ISS-2111). */
export const NO_LONGER_OWES = ["closed", "dropped"];

/* One landing is one status, now that core holds no second name for any of them. */
export const sameLanding = (one, other) => one === other;

export const onNeedsInfo = (status) => sameLanding(status, NEEDS_INFO);
