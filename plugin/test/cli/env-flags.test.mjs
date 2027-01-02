/* Values come from config files; the environment holds only what config cannot. An env read is one
   line that looks like every other line, and it gives a decision a second source. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import assert from "node:assert/strict";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/* Decided, not derived: where config lives, what the platform passes in, a kill switch for when
   config broke, a run's identity, the declared run it acts for (ISS-70) the job pane it runs in (forge ISS-1410) and the pane seat its gate exports (forge ISS-2435), and which record a process this CLI spawned of itself is settling
   — no file names a run, its kind or its pid (ISS-4, ISS-22) — and the one credential a CI run holds
   where no configuration file exists, the route `forge google` names for it (ISS-2460). A run home's
   borrow names the file its credentials are read from and never a value (ISS-2612). Which copy a
   typed command reaches is the session's own root, the file its start tells it in, and PATH (FB-430). The tmux pane a lease
   names its session by (ISS-81). Where forge-runner keeps the binding that names a pane's project
   is where config lives, the runner's own (ISS-176). */
const ALLOWED = new Set([
  "AI_AGENT",
  "CLAUDE_PID",
  "CLAUDE_ENV_FILE",
  "FORGE_PLUGIN_ROOT",
  "PATH",
  "TMUX",
  "TMUX_PANE",
  "XDG_CONFIG_HOME",
  "CLAUDE_PROXY_ENV",
  "CLAUDE_PLUGIN_ROOT",
  "CLAUDE_PROJECT_DIR",
  "CLAUDE_CODE_DISABLE_ADVISOR_TOOL",
  "CLAUDE_CODE_SESSION_ID",
  "FORGE_BORROW_FROM",
  "FORGE_CHATGPT_TURN",
  "FORGE_CODEX_DISABLE",
  "FORGE_GOOGLE_ACCESS_TOKEN",
  "FORGE_JOB",
  "FORGE_RUN",
  "FORGE_RUNNER_CONFIG_DIR",
  "FORGE_SEAT",
  "FORGE_SESSION_ID",
  "FORGE_STOP_DISABLE",
]);

const SKIP = new Set(["vendor", "node_modules", "test"]);

const sources = (dir) => {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SKIP.has(name)) continue;
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (name.endsWith(".mjs") || name.endsWith(".js")) out.push(path);
  }
  return out;
};

/* Every read: destructuring and `process["env"]` reach the same place and match no name at all. */
const READ = /process\s*(?:\.\s*env|\[\s*["']env["']\s*\])/gu;

export const offences = (rel, text) => {
  const found = [];
  for (const one of text.matchAll(READ)) {
    const after = text.slice(one.index + one[0].length);
    const named = /^\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)/u.exec(after);
    if (named && ALLOWED.has(named[1])) continue;
    /* doctor asks by computed name on purpose: it reports which kill switch holds a gate down. */
    if (rel === "src/tools/doctor.mjs" && /^\[/u.test(after)) continue;
    /* `{ ...process.env }` forwards the whole environment to a child and names no value. Spread into
       anything else, or of a property, is a read; a copy kept and read later is one this cannot see. */
    if (/\{\s*\.\.\.\s*$/u.test(text.slice(0, one.index)) && !/^\s*[.[]/u.test(after)) continue;
    found.push(`${rel}: ${named ? named[1] : one[0].trim()}`);
  }
  return found;
};

test("no value is read from the environment", () => {
  const found = sources(ROOT).flatMap((path) =>
    offences(relative(ROOT, path), readFileSync(path, "utf8")));
  assert.deepEqual(
    found,
    [],
    "a credential, a url, a model id or a threshold belongs in a config file, where one source "
      + `answers for it: ${[...ALLOWED].join(", ")} are the only names read here, by name`,
  );
});

test("forwarding the whole environment is allowed, and every near miss to it is not", () => {
  const said = (text) => offences("src/x.mjs", text);
  assert.deepEqual(said("spawn(cmd, { env: { ...process.env, CLAUDE_PID: one } });"), []);
  assert.deepEqual(said("const held = [...process.env.SECRET];"), ["src/x.mjs: SECRET"]);
  assert.deepEqual(said("const held = { ...process.env.SECRET };"), ["src/x.mjs: SECRET"]);
  assert.deepEqual(said("const held = process.env.SECRET;"), ["src/x.mjs: SECRET"]);
  assert.deepEqual(said("const { SECRET } = process.env;"), ["src/x.mjs: process.env"]);
});
