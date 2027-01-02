/* `forge sheet`: the linked-sheet read core serves a project, asked for the tab, range and row bound
   the caller named and nothing else, and core's refusal carried back by name (forge ISS-2397 c7). */
import assert from "node:assert/strict";
import test from "node:test";

import { ranAsync } from "../../../fixtures.mjs";
import { trackerFor } from "../../../fixtures/own-project.mjs";

const FORGE = new URL("../../../../bin/forge", import.meta.url).pathname;
const LINK = "https://docs.google.com/spreadsheets/d/abc123/edit#gid=7";

const ROWS = { ok: true, spreadsheetId: "abc123", title: "Leads", range: "Leads!A1:C5", tabs: ["Leads", "Done"],
  rowCount: 5, data: "a\tb\tc", redacted: false, truncated: { returned: 5, limit: 5 }, readAs: "reader@sa.example" };

const state = { issues: [], comments: {}, calls: [], answer: {} };
const { tracker, env } = await trackerFor(state);
test.after(() => tracker.close());

const ran = (argv) => ranAsync(FORGE, ["sheet", ...argv], env);
const reads = () => state.calls.filter((one) => one.name === "forge_sheet.read");

test.beforeEach(() => {
  state.calls.length = 0;
  state.answer["forge_sheet.read"] = () => ROWS;
});

test("a link with a tab, a range and a row bound asks core's sheet read for exactly those, and prints its rows", async () => {
  const run = await ran([LINK, "--tab", "Leads", "--range", "A1:C50", "--rows", "5"]);
  assert.equal(run.status, 0, run.stderr);
  const [call] = reads();
  assert.match(call.path, /^\/api\/projects\/[^/]+\/integrations\/google\/sheet-reads$/u, call.path);
  assert.equal(call.method, "POST");
  assert.deepEqual(call.sent, { link: LINK, tab: "Leads", range: "A1:C50", rows: 5 },
    "the row bound goes as a number, and nothing the caller did not name is sent");
  assert.deepEqual(JSON.parse(run.stdout), ROWS);
});

/* ISS-193: the link was read only before the first flag, so a tab named first was refused. */
test("the link and the flags are read in any order, and the link asks the same whichever side it stands", async () => {
  for (const argv of [["--tab", "Leads", LINK, "--rows", "5"], ["--tab", "Leads", "--rows", "5", LINK]]) {
    state.calls.length = 0;
    const run = await ran(argv);
    assert.equal(run.status, 0, `${argv.join(" ")}: ${run.stderr}`);
    assert.deepEqual(reads()[0].sent, { link: LINK, tab: "Leads", rows: 5 }, argv.join(" "));
  }
});

test("a spreadsheet id stands in for the link, and a call naming neither or both sends nothing", async () => {
  const byId = await ran(["--spreadsheet-id", "abc123"]);
  assert.equal(byId.status, 0, byId.stderr);
  assert.deepEqual(reads()[0].sent, { spreadsheetId: "abc123" });
  state.calls.length = 0;
  for (const [argv, says] of [
    [[], /^sheet: name the sheet, by its link or --spreadsheet-id\./mu],
    [[LINK, "--spreadsheet-id", "abc123"], /^sheet: a link and --spreadsheet-id both name the sheet; give one\. Nothing was sent\./mu],
    [["--spreadsheet-id", "abc123", LINK], /^sheet: a link and --spreadsheet-id both name the sheet; give one\. Nothing was sent\./mu],
    [[LINK, "--tab", "Leads", LINK], /^sheet: one sheet at a time, not `/mu],
    [[LINK, "--rows", "five"], /^sheet: --rows takes a whole number/mu],
    [["--sheet-tab", "Leads", LINK], /No sheet flag named --sheet-tab/u],
  ]) {
    const run = await ran(argv);
    assert.notEqual(run.status, 0, `${argv.join(" ")} was taken: ${run.stdout}`);
    assert.match(run.stderr, says, run.stderr);
  }
  assert.equal(reads().length, 0, "a refused call reached core");
});

test("core's refusal of an unshared sheet reaches the caller by name, with the address to share it with", async () => {
  state.answer["forge_sheet.read"] = () => ({ refused: "the sheet is not shared with reader@sa.example",
    code: "GOOGLE_SHEET_NOT_SHARED", status: 422 });
  const run = await ran([LINK]);
  assert.notEqual(run.status, 0, run.stdout);
  assert.match(run.stderr, /sheet: GOOGLE_SHEET_NOT_SHARED: the sheet is not shared with reader@sa\.example/u, run.stderr);
});
