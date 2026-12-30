/* Whether a blocking edge still holds its dependant back: the one reading `forge advance`, `forge
   next` and `forge resume` all spend, so none of them can say of an edge other than the rest do. */
import { need } from "../machine.mjs";
import { CLOSES_FROM } from "../machine.mjs";
import { statusOfPlace } from "../../tracker/declared/issue-machine.mjs";
import { edgeExpired, ordersEdge } from "../../tracker/edges/kinds.mjs";
import { statusKind } from "../../tracker/rest.mjs";

/* The tracker answers this on the edge itself, so the check reads the edge rather than the list it
   arrived in: `relations.blockedBy` carries mentions beside orderings. The kind's row is the
   fallback where no such field came, and an edge carrying neither came from somewhere else. */
/* The two statuses core's blocker gate settles at, and the one it settles a landed blocker at: core
   reads a blocker settled once its merge mark stands, the release that moves it on being no longer the
   blocker's to wait for (REQ-137 BC-2). */
const SETTLED = [CLOSES_FROM, "closed"];
const SETTLED_LANDED = "in_progress";

export const gatesDispatch = (edge) =>
  edge.gatesDispatch === undefined ? ordersEdge(edge) : edge.gatesDispatch === true;

/** Whether a blocker at this status no longer holds anything: core settles a blocker at
 *  `awaiting_release` or `closed`, or at `in_progress` once its merge mark stands (`mergedAt`, the
 *  edge's `otherMergedAt`), and one that ended where nothing will land holds nothing either. A place
 *  inside `in_progress` is read as the status core holds it at. A dropped blocker ends the ordering as
 *  a closed one does (ISS-347). */
export const blockerEnded = (status, mergedAt = null) => statusKind(status)?.landsNothing === true
  || SETTLED.includes(statusOfPlace(status)) || (statusOfPlace(status) === SETTLED_LANDED && Boolean(mergedAt));

/* The tracker gates on a merged mark and core settles a blocker at it, so the status is a second and
   independent test — the *blocker's*, which a caller reading the blocker's own row names. */
export const holdsBackFrom = (edge, blocker, mergedAt = edge.otherMergedAt) =>
  gatesDispatch(edge) && !edgeExpired(edge) && !blockerEnded(blocker, mergedAt);
export const holdsBack = (edge) => holdsBackFrom(edge, edge.otherStatus);

export const ordersSaid = (edge, blocker) => {
  if (edgeExpired(edge)) return "the edge expired";
  if (!gatesDispatch(edge)) return `a ${edge.kind ?? "kindless"} edge orders none`;
  return `the blocker is ${blocker ?? "unread"}`;
};

/* Named in the refusal: an ordering constraint and a mention read alike on a line of their own. */
const edgeKind = (edge) => (edge.kind ? `a ${edge.kind} edge` : "an edge whose kind the tracker did not name");

export const blockersOwed = ({ issue }) =>
  (issue.relations?.blockedBy ?? [])
    .filter(holdsBack)
    .map((one) =>
      need(
        `${one.otherDisplayId} gates this by ${edgeKind(one)} and is ${one.otherStatus}, which core does not yet read as settled (its merge marked, awaiting_release or closed)`,
        `forge advance ${one.otherDisplayId}`,
      ),
    );
