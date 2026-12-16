/* The consult log read for one checkout: its own rows, its sibling worktrees', and the rows that name no place, and no consult of another repository parsed on the way. */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { standsInNoTree, tempRoom } from "../../fixtures.mjs";

/* Imported after XDG_CONFIG_HOME moves: these tests write the log, and the developer's own is live. */
const sandbox = tempRoom("forge-codex-here-");
process.env.XDG_CONFIG_HOME = sandbox;
standsInNoTree("forge-codex-here");

const { inRepo, logEntries, logEntriesHere, logPath } = await import("../../../src/codex/codex-log.mjs");
const { jsonlAt, jsonlWhere } = await import("../../../src/hooks/log/hook-log-file.mjs");

const PRIMARY = "/work/shop";
const SIBLING = "/work/shop-wt-7";
const STRANGER = "/work/other";
const here = { root: PRIMARY, repo: PRIMARY };

const rows = [
  { kind: "consult", id: "own001", root: PRIMARY, repo: PRIMARY, reply: 'Việt ✓ 日本, quoted "root":"/work/other"' },
  { kind: "consult", id: "sib001", root: SIBLING, repo: PRIMARY },
  { kind: "consult", id: "far001", root: STRANGER, repo: STRANGER },
  { kind: "consult", id: "far003", root: STRANGER, repo: STRANGER, sent: { nested: { root: PRIMARY } } },
  { kind: "started", id: "far002", root: STRANGER, repo: STRANGER },
  { kind: "verdict", of: "own001", kept: ["F1"] },
  { kind: "verdict", of: "own002", root: null, repo: null, kept: ["F2"] },
  { kind: "verdict", of: "own003", note: { root: STRANGER }, kept: ["F3"] },
  { kind: "consult", id: "old001", root: PRIMARY, repo: null },
  { kind: "complexity", issue: "ISS-1" },
];
const torn = '{"kind":"consult","id":"half01","root":"/work/shop"';
const last = JSON.stringify({ kind: "consult", id: "end001", root: PRIMARY, repo: PRIMARY, reply: "ý cuối" });
const lines = [...rows.map((one) => JSON.stringify(one)), torn, last];
mkdirSync(dirname(logPath()), { recursive: true });
writeFileSync(logPath(), lines.join("\n"));

const idOf = (one) => one.id ?? `${one.kind}:${one.of ?? one.issue}`;
const placeless = (one) => (one.root ?? null) === null && (one.repo ?? null) === null;
const oracle = (at) => logEntries().filter((one) => placeless(one) || inRepo(one, at));

/* What reaches JSON.parse while `run` runs: the claim is about parsing, so the parse is what is watched. */
const parsedDuring = (run) => {
  const seen = [];
  const parse = JSON.parse;
  JSON.parse = (text, ...rest) => {
    seen.push(String(text));
    return parse(text, ...rest);
  };
  try {
    run();
  } finally {
    JSON.parse = parse;
  }
  return seen;
};

test("a checkout reads its own rows, its sibling worktrees' and the placeless ones, in log order", () => {
  assert.deepEqual(logEntriesHere(here).map(idOf),
    ["own001", "sib001", "verdict:own001", "verdict:own002", "verdict:own003", "old001", "complexity:ISS-1", "end001"]);
});

test("the read is the whole log filtered by repository, from either checkout and from one snapshot of bytes", () => {
  assert.deepEqual(logEntriesHere(here), oracle(here));
  const away = { root: STRANGER, repo: STRANGER };
  assert.deepEqual(logEntriesHere(away), oracle(away));
  assert.deepEqual(logEntriesHere(here, readFileSync(logPath())), oracle(here));
});

test("another repository's consult and started lines are never parsed; one a nested field ties to this checkout is parsed and still left out", () => {
  const seen = parsedDuring(() => logEntriesHere(here));
  assert.equal(seen.some((text) => text.includes("far001") || text.includes("far002")), false);
  assert.equal(seen.length, lines.length - 2);
  assert.equal(logEntriesHere(here).some((one) => one.id === "far003"), false);
});

test("a slice boundary changes nothing: every slice size reads the rows the whole text holds, multibyte and unterminated last line included", () => {
  for (const slice of [1, 2, 7, 64, 1 << 22]) {
    assert.deepEqual(jsonlWhere(logPath(), () => true, slice), jsonlAt(logPath()), `slice ${slice}`);
  }
  assert.equal(jsonlWhere(logPath(), () => true, 1).at(-1).reply, "ý cuối");
});

test("a missing store is no rows", () => {
  assert.deepEqual(jsonlWhere(join(sandbox, "absent.jsonl"), () => true), []);
});
