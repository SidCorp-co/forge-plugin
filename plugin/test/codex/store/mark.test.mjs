/* The hundredth answered consult is told so, counted off the log a row at a time rather than off the whole log parsed. */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { standsInNoTree, tempRoom } from "../../fixtures.mjs";

/* Imported after XDG_CONFIG_HOME moves: these tests write the log, and the developer's own is live. */
const sandbox = tempRoom("forge-codex-mark-");
process.env.XDG_CONFIG_HOME = sandbox;
standsInNoTree("forge-codex-mark");

const { logEntries, loggedWithMark, logPath, markOf } = await import("../../../src/codex/codex-log.mjs");

const ROOT = "/work/shop";
const answer = (n) => ({ kind: "consult", ok: true, reply: `F1 ${n}`, id: `c${n}`, at: `2026-12-16T00:00:${n}Z`, root: ROOT });
const noise = [
  { kind: "consult", ok: false, reply: "", id: "bad1", at: "x", root: ROOT },
  { kind: "started", id: "s1", at: "y", root: ROOT },
  { kind: "verdict", of: "c1", kept: ["F1"] },
  { kind: "consult", ok: true, reply: "", id: "empty", at: "z", root: ROOT },
];
const rows = [...Array.from({ length: 98 }, (_, n) => answer(n + 1)), ...noise];
mkdirSync(dirname(logPath()), { recursive: true });
writeFileSync(logPath(), `${rows.map((one) => JSON.stringify(one)).join("\n")}\n`);

test("the 99th answered consult carries no mark and the 100th does, as markOf over the whole log says", () => {
  assert.equal(loggedWithMark(answer(99)), null);
  const hundredth = answer(100);
  const marked = loggedWithMark(hundredth);
  const whole = markOf(logEntries(), hundredth);
  assert.equal(marked.mark, 100);
  assert.equal(marked.said, whole.said);
  assert.equal(marked.at, whole.at);
  assert.equal(marked.entries.length, whole.entries.length);
});

test("an unanswered consult is no place in the count", () => {
  assert.equal(loggedWithMark({ kind: "consult", ok: false, reply: "", id: "bad2", at: "w", root: ROOT }), null);
});
