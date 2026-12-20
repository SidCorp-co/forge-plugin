/* `record note` on a tracker taking no `releaseNotes.title` printed an owed title that no write could
   clear (ISS-159). */
import assert from "node:assert/strict";
import test from "node:test";

import { tempRoom } from "../../../fixtures.mjs";

process.env.XDG_CONFIG_HOME = tempRoom("note-title-owed-");
const { deployedOwed, viewFrom } = await import("../../../../src/flow/earned.mjs");
const { forgetNoTitle, rememberNoTitle } = await import("../../../../src/tracker/declared/note-title.mjs");

const titleOwed = () => {
  const issue = { status: "awaiting_release", plan: "x", acceptanceCriteria: "1. The first outcome.",
    releaseNotes: { section: "Fixed", userFacing: "it works", technical: null } };
  return deployedOwed(viewFrom("the-uuid", issue, []), "ISS-3").filter((one) => /no title/u.test(one.what));
};

test("a note stored without its title is owed one until a write learns the tracker takes none", () => {
  forgetNoTitle();
  assert.equal(titleOwed().length, 1);
  rememberNoTitle();
  assert.deepEqual(titleOwed(), [], "and no remedy naming --title is printed after");
  forgetNoTitle();
  assert.equal(titleOwed().length, 1, "a titled write that lands clears what was learned");
});
