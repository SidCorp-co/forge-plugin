/* One filing's reply, for both verbs that file: a route contributes its opening line and what it does with a soft refusal, and every other line is the same on both. Why `route.mjs` under this neither prints nor exits, and why the id goes last: docs/cli/filing.md. */
import { fail, projectScope, projectTarget } from "../../resolve/settings.mjs";
import { filedAs, keysOffered, rankSaid } from "../issue-shape.mjs";
import { commentLanded, issueLanded, sayLanded } from "./landed.mjs";
import { foldedInto, suggestionLines } from "./neighbours.mjs";
import { fileIssue } from "./route.mjs";

const sayBeside = (beside, said) => {
  for (const line of suggestionLines(beside, said)) console.log(line);
};

const echo = (answer) => console.log(JSON.stringify(answer, null, 2));

/* A bare key is resolved in whichever project its reader stands in, so a fold onto another project's
   issue names that project beside it, in the form a filing's own line prints (ISS-2151). */
const elsewhere = () => {
  const aimed = projectTarget().value;
  return aimed && aimed !== projectScope().value ? aimed : null;
};

const destination = ({ issueId }) => (elsewhere() ? `${issueId} on ${elsewhere()}` : issueId);

/* A route that names no `lost` is one whose filing the tracker does not soft-refuse, and a route
   wrong about that would read a refusal as a filing. So the default says it rather than crashing. */
const refused = (what, said) => fail(`the tracker refused ${what}: ${said}`);

/** `withKeys` are what `--with` named, offered back rather than written; `intro` is the one line a route speaks for itself; `lost` is what a route soft enough to see the tracker's own refusal does with it; `after` is a step on the issue once it exists — never on a fold, whose comment has no fields — handed the create's answer and answering with its lines, which print before the id line so that line stays last; `dropKept` is the drop the caller's own `keepOnFailure` returned for the body it kept, called once the write has landed. */
export const fileAndSay = async (asked, { withKeys = [], intro = null, lost = refused, after = null, dropKept = () => {} } = {}) => {
  const filed = await fileIssue({ ...asked, onBeside: sayBeside });
  if (filed.refusal) fail(filed.refusal.text);
  if (filed.shape.said) console.error(filed.shape.said);
  /* One drop for both routes, past the one refusal that means nothing landed: a later failure of a write that landed printing the body back reads as one to send again. */
  const where = filed.joined ? destination(filed.joined) : null;
  if (filed.answer?.refused) lost(where ? `a comment on ${where}` : "this filing", filed.answer.refused);
  dropKept();
  if (filed.joined) {
    echo(filed.answer);
    console.log(foldedInto(filed.joined, filed.answer, where));
    if (asked.module) {
      console.log(`No module was written: the filing folded onto ${where} as a comment, and a `
        + `comment carries none. The same call with \`--new\` files it as its own issue under ${asked.module.name}.`);
    }
    return sayLanded(await commentLanded(filed.joined.documentId, filed.answer, where));
  }
  if (intro) console.log(intro);
  echo(filed.answer);
  if (filed.untranslated) {
    const key = filed.answer?.issueId ?? filed.answer?.documentId;
    console.log(`${key} was filed as a draft in English: vi-natural had no model to write the Vietnamese, and a draft is not read as final.\n`
      + `Once the gateway answers, this writes it and opens the issue:\n`
      + `  forge issue ${key} --set description="$(cat -- ${filed.untranslated.file})" --set status=open --why "translated"`);
  }
  /* Read before `after`, whose proposal writes the rank and size onto the row: read after it, a
     proposal would be compared with the create as if the tracker had stored something else. */
  const landed = await issueLanded(filed.answer, { module: asked.module ?? null, sent: filed.sent });
  console.log(filedAs(filed.answer, rankSaid(filed.ranked, landed)));
  for (const line of after ? await after(filed.answer) : []) console.log(line);
  const offered = keysOffered(filed.shape.keys, withKeys,
    { filed: filed.answer?.issueId ?? filed.answer?.documentId ?? null, elsewhere: elsewhere() });
  if (offered) console.log(offered);
  return sayLanded(landed);
};
