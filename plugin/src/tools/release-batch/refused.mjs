/* What a release-batch subcommand says when the tracker turns it down. The tracker lists every reason
   standing beside the first under `details.alsoBlocking`, which the transport's own refusal line does
   not carry, so a run told only the first would clear it and meet the second on its next call
   (ISS-1127 in the tracker's repository, ISS-1992 here). */
import { fail } from "../../resolve/settings.mjs";

const READINESS = "forge release-batch readiness";
const SITE_NOT_SHIPPED = "RELEASE_SITE_NOT_SHIPPED";
const SITE_NOT_SHIPPED_ROUTE = "A site production counts has not shipped, so this release has not: deploy that site or press "
  + "its confirm, then send it again naming every site with --site <name>=<serves>; or abort the release.";

/* The subcommands that ask the tracker to release something, whose refusal readiness explains; a
   refused read is about the read, and is pointed nowhere else. */
const RELEASING = new Set(["start", "finish", "record"]);

/** One reason the tracker gave, as `<code>: <sentence>`, whichever field its sentence came in, or `<code> at <step>: <sentence>` where it names the step it stopped at. */
export const reasonSaid = (code, said, step = null) =>
  `${code ?? "UNNAMED"}${step ? ` at ${step}` : ""}: ${said ?? "(the tracker gave no sentence)"}`;

const reasonLine = (one) => `  ${reasonSaid(one?.code, one?.message)}`;

/** The refusal whole: the tracker's first reason as it said it, every other one it listed, and, for
 *  a write, the read that lists them all. A call nobody answered is not a refusal and is said as it
 *  came. */
const refusedRelease = (verb, answer) => {
  if (answer?.status === undefined) fail(`release-batch ${verb}: ${answer.refused}`);
  const also = answer.details?.alsoBlocking ?? [];
  const beside = also.length
    ? `\nAlso standing, by the tracker's own list:\n${also.map(reasonLine).join("\n")}`
    : "";
  const route = RELEASING.has(verb) ? `\nEvery reason a release would be refused now: ${READINESS}` : "";
  const site = answer.code === SITE_NOT_SHIPPED ? `\n${SITE_NOT_SHIPPED_ROUTE}` : "";
  fail(`release-batch ${verb}: the tracker refused it.\n${answer.refused}${site}${beside}${route}`);
};

/** One soft call's answer, or the refusal above. */
export const answeredOr = (verb, answer) => (answer?.refused ? refusedRelease(verb, answer) : answer);

export const reasonLines = (list) => (list ?? []).map(reasonLine);
