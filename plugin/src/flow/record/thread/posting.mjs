/* Reading one issue and posting one record onto it, which every verb that writes a record does: the
   record verb, and the flow verbs that post beside a move. Apart from `record.mjs` because that file is
   the record verb's own, and a verb taking a helper out of another verb's module loads that verb's
   whole tree on its own path. docs/cli/record.md. */
import { translateTo } from "../../../resolve/settings.mjs";
import { mustBeShown, postComment } from "../../../tracker/comments.mjs";
import { documentIdOf } from "../../../tracker/issues.mjs";
import { refuseIfGated } from "../../../resolve/visibility.mjs";
import { finderSaid, issueLeased, renew } from "../../lease.mjs";

// cm:why a dry run reads the seat kept and asks none, so it sends no request and writes no file its plan does not need (ISS-187)
export const issueOf = async (reference, { dryRun = false } = {}) => {
  const documentId = await documentIdOf(reference);
  const body = await issueLeased({ documentId }, false, !dryRun);
  return { documentId, body };
};

/* What the stored copy will be, said where the write is made: the payload block is the record and
   travels as written, and everything a rewrite reaches is prose around it. */
const REWRITTEN = {
  record: "the payload block is stored as written; the heading above it is rewritten",
  criteria: "the criteria are rewritten, and the numbers a verdict names are what survives",
  plan: "the plan is rewritten, and the three declaration lines a later reader takes a value off are what have to survive it",
  note: "the user-facing half is rewritten and the technical half is stored as written",
};

export const sayStored = (which, language = translateTo()) => {
  if (!language) return null;
  const said = `prose ${language}: ${REWRITTEN[which]}.`;
  console.error(said);
  return said;
};

/* `renewed` is the caller whose write a moment ago renewed the lease, which a second lease write would only repeat; `soft` hands the tracker's refusal back rather than exiting, for the caller with something to say about it; `judged` is a judge's verdict past another run's lease, `lease/judged.mjs` having found one standing. */
export const post = async (documentId, body, { ref = documentId, next = undefined, patch = null, soft = false, renewed = false, finder = false, judged = false } = {}) => {
  refuseIfGated("forge_comments");
  sayStored("record");
  /* A finder's write renews the caller's own lease and touches no other, as `forge comment` does, and
     so makes the thread's read check itself: a renewal that takes no lease makes none. A judge's
     verdict makes the same check and no lease write at all, the lease standing being another run's. */
  if (judged) await mustBeShown([{ ref, documentId }]);
  else if (finder) {
    await mustBeShown([{ ref, documentId }]);
    console.error(finderSaid(ref, await renew(documentId, ref, undefined, null, { finder: true })));
  } else if (!renewed) await renew(documentId, ref, next, patch);
  const answer = await postComment(documentId, body, null, soft);
  /* Asked softly by a caller that has something to say about the failure: the tracker's own refusal
     exits the process, and the body would be lost with it. */
  if (answer?.refused) return answer;
  console.log(body);
  return answer;
};
