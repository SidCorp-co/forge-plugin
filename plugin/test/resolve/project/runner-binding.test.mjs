import assert from "node:assert/strict";
import test, { after } from "node:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { fakeTracker, ranAsync, tempRoom } from "../../fixtures.mjs";
import { OWN } from "../../fixtures/own-keys.mjs";
import { bindingsIn } from "../../../src/resolve/project/bound.mjs";

const FORGE = new URL("../../../bin/forge", import.meta.url).pathname;

const state = {
  answer: {
    forge_coolify: (args) => (args.action === "list"
      ? { integrations: [{ id: "aaaaaaaa-0000-4000-8000-000000000001", stages: ["preview"], targets: [] }] }
      : undefined),
  },
};

const tracker = await fakeTracker(state);
after(() => tracker.close());

const home = tracker.env.XDG_CONFIG_HOME;

const checkout = (name) => {
  const room = tempRoom(`runner-binding-${name}-`);
  spawnSync("git", ["init", "-q", room], { cwd: room, encoding: "utf8" });
  writeFileSync(join(room, ".forge.json"), JSON.stringify({ slug: OWN.slug }));
  return realpathSync(room);
};

const bindings = (dir, rows) => {
  mkdirSync(dir, { recursive: true });
  const tables = rows.map(([slug, path]) =>
    `[bindings.${slug}]\nrepo_path = ${JSON.stringify(path)}\nbranch = "main"\nproject_id = "p-${slug}"\n`);
  writeFileSync(join(dir, "config.toml"), `[core]\nurl = "http://x"\n\n${tables.join("\n")}`);
  return join(dir, "config.toml");
};

const ran = async (room, env = tracker.env) => {
  state.calls = [];
  const answer = await ranAsync(FORGE, ["coolify", "list"], env, room);
  return { ...answer, calls: state.calls ?? [] };
};

const records = () => (existsSync(join(home, "forge", "projects")) ? readdirSync(join(home, "forge", "projects")) : []);

test("a pane's home holding no record of its checkout reads the project off the runner's binding", async () => {
  const room = checkout("bound");
  bindings(join(home, "forge-runner"), [["elsewhere", "/nowhere/at/all"], [OWN.slug, room]]);
  const before = records();
  const run = await ran(room);
  assert.equal(run.status, 0, run.stderr);
  assert.ok(run.calls.some((one) => one.method === "GET" && one.path.endsWith("/integrations/coolify")),
    "the binding's slug became the project the read went to, over the route the home chose by default");
  assert.deepEqual(records(), before, "and the read wrote no project record into the home");
});

test("FORGE_RUNNER_CONFIG_DIR names where the runner's bindings live, as the runner reads it", async () => {
  const room = checkout("elsewhere-dir");
  const dir = tempRoom("runner-binding-dir-");
  bindings(dir, [[OWN.slug, room]]);
  const run = await ran(room, { ...tracker.env, FORGE_RUNNER_CONFIG_DIR: dir });
  assert.equal(run.status, 0, run.stderr);
});

test("a checkout no binding names is refused with the binding file that would carry its project", async () => {
  const room = checkout("unbound");
  const file = bindings(join(home, "forge-runner"), [[OWN.slug, "/nowhere/at/all"]]);
  const run = await ran(room);
  assert.notEqual(run.status, 0, run.stdout);
  assert.ok(run.stderr.includes(file), `the refusal names the runner's binding file:\n${run.stderr}`);
  assert.ok(run.stderr.includes(`repo_path = "${room}"`), `and the line that would bind this checkout:\n${run.stderr}`);
  assert.deepEqual(run.calls, [], "and nothing was sent");
});

test("the binding reader takes quoted slugs and literal paths, and stops a table at the next header", () => {
  const text = "[bindings.\"a.b\"]\nrepo_path = \"/x/\\\"q\"\n[other]\nrepo_path = \"/not/a/binding\"\n"
    + "[bindings.c]\nrepo_path = '/lit/path' # bound\n";
  assert.deepEqual(bindingsIn(text), [{ slug: "a.b", repoPath: "/x/\"q" }, { slug: "c", repoPath: "/lit/path" }]);
});
