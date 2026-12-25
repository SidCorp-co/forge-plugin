// cm:why REQ-1's example table, one case a row, plus BC-1 and BC-5: the receiver here is a server this file runs, so every request the forge sink sends is read back by path, method and body
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";

import { projectEntry, projectRoom, ranAsync, tempHome, tempRoom } from "../fixtures.mjs";
import { VENDORED_TREE, pinOf } from "../../src/tree/pin.mjs";

const FORGE = new URL("../../bin/forge", import.meta.url).pathname;
const SRC = new URL("../../src", import.meta.url).pathname;

const id = (prefix, n) => `${prefix.toString(16).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ROOM = id(2, 1);
const PROJECT = id(3, 1);
const ANN = id(4, 1);
const m = (n) => id(1, n);

const calls = [];
const receiver = new Map();
const server = createServer((request, response) => {
  let text = "";
  request.on("data", (chunk) => {
    text += chunk;
  });
  request.on("end", () => {
    const url = new URL(request.url, "http://x");
    calls.push({ method: request.method, path: url.pathname, query: [...url.searchParams], body: text ? JSON.parse(text) : null });
    const held = receiver.get(`${request.method} ${url.pathname}`) ?? { status: 404, body: { code: "NOT_FOUND", message: "no such route" } };
    response.writeHead(held.status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(held.body));
  });
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
after(() => server.close());

const home = tempHome("tree").path;
mkdirSync(join(home, "forge"), { recursive: true });
writeFileSync(join(home, "forge", "config.json"),
  JSON.stringify({ url: `http://127.0.0.1:${server.address().port}/mcp`, token: "t", retrySeconds: 0 }));
const env = { ...process.env, XDG_CONFIG_HOME: home };

const roomWith = (name, keys) => projectRoom(tempRoom(`tree-${name}-`), home, { slug: "tree-fixture", ...keys });
const storeOf = (room) => join(dirname(projectEntry(room, home)), "tree.sqlite");

const forge = async (room, argv, stdin = null) => {
  calls.length = 0;
  const ran = await ranAsync(FORGE, ["tree", ...argv], env, room, stdin);
  return { ...ran, calls: [...calls] };
};
const json = (ran) => {
  assert.equal(ran.status, 0, ran.stderr);
  return JSON.parse(ran.stdout);
};

test("no sink configured: a door is refused by name, and nothing is written to either sink", async () => {
  const room = roomWith("none", {});
  const ran = await forge(room, ["place", "--room", ROOM, "-"], JSON.stringify({ message: m(1), acts: [] }));
  assert.equal(ran.status, 1);
  assert.match(ran.stderr, /sets no treeSink in .*config\.json/u);
  assert.match(ran.stderr, /`forge doctor --set treeSink=forge` or `forge doctor --set treeSink=local`/u);
  assert.deepEqual(ran.calls, [], "a run with no sink sent something to Forge");
  assert.equal(existsSync(storeOf(room)), false, "a run with no sink wrote a local store");
});

test("local sink: places, reads a branch, records a decision and an ask, with no Forge call", async () => {
  const room = roomWith("local", { treeSink: "local" });
  const admit = async (argv, stdin) => json(await forge(room, argv, stdin));
  await admit(["room", "--id", ROOM, "--shape", "group", "--adapter", "rocketchat", "--scope", PROJECT]);
  await admit(["person", "--room", ROOM, "--participant", "ann", "--user", ANN, "--label", "Ann"]);
  await admit(["message", "-", "--room", ROOM, "--seq", "1", "--role", "user", "--id", m(1)], "Can we ship the refund fix today?\n");
  await admit(["message", "-", "--room", ROOM, "--seq", "2", "--role", "user", "--id", m(2), "--author-user", ANN],
    "Yes, but only after the invoice export is checked");
  const door = async (name, payload, extra = []) =>
    forge(room, [name, "--room", ROOM, ...extra, ...(payload ? ["-"] : [])], payload ? JSON.stringify(payload) : null);
  const placed = json(await door("place", { message: m(1), acts: [{ act: "open", kind: "question", statement: "Whether the refund fix ships today" }] }));
  const root = placed.placed[0].node.id;
  json(await door("place", { message: m(2), acts: [{ act: "attach", node: root, kind: "proposal", statement: "Ship once the export is checked" }] }));
  const asked = json(await door("ask", { person: ANN, subject: "export checker", statement: "Who runs the export check?", node: root }));
  assert.equal(asked.state, "reserved");
  json(await door("decision", { decidedBy: ANN, subject: "ship gate", statement: "Nothing ships before the export check", evidence: [m(2)], node: root }));
  const branch = json(await door("branch", { message: m(2) }));
  assert.deepEqual([branch.path.length, branch.openAsks.length, branch.decisions.length, branch.message.placed], [2, 1, 1, true]);
  const copied = await door("place", { message: m(1), acts: [{ act: "open", kind: "fact", statement: "Can we ship the refund fix today?" }] });
  assert.equal(copied.status, 1);
  assert.match(copied.stderr, /the local sink refused it[\s\S]*TREE_PLACEMENT_REVISION_TAKEN at \/revision/u);
  const message = json(await forge(room, ["message", "-", "--room", ROOM, "--seq", "3", "--role", "user"], "a third\n"));
  assert.equal(message.content, "a third", "a body's closing newline is the file's, and not the message's");
  assert.ok(existsSync(storeOf(room)));
  assert.deepEqual(calls, [], "the local sink reached Forge");
});

test("forge sink: each door goes to the room's tree route and answers as the receiver answered", async () => {
  const room = roomWith("forge", { treeSink: "forge" });
  const payload = { message: m(1), acts: [{ act: "open", kind: "question", statement: "Whether the refund fix ships today" }] };
  const view = { already: false, placed: [{ act: "open", node: { id: id(9, 1), statement: "Whether the refund fix ships today" } }] };
  receiver.set(`POST /api/conversations/${ROOM}/tree/place`, { status: 201, body: view });
  const placed = await forge(room, ["place", "--room", ROOM, "-"], JSON.stringify(payload));
  assert.deepEqual(json(placed), view);
  assert.deepEqual(placed.calls.map(({ method, path, body }) => ({ method, path, body })),
    [{ method: "POST", path: `/api/conversations/${ROOM}/tree/place`, body: { ...payload, revision: 1 } }],
    "the acts went as the caller wrote them, core's default revision beside them");
  receiver.set(`GET /api/conversations/${ROOM}/tree/nodes`, { status: 200, body: { nodes: [{ id: id(9, 1) }] } });
  const nodes = await forge(room, ["nodes", "--room", ROOM, "-"], JSON.stringify({ state: ["open", "waiting"] }));
  assert.deepEqual(json(nodes), [{ id: id(9, 1) }]);
  assert.deepEqual(nodes.calls[0].query, [["state", "open"], ["state", "waiting"]]);
  const refusals = [{ code: "TREE_DECISION_HOLDS", path: "/acts/0/node", detail: "a decision holds this point" }];
  receiver.set(`POST /api/conversations/${ROOM}/tree/place`, { status: 409,
    body: { code: "TREE_DECISION_HOLDS", message: "refused, nothing written", error: { code: "TREE_DECISION_HOLDS", refusals } } });
  const refused = await forge(room, ["place", "--room", ROOM, "-"], JSON.stringify(payload));
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /the forge sink refused it[\s\S]*TREE_DECISION_HOLDS at \/acts\/0\/node: a decision holds this point/u);
  const admitted = await forge(room, ["room", "--shape", "group", "--adapter", "rocketchat", "--scope", PROJECT]);
  assert.equal(admitted.status, 1);
  assert.match(admitted.stderr, /Forge's own conversation tables/u);
  assert.deepEqual(admitted.calls, []);
});

test("the doors are core's, loaded from its vendored build, and no source here restates a tree rule", async () => {
  const pin = pinOf(readFileSync(VENDORED_TREE, "utf8"));
  assert.ok(pin && !pin.edited, "the vendored core was edited after its build");
  const { TREE_TOOL_DOORS } = await import(VENDORED_TREE);
  const help = await ranAsync(FORGE, ["tree", "-h"], env, roomWith("help", {}));
  assert.ok(help.stdout.includes(`loaded from it: ${TREE_TOOL_DOORS.join(", ")}.`), help.stdout);
  const restated = [];
  const walk = (dir) => {
    for (const one of readdirSync(dir, { withFileTypes: true })) {
      if (one.isDirectory() && one.name !== "vendor") walk(join(dir, one.name));
      else if (one.name.endsWith(".mjs") && /["'`]TREE_[A-Z_]+["'`]/u.test(readFileSync(join(dir, one.name), "utf8"))) restated.push(one.name);
    }
  };
  walk(SRC);
  assert.deepEqual(restated, [], "a tree refusal code is core's, and a source naming one is deciding it a second time");
});
