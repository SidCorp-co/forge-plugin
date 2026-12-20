/* A tracker taking no `releaseNotes.title` stores a note without the key, and `record note` printed an
   owed title that no write could clear (ISS-159). */
import assert from "node:assert/strict";
import test from "node:test";

import { tempRoom } from "../../../fixtures.mjs";

process.env.XDG_CONFIG_HOME = tempRoom("note-title-owed-");
const { deployedOwed, viewFrom } = await import("../../../../src/flow/earned.mjs");

const titleOwed = (releaseNotes) => {
  const issue = { status: "awaiting_release", plan: "x", acceptanceCriteria: "1. The first outcome.", releaseNotes };
  return deployedOwed(viewFrom("the-uuid", issue, []), "ISS-3").map((one) => one.what).filter((what) => /no title/u.test(what));
};

test("a note read back with no title key leaves no title obligation", () => {
  assert.deepEqual(titleOwed({ section: "Fixed", userFacing: "it works", technical: null }), []);
});

test("where the tracker models titles, a null one is still owed and a written one is not", () => {
  assert.equal(titleOwed({ section: "Fixed", title: null, userFacing: "it works", technical: null }).length, 1);
  assert.deepEqual(titleOwed({ section: "Fixed", title: "It works again", userFacing: "it works", technical: null }), []);
});
