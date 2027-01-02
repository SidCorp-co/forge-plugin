/* The four groups over core's ISS-2427 doors (template, settings, backup, restore): each action sends
   the body core's strict route takes, a write is refused without --yes before anything is sent, a
   flag an action cannot go without is refused by name, and --dry-run prints the request and sends
   nothing. Spawned, because what is judged is what left on the wire. */
import assert from "node:assert/strict";
import test, { after } from "node:test";

import { fakeTracker, projectRoom, ranAsync, tempRoom } from "../../../../fixtures.mjs";
import { OWN } from "../../../../fixtures/own-keys.mjs";

const FORGE = new URL("../../../../../bin/forge", import.meta.url).pathname;

const state = { answer: { forge_coolify: (args) => (args.action === "backups" ? { backups: [] } : { ok: true }) } };
const tracker = await fakeTracker(state);
after(() => tracker.close());
const cwd = projectRoom(tempRoom("coolify-resources-cwd-"), tracker.env.XDG_CONFIG_HOME, { slug: OWN.slug });

const ran = async (argv) => {
  state.calls = [];
  const answer = await ranAsync(FORGE, ["coolify", ...argv], tracker.env, cwd);
  return { ...answer, calls: (state.calls ?? []).filter((one) => one.name === "forge_coolify") };
};

const sent = (run) => {
  const [one] = run.calls;
  assert.ok(one, `nothing was sent: ${run.stderr}`);
  return one.args;
};

test("template create sends the name, its own domains, the health check and rolling replace", async () => {
  const run = await ran(["template", "create", "--from", "crm-uuid", "--name", "crm-blue",
    "--domains", "https://blue.example.com, https://b.example.com", "--health-path", "/health",
    "--health-port", "3000", "--drain", "10", "--yes"]);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(sent(run), {
    action: "applications/templated", from: "crm-uuid", name: "crm-blue",
    domains: ["https://blue.example.com", "https://b.example.com"],
    healthCheck: { enabled: true, path: "/health", port: 3000 }, rolling: { drainSeconds: 10 },
  });
});

test("settings get reads and settings set sends only the fields given", async () => {
  const read = await ran(["settings", "get", "--resource", "r1"]);
  assert.equal(read.status, 0, read.stderr);
  assert.deepEqual(sent(read), { action: "settings", resourceUuid: "r1" });
  const set = await ran(["settings", "set", "--health", "off", "--stop-grace", "30", "--yes"]);
  assert.equal(set.status, 0, set.stderr);
  assert.deepEqual(sent(set), { action: "settings", healthCheck: { enabled: false }, rolling: { stopGraceSeconds: 30 } });
});

test("backup create, run and runs reach the database's schedule", async () => {
  const create = await ran(["backup", "create", "--database", "main", "--frequency", "daily", "--keep", "7", "--now", "--yes"]);
  assert.equal(create.status, 0, create.stderr);
  assert.deepEqual(sent(create), { action: "backups", database: "main", frequency: "daily", runNow: true, keepLocally: { amount: 7 } });
  const run = await ran(["backup", "run", "--database", "main", "--backup", "bk-1", "--yes"]);
  assert.deepEqual(sent(run), { action: "backups/bk-1/run", database: "main" });
  const runs = await ran(["backup", "runs", "--database", "main", "--backup", "bk-1", "--json"]);
  assert.deepEqual(sent(runs), { action: "backups/bk-1/runs", database: "main" });
});

test("restore start names the scratch database and restore status reads the activity", async () => {
  const start = await ran(["restore", "start", "--database", "main", "--backup", "bk-1", "--run", "ex-1",
    "--scratch", "scratch", "--pg-database", "restore_check", "--create-database", "--yes"]);
  assert.equal(start.status, 0, start.stderr);
  assert.deepEqual(sent(start), { action: "restores", database: "main", backup: "bk-1", run: "ex-1",
    into: "scratch", postgresDatabase: "restore_check", createDatabase: true });
  const status = await ran(["restore", "status", "--scratch", "scratch", "--activity", "7"]);
  assert.deepEqual(sent(status), { action: "restores/7", into: "scratch" });
});

test("every write is refused without --yes and a missing flag by name, with nothing sent", async () => {
  for (const argv of [["template", "create", "--name", "n", "--domains", "https://n.example.com"],
    ["settings", "set", "--health", "on"], ["backup", "create", "--database", "main", "--frequency", "daily"],
    ["backup", "run", "--database", "main", "--backup", "b"],
    ["restore", "start", "--database", "main", "--backup", "b", "--run", "r", "--scratch", "scratch"]]) {
    const run = await ran(argv);
    assert.equal(run.status, 1, `${argv.join(" ")}: ${run.stdout}`);
    assert.match(run.stderr, new RegExp(`^coolify ${argv[0]} ${argv[1]}: `, "mu"), "the consent refusal names the action");
    assert.deepEqual(run.calls, [], `${argv.join(" ")} sent a request on its way to the refusal`);
  }
  const missing = await ran(["restore", "start", "--database", "main", "--yes"]);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /it needs --backup and --run and --scratch\. Nothing was sent\./u);
  assert.deepEqual(missing.calls, []);
  const stray = await ran(["settings", "get", "--health", "on"]);
  assert.equal(stray.status, 1);
  assert.match(stray.stderr, /settings get: it does not take --health, which another action does; it takes --integration, --resource\. Nothing was sent\./u);
  assert.deepEqual(stray.calls, []);
});

test("a value the flag's type cannot take is refused by flag, value and type, with nothing sent", async () => {
  for (const [argv, flag, word, takes] of [
    [["settings", "set", "--health", "yes"], "--health", "yes", "on or off"],
    [["settings", "set", "--health", "true"], "--health", "true", "on or off"],
    [["settings", "set", "--drain", "abc"], "--drain", "abc", "a whole number"],
    [["settings", "set", "--health-port", "x"], "--health-port", "x", "a whole number"],
    [["settings", "set", "--stop-grace", "1.5"], "--stop-grace", "1.5", "a whole number"],
    [["backup", "create", "--database", "main", "--frequency", "daily", "--keep", "many"], "--keep", "many", "a whole number"],
    [["template", "create", "--name", "n", "--domains", " , "], "--domains", " , ", "comma-separated values"],
  ]) {
    const run = await ran([...argv, "--yes"]);
    assert.equal(run.status, 1, `${argv.join(" ")}: ${run.stdout}`);
    assert.ok(run.stderr.includes(`coolify ${argv[0]} ${argv[1]} ${flag}: it takes ${takes}, not \`${word}\`. Nothing was sent.`),
      run.stderr);
    assert.deepEqual(run.calls, [], `${argv.join(" ")} sent a request on its way to the refusal`);
  }
  const on = await ran(["settings", "set", "--health", "on", "--health-interval", "5", "--yes"]);
  assert.equal(on.status, 0, on.stderr);
  assert.deepEqual(sent(on), { action: "settings", healthCheck: { enabled: true, intervalSeconds: 5 } });
});

test("--dry-run prints the request a restore would send and sends nothing", async () => {
  const run = await ran(["restore", "start", "--database", "main", "--backup", "bk-1", "--run", "ex-1",
    "--scratch", "scratch", "--dry-run"]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /POST \/api\/projects\/<projectId>\/integrations\/coolify\/restores/u);
  assert.match(run.stdout, /"into": "scratch"/u);
  assert.deepEqual(run.calls, []);
});
