import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createServer } from "node:http";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { projectRoom, ranAsync, tempRoom } from "../../../../fixtures.mjs";
import { DECLARED, DISABLED, NONE, NOT_SERVED, composeServices } from "../../../../../src/tools/services/coolify/compose/reading.mjs";
import { sameRepository } from "../../../../../src/tools/services/coolify/compose/checkout.mjs";

const FORGE = new URL("../../../../../bin/forge", import.meta.url).pathname;

const COMPOSE = [
  "# the stack",
  "services:",
  "  postgres:",
  "    image: postgres:16",
  "    healthcheck:",
  "      test: [\"CMD\", \"pg_isready\"]",
  "  frontend:",
  "    build: ./frontend",
  "    environment:",
  "      healthcheck: not-a-key-of-the-service",
  "  worker:",
  "    image: busybox",
  "    healthcheck:",
  "      disable: true",
  "volumes:",
  "  data:",
].join("\n");

const APP = {
  uuid: "a-compose", id: 7, name: "crm", environment_id: 10, status: "running:unknown",
  build_pack: "dockercompose", git_repository: "git@gitlab.com:owner/crm.git", git_branch: "main",
  base_directory: "/", docker_compose_location: "/docker-compose.yml",
};

const instance = { app: APP };
let server = null;
let home = null;

before(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url, "http://x").pathname.replace(/^\/api\/v1/u, "");
    const answers = {
      "/projects/p-in/environments": [{ id: 10, uuid: "e-10", name: "production" }],
      "/applications": [instance.app],
      "/applications/a-compose": instance.app,
    };
    response.writeHead(Object.hasOwn(answers, path) ? 200 : 404, { "Content-Type": "application/json" });
    response.end(JSON.stringify(answers[path] ?? { message: "not found" }));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  home = tempRoom("coolify-compose-home-");
  mkdirSync(join(home, "forge"));
  writeFileSync(join(home, "forge", "config.json"), JSON.stringify({
    coolifyRoute: "instance", coolify: { url: `http://127.0.0.1:${server.address().port}`, apiToken: "compose-sentinel-9f3" },
  }));
});

after(() => server?.close());

const git = (room, ...argv) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...argv], { cwd: room, encoding: "utf8" });

const room = (remote, committed) => {
  const at = projectRoom(tempRoom("coolify-compose-work-"), home, { coolifyPin: { project_uuid: ["p-in"] } });
  git(at, "checkout", "-q", "-b", "main");
  git(at, "remote", "add", "origin", remote);
  writeFileSync(join(at, "docker-compose.yml"), committed);
  git(at, "add", "docker-compose.yml");
  git(at, "commit", "-q", "-m", "compose");
  git(at, "update-ref", "refs/remotes/origin/main", "HEAD");
  writeFileSync(join(at, "docker-compose.yml"), "services:\n  edited:\n    image: x\n");
  return at;
};

const get = (at, ...shape) =>
  ranAsync(FORGE, ["coolify", "app", "get", "a-compose", ...shape], { ...process.env, XDG_CONFIG_HOME: home }, at);

const RELAY = "https://relay.example/api/git/gitlab.com/owner/crm.git";

test("a compose read names each service, its healthcheck as declared, and Coolify's per-service fields as not served", () => {
  assert.deepEqual(composeServices(COMPOSE), { services: [
    { name: "postgres", healthcheck: DECLARED },
    { name: "frontend", healthcheck: NONE },
    { name: "worker", healthcheck: DISABLED },
  ] });
  assert.match(composeServices("version: '3'\n").unread, /no top-level `services:`/u);
});

test("app get on a compose application answers per service from the compose the API served", async () => {
  instance.app = { ...APP, docker_compose_raw: COMPOSE };
  const run = await get(room("https://elsewhere.example/x.git", "services: {}\n"), "--json");
  assert.equal(run.status, 0, run.stderr);
  const { compose } = JSON.parse(run.stdout);
  assert.equal(compose.source, "docker_compose_raw, as the API served it");
  assert.deepEqual(compose.services.map((one) => [one.service, one.state, one.health]), [
    ["postgres", NOT_SERVED, NOT_SERVED],
    ["frontend", NOT_SERVED, "no healthcheck declared"],
    ["worker", NOT_SERVED, "no healthcheck declared"],
  ]);
  assert.match(compose.status_unknown_because, /^frontend, worker declare no healthcheck in the compose/u);
});

test("with the compose not served, the checkout's committed copy on the built branch answers, named as such", async () => {
  instance.app = APP;
  const run = await get(room(RELAY, COMPOSE), "--table");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /compose services {2}← docker-compose\.yml at refs\/remotes\/origin\/main [0-9a-f]{12} in /u);
  assert.match(run.stdout, /did not serve docker_compose_raw to this token/u);
  assert.match(run.stdout, /^frontend +not served +no healthcheck declared +none in the compose$/mu);
  assert.doesNotMatch(run.stdout, /edited/u, "the working tree's edit is not what the application builds");
  assert.match(run.stdout, /status unknown because: frontend, worker declare no healthcheck/u);
});

test("with neither the API nor this checkout holding the compose, the services are named not served and why", async () => {
  instance.app = APP;
  const run = await get(room("https://elsewhere.example/x.git", COMPOSE), "--json");
  assert.equal(run.status, 0, run.stderr);
  const { compose } = JSON.parse(run.stdout);
  assert.equal(compose.services, NOT_SERVED);
  assert.match(compose.why, /did not serve docker_compose_raw.*this checkout's origin is not git@gitlab\.com:owner\/crm\.git/u);
  assert.match(compose.status_unknown_because, /^not read/u);
});

test("a relay remote matches the repository Coolify names by its tail, and a different one does not", () => {
  assert.ok(sameRepository(RELAY, "git@gitlab.com:owner/crm.git"));
  assert.ok(sameRepository("git@gitlab.com:owner/crm.git", "https://gitlab.com/owner/crm"));
  assert.ok(!sameRepository("https://gitlab.com/owner/crm-two.git", "git@gitlab.com:owner/crm.git"));
});
