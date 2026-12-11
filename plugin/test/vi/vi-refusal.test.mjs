/* Twenty-six runs on one prose-vi project met a translation refusal and forty then read
   `vi-natural -h` for the verb that writes the text, so the refusal is judged by running the
   wrapper for real against a gateway that is not configured (ISS-288). */
import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync } from "node:fs";

import { projectRoom, ranAsync, tempRoom } from "../fixtures.mjs";
import { BUNDLED, commandLine } from "../../src/tools/vi.mjs";

const SOURCE = new URL("../../src/tools/vi.mjs", import.meta.url);
const SETTINGS = new URL("../../src/resolve/settings.mjs", import.meta.url);

/** The layer run for real on a machine that has never run `vi-natural login`: a field it reaches
 *  is refused there, and one it leaves alone comes back on stdout. */
const layerOn = (payload) => {
  const home = tempRoom("vi-refusal-home-");
  const room = projectRoom(tempRoom("vi-refusal-"), home, { slug: "any", translate: "vi" });
  const call = `import("${SOURCE.href}")`
    + `.then((m) => console.log(JSON.stringify(m.translated(${JSON.stringify(payload)}))))`;
  return ranAsync(process.execPath, ["-e", call], { ...process.env, HOME: home, XDG_CONFIG_HOME: home }, room);
};

const refusalFor = (field, value) => layerOn({ [field]: value });

test("a body the gateway cannot write is refused with the doc command that writes it", async () => {
  const { stderr, status } = await refusalFor("description", "The release note in English.");
  assert.equal(status, 1, "the write is refused, not attempted");
  assert.match(stderr, /vi-natural could not write the Vietnamese/u);
  assert.match(stderr, /This is the command that writes it/u, "the refusal hands over the producing command");
  assert.ok(stderr.includes(`${BUNDLED} doc -o`), `the shipped binary and the verb, not a bare name:\n${stderr}`);
  assert.ok(stderr.includes("--register san-pham --no-glossary"), "with the flags this CLI itself passes");
  assert.ok(!/\/tmp\/forge-vi-/u.test(stderr), "and no temp path that is gone by the time it is read");
});

test("a title is refused with the translate command, not the doc one", async () => {
  const { stderr } = await refusalFor("title", "The tracker holds this line");
  assert.ok(stderr.includes(`${BUNDLED} translate --kind doc 'The tracker holds this line'`),
    `the verb named is the one that field goes through:\n${stderr}`);
});

test("the register flags are written once, so the printed command cannot drift from the spawned one", async () => {
  const read = await import("node:fs/promises").then((fs) => fs.readFile(SOURCE, "utf8"));
  assert.equal(read.split("san-pham").length - 1, 1, "a second copy of the register is what goes stale");
  assert.match(commandLine(["doc", "x.md"]), /--register san-pham --no-glossary$/u);
});

/* The user-facing half is the only half of a note the layer walks: an enum and a payload stay put. */
test("a release note's user-facing half goes through the layer, and its other two halves do not", async () => {
  const note = { section: "Fixed", userFacing: "You write it in English.", technical: "One path in PROSE_FIELDS." };
  const { stderr, status } = await layerOn({ releaseNotes: note });
  assert.equal(status, 1, "the half is reached, so an unwritable gateway refuses the whole note");
  assert.ok(stderr.includes(`${BUNDLED} doc -o`), `and by the verb a description goes through:\n${stderr}`);

  const written = await layerOn({ releaseNotes: { ...note, userFacing: "" } });
  assert.equal(written.status, 0, `the enum and the payload half reach no gateway:\n${written.stderr}`);
  assert.deepEqual(JSON.parse(written.stdout).releaseNotes, { ...note, userFacing: "" }, "and come back as written");
});

/* The room the layer makes to hand `doc` its pair outlived every refused run: `fail` ends in
   `process.exit`, which runs no `finally` (ISS-1427). So the temporary root is this case's own and
   is read after the refusal, rather than the one the fixtures point every process at. */
const underRoot = (root, call) => {
  const home = tempRoom("vi-room-home-");
  const room = projectRoom(tempRoom("vi-room-"), home, { slug: "any", translate: "vi" });
  return ranAsync(process.execPath, ["-e", call],
    { ...process.env, HOME: home, XDG_CONFIG_HOME: home, TMPDIR: root }, room);
};

test("a refusal that ends the process takes the room with it", async () => {
  const root = tempRoom("vi-exit-root-");
  const { status } = await underRoot(root,
    `import("${SOURCE.href}").then((m) => m.translated({ description: "The body in English." }))`);
  assert.equal(status, 1, "the gateway is not configured, so this is the refusing path");
  assert.deepEqual(readdirSync(root), [], "and nothing of it is left in the temporary root it ran under");
});

test("an embedded refusal frees the room before the call returns, with no exit to do it", async () => {
  const root = tempRoom("vi-embedded-root-");
  const call = [
    "(async () => {",
    `  const vi = await import("${SOURCE.href}");`,
    `  const settings = await import("${SETTINGS.href}");`,
    '  const { readdirSync } = await import("node:fs");',
    '  try { await settings.refusing(() => vi.translated({ description: "The body in English." })); }',
    "  catch (refused) { console.log(JSON.stringify({ said: String(refused.message), left: readdirSync(process.env.TMPDIR) })); }",
    "})()",
  ].join("\n");
  const { stdout } = await underRoot(root, call);
  const answered = JSON.parse(stdout);
  assert.match(answered.said, /vi-natural could not write the Vietnamese/u, "the embedded run is refused, not exited");
  assert.deepEqual(answered.left, [], "and the room is gone while that process is still running");
});

/* A gateway that answers 503 is an outage, not a text it refused (ISS-148): the caller that can keep the English source is handed the payload and the outage, and one that cannot still refuses. */
const outageRoom = async () => {
  const { createServer } = await import("node:http");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const server = createServer((_, res) => {
    res.writeHead(503, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "All codex accounts are unavailable", code: "all_unavailable" } }));
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const home = tempRoom("vi-outage-home-");
  mkdirSync(join(home, "vi-natural"), { recursive: true });
  writeFileSync(join(home, "vi-natural", "config.json"),
    JSON.stringify({ base_url: `http://127.0.0.1:${server.address().port}/v1`, api_key: "k-test-0000000000", model: "m" }));
  const room = projectRoom(tempRoom("vi-outage-"), home, { slug: "any", translate: "vi" });
  const run = (call) => ranAsync(process.execPath, ["-e", call], { ...process.env, HOME: home, XDG_CONFIG_HOME: home }, room);
  return { run, close: () => server.close() };
};

test("a gateway outage hands the payload to a caller that keeps the English, and refuses one that cannot", async () => {
  const { run, close } = await outageRoom();
  try {
    const kept = await run(`import("${SOURCE.href}").then((m) => console.log(JSON.stringify(m.translated(`
      + `{ title: "A title", description: "The body in English." }, { onDown: (p, e) => ({ ...p, down: e.message.includes("503") }) }))))`);
    assert.equal(kept.status, 0, kept.stderr);
    assert.deepEqual(JSON.parse(kept.stdout), { title: "A title", description: "The body in English.", down: true });

    const refused = await run(`import("${SOURCE.href}").then((m) => m.translated({ description: "The body in English." }))`);
    assert.equal(refused.status, 1, "with no caller to keep it, an outage still posts nothing");
    assert.match(refused.stderr, /This is the command that writes it/u);
  } finally {
    close();
  }
});
