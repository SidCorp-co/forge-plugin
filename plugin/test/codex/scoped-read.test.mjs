import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { standsInNoTree, tempRoom } from "../fixtures.mjs";

const sandbox = tempRoom("forge-codex-scoped-read-");
process.env.XDG_CONFIG_HOME = sandbox;
standsInNoTree("forge-codex-scoped-read");

const { logEntriesIn, logEntriesNamed, logEntriesWhere, logPath } = await import("../../src/codex/codex-log.mjs");
const { jsonlAt, jsonlBack, jsonlBackAt, jsonLines, jsonlMark } = await import("../../src/hooks/log/hook-log-file.mjs");
const { unverdicted } = await import("../../src/codex/log/replies.mjs");

const PRIMARY = "/work/primary";
const SIBLING = "/work/sibling";
const STRANGER = "/elsewhere/stranger";
const here = { root: PRIMARY, repo: PRIMARY };

const consult = (id, root, repo, extra = {}) => ({
  kind: "consult", id, ok: true, at: "2026-12-01T00:00:00.000Z", root, repo, files: [`${id}.md`],
  reply: "CODEX: 1 findings (1 major)\n- **F1 — New — major:** `a.md:1` — one.", run: "run-a", ...extra,
});
const verdict = (of) => ({ kind: "verdict", at: "2026-12-01T00:01:00.000Z", of, files: [`${of}.md`], accepted: 1, rejected: 0 });
const complexity = { kind: "complexity", at: "2026-12-01T00:02:00.000Z", key: "ISS-1", proposed: "S" };
const tag = (one) => (one.kind === "verdict" ? `verdict:${one.of}` : one.id ?? one.kind);

const write = (rows) => {
  mkdirSync(dirname(logPath()), { recursive: true });
  writeFileSync(logPath(), rows.map((one) => `${JSON.stringify(one)}\n`).join(""));
};

const unrelated = (count) => Array.from({ length: count }, (_, at) => [
  consult(`u${at}`, STRANGER, STRANGER, { run: `stranger-${at % 7}` }),
  verdict(`u${at}`),
]).flat();

test("the streamed reader returns what the whole-file reader returns, across chunk edges, multibyte text, a long line, blank lines and a torn tail", () => {
  const path = join(sandbox, "tricky.jsonl");
  const text = [
    JSON.stringify({ a: "héllo — ✓" }),
    "",
    "0",
    JSON.stringify({ big: "x".repeat(200_000) }),
    "   ",
    JSON.stringify({ edge: `${"a".repeat(65_534)}é€` }),
    JSON.stringify({ b: "ünï" }),
    '{"torn":',
  ].join("\n");
  writeFileSync(path, text);
  assert.deepEqual(jsonlAt(path), jsonLines(text));
  assert.equal(jsonlAt(join(sandbox, "never-written.jsonl")).length, 0);
});

test("the reverse reader yields what the buffer reader yields, newest first, for the same marks", () => {
  const path = join(sandbox, "marked.jsonl");
  const rows = [consult("m1", PRIMARY, PRIMARY), verdict("m1"), ...unrelated(300), consult("m2", SIBLING, PRIMARY, { reply: "é".repeat(90_000) })];
  writeFileSync(path, `${rows.map((one) => JSON.stringify(one)).join("\n")}\n{"torn":`);
  const bytes = readFileSync(path);
  for (const [any, all] of [[[jsonlMark("kind", "consult")], []], [[jsonlMark("kind", "verdict")], [jsonlMark("kind", "verdict")]],
    [[jsonlMark("root", PRIMARY), jsonlMark("repo", PRIMARY)], [jsonlMark("kind", "consult")]]]) {
    assert.deepEqual([...jsonlBackAt(path, any, all)], [...jsonlBack(bytes, any, all)]);
  }
});

test("a checkout reads its own rows, its worktrees' rows, the rows naming no place, and the verdicts of those consults, and nothing of another repository", () => {
  write([
    consult("c-here", PRIMARY, PRIMARY),
    consult("c-sib", SIBLING, PRIMARY),
    consult("c-x", STRANGER, STRANGER),
    complexity,
    verdict("c-here"),
    verdict("c-x"),
    { kind: "started", id: "s-x", at: "2026-12-01T00:03:00.000Z", root: STRANGER, repo: STRANGER },
  ]);
  assert.deepEqual(logEntriesIn(here).map(tag), ["c-here", "c-sib", "complexity", "verdict:c-here"]);
});

test("with no checkout, a reader keeps the rows its predicate names and those naming no place", () => {
  write([consult("n-x", STRANGER, STRANGER, { run: "wanted" }), consult("n-y", STRANGER, STRANGER, { run: "other" }), complexity]);
  assert.deepEqual(logEntriesIn({ root: null, repo: null }, (one) => one.run === "wanted").map(tag), ["n-x", "complexity"]);
});

test("the rows named by one id are read whole, from any repository, and nothing else is", () => {
  write([consult("k-here", PRIMARY, PRIMARY), consult("k-x", STRANGER, STRANGER), { kind: "started", id: "k-x", at: "2026-12-01T00:04:00.000Z", root: STRANGER }]);
  assert.deepEqual(logEntriesNamed("k-x").map((one) => one.kind), ["consult", "started"]);
  assert.deepEqual(logEntriesWhere((one) => one.kind === "consult" && one.root === STRANGER).map(tag), ["k-x"]);
});

test("a mixed log holds the same history for a checkout as a log of only that checkout and its locationless rows", () => {
  const relevant = [consult("r1", PRIMARY, PRIMARY), verdict("r1"), consult("r2", SIBLING, PRIMARY), complexity];
  write(relevant);
  const clean = logEntriesIn(here);
  write([relevant[0], ...unrelated(50), relevant[1], relevant[2], ...unrelated(50), relevant[3]]);
  assert.deepEqual(logEntriesIn(here), clean);
  assert.deepEqual(clean.map(tag), ["r1", "verdict:r1", "r2", "complexity"]);
});

test("the open verdict a flagless verdict lands on is the same read from the path as from the bytes, in a mixed log", () => {
  const rows = [consult("o1", PRIMARY, PRIMARY), verdict("o1"), ...unrelated(100), consult("o2", SIBLING, PRIMARY), ...unrelated(100)];
  write(rows);
  const bytes = readFileSync(logPath());
  const fromPath = unverdicted(logPath(), PRIMARY, { repo: PRIMARY, run: "run-a" });
  assert.deepEqual(fromPath, unverdicted(bytes, PRIMARY, { repo: PRIMARY, run: "run-a" }));
  assert.equal(fromPath?.id, "o2");
});

test("unrelated history changes nothing a command retains: the same relevant rows come back however many rows of another repository the log holds", () => {
  const relevant = [consult("p1", PRIMARY, PRIMARY), verdict("p1"), consult("p2", SIBLING, PRIMARY), complexity];
  write(relevant);
  const alone = logEntriesIn(here);
  write([relevant[0], ...unrelated(2_000), relevant[1], relevant[2], ...unrelated(2_000), relevant[3], ...unrelated(2_000)]);
  const among = logEntriesIn(here);
  assert.equal(among.length, alone.length);
  assert.deepEqual(among, alone);
});
