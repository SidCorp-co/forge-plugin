/* How many model calls a consult is given, and what it tells its caller about having reached them. A
   subject of its own because `codex-plan.test.mjs` is at the lines one file may hold. */
import assert from "node:assert/strict";
import test from "node:test";

import { tempRoom } from "../../fixtures.mjs";

/* Imported after XDG_CONFIG_HOME moves: the live config directory holds a working token. */
process.env.XDG_CONFIG_HOME = tempRoom("forge-codex-budget-");

const { budgetFor, budgetSaid, endedAtBudget, plannedLimits } = await import("../../../src/codex/codex-plan.mjs");

const LIMITS = { base: 3, ceiling: 5 };

/* A clipped part is the one thing that reliably costs a retrieval round. A bodies pass is given no
   call less: at two or three it read nearly as much as a diff pass and ended at its budget in 97% of
   4,811 (ISS-184). */
test("the budget is the base, and each clipped part earns a call up to the ceiling", () => {
  assert.equal(budgetFor({ ...LIMITS }), 3);
  assert.equal(budgetFor({ ...LIMITS, clipped: 1 }), 4);
  assert.equal(budgetFor({ ...LIMITS, clipped: 9 }), 5, "the ceiling is the ceiling");
  assert.deepEqual([plannedLimits().base, plannedLimits().ceiling], [8, 10], "the defaults ISS-184 measured");
});

/* A ceiling below the base would silently cap every consult under what the caller configured. */
test("a ceiling under the base does not lower the base", () => {
  assert.equal(budgetFor({ base: 4, ceiling: 2 }), 4);
});

test("the line beside the verdict says the calls used of the budget, and where reading was refused, how to give more", () => {
  assert.equal(endedAtBudget({ calls: 8, budget: 8 }), true);
  assert.equal(endedAtBudget({ calls: 3, budget: 8 }), false);
  assert.equal(budgetSaid({ calls: 3, budget: 8, atBudget: false }), "codex: answered in 3 of 8 call(s), before its budget ran out.");
  const cut = budgetSaid({ calls: 10, budget: 10, retriedFrom: 8, atBudget: true });
  assert.match(cut, /^codex: ended at its budget, 10 of 10 call\(s\), carried on past a first budget of 8: further reading was refused /u);
  assert.match(cut, /Pass --rounds <n> above 10, or raise `codex\.rounds` in /u);
});
