/* The route this verb takes by default, against a tracker this suite runs. Spawned, because what is
   judged is what a developer reads and which requests left at all: the whole point of the default is
   that a checkout holding no Coolify credential and no pin file still answers, and the whole point of
   a refusal here is that nothing was sent to the other route on the way to it. */
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { fakeTracker, projectRoom, ranAsync, tempRoom } from "../../../fixtures.mjs";
import { OWN } from "../../../fixtures/own-keys.mjs";
import { ROUTES } from "../../../../src/tracker/routes.mjs";
import { ROUTELESS, TRACKER_SERVED } from "../../../../src/tools/services/coolify/chosen-route.mjs";
import { NO_ROUTE_KEYS, noRouteRefusal } from "../../../../src/tracker/declared/no-route.mjs";

const FORGE = new URL("../../../../bin/forge", import.meta.url).pathname;

const BINDING = {
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  stages: ["preview"],
  targets: [{ id: "bbbbbbbb-0000-4000-8000-000000000002", label: "Staging", resourceUuid: "x0kgks0kgc4" }],
  lastHealthStatus: "ok",
  breakerOpen: false,
};

/* One handler for every action, so a case reads back which one a subcommand asked for and with what. */
const state = {
  answer: {
    forge_coolify: (args) => {
      if (args.action === "list") return { integrations: [BINDING] };
      if (args.action === "targets") return { integrationId: args.integrationId, targets: [{ ...BINDING.targets[0], found: true }] };
      if (args.action === "status") return { deliveries: state.deliveries ?? [{ integrationId: BINDING.id, status: "ok" }] };
      if (args.action === "cancel") return { cancelled: true };
      return state.deploy ?? { dispatched: true, pendingHumanConfirm: false, integrationIds: [BINDING.id] };
    },
    forge_release_batch: (args) => (args.action === "active" ? state.active ?? null : null),
  },
};

const tracker = await fakeTracker(state);
after(() => tracker.close());

const home = tracker.env.XDG_CONFIG_HOME;

/* A checkout of its own holding this machine's record of its project, and neither a `coolify` key
   nor a `.coolify.json` anywhere above it: the state a checkout that never ran `coolify login` is
   in, and the state the default has to answer from. */
const bare = projectRoom(tempRoom("coolify-tracker-cwd-"), home, { slug: OWN.slug });

const saved = () => JSON.parse(readFileSync(join(home, "forge", "config.json"), "utf8"));

const chose = (mode) => {
  const path = join(home, "forge", "config.json");
  const held = saved();
  if (mode === null) delete held.coolifyRoute;
  else held.coolifyRoute = mode;
  writeFileSync(path, JSON.stringify(held));
};

const ran = async (...argv) => {
  state.calls = [];
  const answer = await ranAsync(FORGE, ["coolify", ...argv], tracker.env, bare);
  return { ...answer, calls: state.calls ?? [] };
};

test("with nothing saved and nothing pinned the verb answers over the tracker", async () => {
  chose(null);
  assert.equal(saved().coolify, undefined, "no instance is saved, so only the tracker route can answer");
  const run = await ran("list");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Staging/u);
  assert.deepEqual(run.calls.map((one) => `${one.method} ${one.path.replace(/\/projects\/[^/]+\//u, "/projects/:id/")}`),
    ["GET /api/projects", "GET /api/projects/:id/integrations/coolify"],
    "the slug this CLI already holds turned into the identifier the path takes, then the binding route");
  assert.doesNotMatch(`${run.stdout}${run.stderr}`, /\.coolify\.json|no project is pinned/u,
    "and nothing about a pin, which this route neither reads nor needs");
});

test("the verb is offered in the usage list with no instance saved", async () => {
  chose(null);
  const run = await ranAsync(FORGE, ["-h"], tracker.env, bare);
  assert.match(run.stdout, /^ {2}coolify\s+<login\|accounts\|list\|/mu,
    "and the row names the commands the route that answers takes, not the other route's");
});

test("the switch sends the verb to the instance and back, and a third value is refused", async () => {
  chose("instance");
  const away = await ran("list");
  assert.equal(away.status, 1);
  assert.match(away.stderr, /No Coolify instance is configured|No group named list/u);
  assert.deepEqual(away.calls, [], "nothing reached the tracker once the instance was chosen");
  chose("tracker");
  const back = await ran("list");
  assert.equal(back.status, 0, back.stderr);
  const bad = await ranAsync(FORGE, ["doctor", "--coolify-route", "sideways"], tracker.env, bare);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /No --coolify-route mode named sideways\. The set is tracker, instance\./u);
  assert.equal(saved().coolifyRoute, "tracker", "and the refused value did not replace the one held");
});

test("a name the tracker route does not serve is refused by name and reaches no instance", async () => {
  chose(null);
  for (const [name, said] of [
    ["applications", /has no route on this tracker's REST API/u],
    ["logs", /has no route on this tracker's REST API/u],
    ["runtime-logs", /has no route on this tracker's REST API/u],
    ["rollback", /core keeps no `rollback`: every rollback path is deleted, and a broken deploy is fixed forward\.\n  land the fix, then deploy it: forge coolify deploy$/mu],
    ["rollback-images", /coolify: No command named rollback-images\./u],
    ["whoami", /`whoami` is a command of the saved instance/u],
    ["app", /`app` is a command of the saved instance/u],
    ["deployment", /`deployment` is a command of the saved instance/u],
    ["project", /`project` is a command of the saved instance/u],
    ["resource", /`resource` is a command of the saved instance/u],
    ["ps", /`ps` is a command of the saved instance/u],
  ]) {
    const run = await ran(name);
    assert.equal(run.status, 1, `${name}: ${run.stdout}`);
    assert.match(run.stderr, said);
    assert.match(run.stderr, /forge doctor --coolify-route/u, `${name} does not say how to change the route`);
    assert.deepEqual(run.calls, [], `${name} sent a request before refusing`);
  }
});

/* The word is the whole of what a caller mistyped, and a refusal that hands it to the other route
   spends a command on a switch that answers nothing: the other route does not have it either. */
test("a name neither route has is refused as unknown rather than as the other route's", async () => {
  chose(null);
  for (const name of ["nonsense", "lst", "deployx"]) {
    const run = await ran(name);
    assert.equal(run.status, 1, `${name}: ${run.stdout}`);
    assert.doesNotMatch(run.stderr, /command of the saved instance/u,
      `${name} is in no route of either way and was called the saved instance's: ${run.stderr}`);
    assert.match(run.stderr, /coolify: No command named/u, run.stderr);
    assert.deepEqual(run.calls, [], `${name} sent a request before refusing`);
  }
  assert.match((await ran("lst")).stderr, /Did you mean: list\?/u,
    "and a near miss on a name this route takes is offered it");
});

test("the two commands about the saved credential answer on the tracker route too", async () => {
  chose(null);
  const run = await ran("accounts");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /No Coolify instance is configured|instance {2}/u);
  assert.deepEqual(run.calls, [], "and it reads files rather than asking the tracker");
});

test("a deploy the tracker held back is reported as a refusal, not as a deploy", async () => {
  chose(null);
  state.deploy = { dispatched: false, pendingHumanConfirm: true, integrationIds: [], reason: "prod-confirm" };
  const run = await ran("deploy", "--yes");
  state.deploy = null;
  assert.equal(run.status, 1, run.stdout);
  assert.match(run.stderr, /nothing was dispatched/u);
  assert.match(run.stderr, /a production binding holds it until somebody confirms/u);
  assert.match(run.stderr, /confirm-prod-deploy/u, "and it names what would release it");
  assert.doesNotMatch(run.stdout, /dispatched/u, "nothing printed reads as a deploy that went");
});

/* Agenfold's ISS-28, landed by hand: `deploy --issue` answered `no-run` — the issue has no pipeline run
   of its own — and said nothing of the release batch that was open for exactly this. */
test("a no-run deploy names the open release batch's run to deploy under, and the method it owes first", async () => {
  chose(null);
  const run = "99999999-0000-4000-8000-000000000009";
  state.deploy = { dispatched: false, pendingHumanConfirm: false, integrationIds: [], reason: "no-run" };
  state.active = { runId: run, issueIds: [], startedAt: "2026-10-31T00:00:00.000Z" };
  const open = await ran("deploy", "--yes");
  state.active = null;
  const none = await ran("deploy", "--yes");
  state.deploy = null;
  assert.equal(open.status, 1, open.stdout);
  assert.match(open.stderr, /nothing was dispatched, and the tracker gave the reason `no-run`/u);
  assert.match(open.stderr, new RegExp(`A release batch is open for this project, run ${run}: use --run ${run}`, "u"), open.stderr);
  assert.match(open.stderr, new RegExp(`forge release-batch method ${run} --skill <name>`, "u"));
  assert.match(open.stderr, new RegExp(`this deploy again with --run ${run} in place of --issue`, "u"));
  assert.equal(none.status, 1, none.stdout);
  assert.match(none.stderr, /No release batch is open for this project[\s\S]*forge release-batch start/u, none.stderr);
});

test("a write is refused without --yes, and --dry-run prints the request without sending one", async () => {
  chose(null);
  const held = await ran("deploy");
  assert.equal(held.status, 1);
  assert.match(held.stderr, /a write is refused without --yes/u);
  assert.deepEqual(held.calls, []);
  /* Which of the two scopes the write would have reached, in the refusal itself: the same sentence
     under both settings tells a caller a write was held and not what `--yes` would have deployed. */
  assert.match(held.stderr, /it would go to this project's own binding on the tracker/u);
  const shown = await ran("cancel", "--deployment", "d-1", "--dry-run");
  assert.equal(shown.status, 0, shown.stderr);
  assert.match(shown.stdout, /POST \/api\/projects\/<projectId>\/integrations\/coolify\/cancel/u);
  assert.match(shown.stdout, /"deploymentUuid": "d-1"/u);
  assert.deepEqual(shown.calls, [], "a preview sends nothing");
});

/* ISS-2427 c7: one target of a binding goes out alone, staging while production is held. */
test("deploy --target names the one target it sends, and without it the body names none", async () => {
  chose(null);
  const one = await ran("deploy", "--integration", BINDING.id, "--target", "staging", "--dry-run");
  assert.equal(one.status, 0, one.stderr);
  assert.match(one.stdout, /POST \/api\/projects\/<projectId>\/integrations\/coolify\/deploy/u);
  assert.match(one.stdout, /"target": "staging"/u);
  assert.deepEqual(one.calls, [], "a preview sends nothing");
  const every = await ran("deploy", "--integration", BINDING.id, "--dry-run");
  assert.doesNotMatch(every.stdout, /"target"/u, "no target deploys every one, as before");
  const help = await ran("deploy", "-h");
  assert.match(help.stdout, /--target T {7}that target of the binding alone/u);
});

/* Consent is the route table's `writes`, read per subcommand, so this follows the row rather than a
   list of names: a row that starts to act is refused here without a second edit anywhere. */
test("each subcommand is refused without --yes exactly where its route row declares a write", async () => {
  chose(null);
  for (const [name, key] of Object.entries(TRACKER_SERVED)) {
    const run = await ran(name);
    if (ROUTES[key].writes) {
      assert.equal(run.status, 1, `${name} writes and went out without --yes`);
      assert.match(run.stderr, new RegExp(`coolify ${name}: a write is refused without --yes`, "u"));
      assert.deepEqual(run.calls, [], `${name} sent a request on its way to the refusal`);
    } else {
      assert.equal(run.status, 0, `${name} reads and was refused: ${run.stderr}`);
    }
  }
});

/* The tracker's rows carry none of the instance's preferred field names, so the columns are the ones
   its rows carry, in its order, under the one cap both routes' renderer holds. */
test("a tracker-route table shows the first eight fields in the tracker's order, over a count", async () => {
  chose(null);
  const wide = Object.fromEntries(Array.from({ length: 10 }, (_, at) => [`field_${at}`, `v${at}`]));
  state.deliveries = [wide, wide];
  const run = await ran("status", "--table");
  state.deliveries = undefined;
  assert.equal(run.status, 0, run.stderr);
  const [header] = run.stdout.split("\n");
  assert.deepEqual(header.split(/\s{2,}/u), Array.from({ length: 8 }, (_, at) => `field ${at}`));
  assert.match(run.stdout, /\n2 item\(s\)$/mu);
});

/* The project id is resolved once per report: every read the report starts shares one listing,
   and the cache is dropped before any of them rather than between two of them. */
test("forge doctor lists the tracker's projects once while its reads run together", async () => {
  chose(null);
  state.calls = [];
  const run = await ranAsync(FORGE, ["doctor"], tracker.env, bare);
  const listed = (state.calls ?? []).filter((one) => one.method === "GET" && one.path === "/api/projects");
  assert.ok((state.calls ?? []).some((one) => one.path.endsWith("/integrations/coolify")),
    `the bindings were read: ${run.stderr}`);
  assert.equal(listed.length, 1, `the project listing went out ${listed.length} times`);
});

/* The row reaches the tracker, and `forge doctor` is the one command whose whole point is every
   finding at once: a report that stops on its second row because a key another row of it is already
   about is missing has taken the diagnostic down with the fault it was meant to name. */
test("the report reaches its last row on a machine holding no tracker credential", async () => {
  const blank = tempRoom("coolify-no-credential-");
  mkdirSync(join(blank, "forge"));
  writeFileSync(join(blank, "forge", "config.json"), JSON.stringify({}));
  const room = projectRoom(tempRoom("coolify-no-credential-cwd-"), blank, { slug: OWN.slug });
  const run = await ranAsync(FORGE, ["doctor", "services"],
    { ...process.env, HOME: blank, XDG_CONFIG_HOME: blank }, room);
  assert.match(run.stdout, /coolify\s+the tracker's own bindings/u);
  assert.match(run.stdout, /their listing was not asked for/u,
    "the row says it did not ask rather than reading as a project bound to nothing");
  assert.match(run.stdout, /chatgpt framing|The rest of the reading/u,
    "and the rows after it printed, so nothing exited through the credential reader");
});

test("a subject that prints none of these rows makes no request for them", async () => {
  state.calls = [];
  const run = await ranAsync(FORGE, ["doctor", "machine"], tracker.env, bare);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual((state.calls ?? []).filter((one) => one.path.includes("/integrations/coolify")), [],
    "the binding listing was fetched for a subject that would not have shown it");
});

/* The contract, read off the declared rows alone. A fake accepting a request says nothing about
   whether the request was the one the tracker's own route takes, so the method, the suffix, where a
   selector rides and whether the row acts are asserted here rather than through a server. */
test("every served name has a row, and each row names its own method, suffix and selector", () => {
  const asked = { integrationId: "i-1", resourceUuid: "r-1", deploymentUuid: "d-1",
    issueId: "u-1", pipelineRunId: "p-1", target: "staging" };
  const made = (key) => ROUTES[key].requests(asked, "P").page;
  assert.deepEqual(Object.values(TRACKER_SERVED).filter((key) => !ROUTES[key]), [],
    "a name the verb serves with no row would refuse at the transport instead of answering");
  assert.deepEqual(made(TRACKER_SERVED.list), { method: "GET", path: "/projects/P/integrations/coolify" });
  assert.deepEqual(made(TRACKER_SERVED.targets),
    { method: "GET", path: "/projects/P/integrations/coolify/targets?integrationId=i-1" });
  assert.deepEqual(made(TRACKER_SERVED.status),
    { method: "GET", path: "/projects/P/integrations/coolify/status?integrationId=i-1" });
  assert.deepEqual(made(TRACKER_SERVED.deploy), { path: "/projects/P/integrations/coolify/deploy",
    method: "POST", body: { issueId: "u-1", pipelineRunId: "p-1", integrationId: "i-1", target: "staging" } });
  assert.deepEqual(made(TRACKER_SERVED.cancel), { path: "/projects/P/integrations/coolify/cancel",
    method: "POST", body: { integrationId: "i-1", deploymentUuid: "d-1" } });
});

test("the two rows that act are declared writes, and the three that read are not", () => {
  assert.deepEqual(Object.entries(TRACKER_SERVED).filter(([, key]) => ROUTES[key].writes).map(([name]) => name),
    ["deploy", "cancel"],
    "a row that acts and does not say so is sent again by the retry ladder on a transient answer");
});

test("each name with no route is one the transport's own no-route table answers for", () => {
  assert.deepEqual(Object.values(ROUTELESS), NO_ROUTE_KEYS.filter((key) => key.startsWith("forge_coolify.")),
    "every coolify capability the transport refuses is a name this route refuses, and no other");
  for (const [name, key] of Object.entries(ROUTELESS)) {
    assert.equal(ROUTES[key], undefined, `${name} has a row, so it would be served rather than refused`);
  }
});

test("a name with no route is refused in the no-route table's own words", async () => {
  chose(null);
  for (const [name, key] of Object.entries(ROUTELESS)) {
    const run = await ran(name);
    assert.equal(run.status, 1);
    assert.ok(run.stderr.includes(noRouteRefusal(key)), `${name} was not refused with ${key}'s sentence`);
    assert.deepEqual(run.calls, []);
  }
});
