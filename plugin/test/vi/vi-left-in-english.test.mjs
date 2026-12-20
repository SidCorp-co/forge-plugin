/* A plan the model could not carry whole in one block was refused, and the hand-run fallback
   translated the typed headings so the write could not be read back (ISS-143). */
import assert from "node:assert/strict";
import test from "node:test";

import { translatedIn } from "./fake-gateway.mjs";

const PLAN = "## Files touched\n\nEdit `plugin/src/tools/vi.mjs` first.\n\nKeep this paragraph whole.\n";

const reply = (block) => (block.startsWith("#") ? block : block.includes("Edit") ? "Sửa tệp đầu tiên." : "Giữ nguyên đoạn này.");

test("a block that loses a code span stays in English, and the write is posted with the rest translated", async (t) => {
  const run = await translatedIn(t, reply, { plan: PLAN }, "vi-left-");
  assert.equal(run.status, 0, run.stderr);
  const posted = JSON.parse(run.stdout).plan;
  assert.ok(posted.includes("## Files touched"), `the typed heading stays English:\n${posted}`);
  assert.ok(posted.includes("Edit `plugin/src/tools/vi.mjs` first."), "the block it could not carry stays in English");
  assert.ok(posted.includes("Giữ nguyên đoạn này."), "the block it could translate is translated");
  assert.match(run.stderr, /left in English/u, "and the block left is named");
});
