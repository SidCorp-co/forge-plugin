/* The renew every payload write makes, against a stub tracker: which states it refuses and which it
   spends itself. ISS-4's run caught a dead run renewing its lease; ISS-57's spent two
   rounds on `forge claim` after its own lease lapsed (ISS-65), and both rules are one decision. */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { standsInNoTree, tempHome } from "../fixtures.mjs";
import { patience } from "../patience.mjs";

const HOME = tempHome("renew");
mkdirSync(join(HOME.path, "forge"), { recursive: true });
writeFileSync(
  join(HOME.path, "forge", "config.json"),
  JSON.stringify({ url: "https://stub.example/mcp", token: "t", retrySeconds: 0 }),
);
process.env.XDG_CONFIG_HOME = HOME.path;
standsInNoTree("renew");
process.env.FORGE_SESSION_ID = "this-run";
process.env.AI_AGENT = "a-test-agent";
/* The suite's own, and it answers: a lease this file writes carries the place it was written in, so a pid nothing holds would prove its holder gone and every exclusion here would read as a reclaim (ISS-919). */
process.env.CLAUDE_PID = String(process.pid);

const ISSUE = "22222222-2222-4222-8222-222222222222";

let field = null;
/* The other field the free state reads, and the one that decides between the take and the refusal. */
let status = "open";
const sent = [];

const answer = (body) => ({ ok: true, status: 200, headers: new Map(), text: async () => JSON.stringify(body) });

/* The read of the issue itself, which a case wanting to land something between two of them counts. */
const reads = (address, init = {}) =>
  (init.method ?? "GET") === "GET" && /^\/api\/issues\/[0-9a-f-]+$/u.test(new URL(address).pathname);

globalThis.fetch = async (address, init = {}) => {
  const url = new URL(address);
  if (url.pathname === "/api/projects") return answer([{ id: "p-1", slug: "forge-plugin" }]);
  if (url.pathname.endsWith("/comments")) {
    sent.push("forge_comments:list");
    return answer({ items: [], returned: 0, total: 0, limit: 0, offset: 0, hasMore: false });
  }
  if ((init.method ?? "GET") === "PATCH") {
    sent.push("forge_issues:update");
    field = JSON.parse(init.body).sessionContext ?? field;
    return answer({ id: ISSUE });
  }
  sent.push("forge_issues:get");
  /* Set as the place a reader sees, answered as core holds it: the status, and the step inside it. */
  const [held, step] = status.split(":");
  return answer({ id: ISSUE, status: held, ...(step ? { workState: { step } } : {}), sessionContext: field });
};

const { NOTHING_WORKED, landingSaved, leaseOf, releaseOwed, releasedIn, renew, renewedLapsed, writeRefusal }
  = await import("../../src/flow/lease.mjs");

const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const lease = (holder, at, history = []) =>
  ({ lease: { holder, agent: "a-test-agent", pid: "4242", renewedAt: at, minutes: 30, next: "fold F1", history } });

const said = async (run) => {
  const lines = [];
  const held = console.error;
  console.error = (line) => lines.push(line);
  try {
    return { answer: await run(), lines };
  } finally {
    console.error = held;
  }
};

const refused = async (run) => {
  const held = process.exit;
  const stderr = console.error;
  let message = null;
  process.exit = () => {
    throw new Error("exited");
  };
  console.error = (line) => {
    message ??= line;
  };
  try {
    await run();
    return null;
  } catch {
    return message;
  } finally {
    process.exit = held;
    console.error = stderr;
  }
};

test("a lease inside its window renews with nothing said about it", async () => {
  field = lease("this-run", ago(1));
  const { lines } = await said(() => renew(ISSUE, "ISS-65"));
  assert.deepEqual(lines.filter((one) => /lease/u.test(one)), [], "a renew in the ordinary case is not news");
  assert.equal(leaseOf(field).next, "fold F1", "and the line the last write left is kept");
  assert.equal(leaseOf(field).minutes, 30, "as is the duration that run claimed: only the free state takes a new one");
});

/* The round this removes: the refusal named `forge claim`, which the write can make itself, because
   the field still naming this session is proof no other run took the issue. */
test("the holder's own lapsed lease is renewed at the write, and the write says so on one line", async () => {
  field = lease("this-run", ago(45));
  const { lines } = await said(() => renew(ISSUE, "ISS-65"));
  const notice = lines.find((one) => one.includes("had expired"));
  assert.ok(notice, `nothing said it renewed a lapsed lease: ${lines.join(" | ")}`);
  assert.match(notice, /your lease on ISS-65 had expired at 20\d\d-\d\d-\d\dT\d\d:\d\d/u);
  assert.match(notice, /no other run had taken the issue/u, "and why that is safe");
  assert.equal(leaseOf(field).holder, "this-run", "the lease is the same holder's");
  assert.deepEqual(leaseOf(field).history, [], "a reclaim is a handoff and this was none");
  assert.ok(Date.parse(leaseOf(field).renewedAt) > Date.now() - patience(60_000), "and the window starts again");
});

/* The notice says the write renewed it, so it waits for the write and its read-back: a claim printed
   before the update is one a failed update would leave standing (F1 of the last recheck). */
test("the notice is said after the write, not before it", async () => {
  field = lease("this-run", ago(45));
  const stub = globalThis.fetch;
  const order = [];
  globalThis.fetch = async (url, init = {}) => {
    if ((init.method ?? "GET") === "PATCH") order.push("write");
    return stub(url, init);
  };
  const held = console.error;
  console.error = (line) => order.push(line.includes("had expired") ? "notice" : "other");
  try {
    await renew(ISSUE, "ISS-65");
  } finally {
    console.error = held;
    globalThis.fetch = stub;
  }
  assert.deepEqual(order.filter((one) => one !== "other"), ["write", "notice"]);
});

/* The wave case, which is the one the refusal was built for and the one it never reached: two runs
   of one dispatched wave carry the same inherited id, so `stateOf` reads the other's lease as this
   run's own. Both directions, because the refusal is reachable only once two runs are two ids
   (ISS-445). */
test("a payload write is refused across two ids and goes through across one shared", async () => {
  const env = { asked: process.env.FORGE_SESSION_ID, harness: process.env.CLAUDE_CODE_SESSION_ID };
  try {
    process.env.FORGE_SESSION_ID = "run-two";
    delete process.env.CLAUDE_CODE_SESSION_ID;
    field = lease("run-one", ago(1));
    const refusal = await refused(() => renew(ISSUE, "ISS-445"));
    assert.match(refusal, /ISS-445 is held by another run/u, "two runs, two holders, and the guard fires");
    assert.match(refusal, /run-one/u, "naming which run holds it");
    assert.equal(leaseOf(field).holder, "run-one", "and nothing of run two's was written");

    delete process.env.FORGE_SESSION_ID;
    process.env.CLAUDE_CODE_SESSION_ID = "the-dispatching-session";
    field = lease("the-dispatching-session", ago(1));
    const { lines } = await said(() => renew(ISSUE, "ISS-445"));
    assert.equal(leaseOf(field).holder, "the-dispatching-session",
      "one id between two runs, and the second writes over the first unrefused: the defect itself");
    assert.ok(Date.parse(leaseOf(field).renewedAt) > Date.now() - patience(60_000), "having renewed what it read as its own");
    assert.deepEqual(lines.filter((one) => /dispatched/u.test(one)), [],
      "and the write path stays silent: what a run is told about a shared id is said where it claims and reads");
  } finally {
    for (const [key, was] of [["FORGE_SESSION_ID", env.asked], ["CLAUDE_CODE_SESSION_ID", env.harness]]) {
      if (was === undefined) delete process.env[key]; else process.env[key] = was;
    }
  }
});

/* Both rungs that still refuse: a live lease, and a lapse of fifteen minutes on a thirty-minute lease, which is younger than the duration the holder named and so proves nothing (ISS-1660). */
test("another run's lease is refused as it was, live or lapsed inside its own duration", async () => {
  field = lease("the-other-run", ago(1));
  const live = await refused(() => renew(ISSUE, "ISS-65"));
  assert.match(live, /ISS-65 is held by another run/u);
  assert.match(live, /forge claim ISS-65/u, "and the one command that clears it");
  field = lease("the-other-run", ago(45));
  const stale = await refused(() => renew(ISSUE, "ISS-65"));
  assert.match(stale, /the lease on ISS-65 is another run's and has expired/u);
  assert.equal(leaseOf(field).holder, "the-other-run", "and neither refusal wrote anything");
});

/* The state another run may legally take is the one where a takeover can land mid-check, so it is
   read twice and the second read is what the write is built on. */
test("a reclaim landing during the check is seen by the second read, and refuses", async () => {
  field = lease("this-run", ago(45));
  const held = globalThis.fetch;
  let gets = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (reads(url, init)) {
      gets += 1;
      if (gets === 2) field = lease("the-other-run", ago(0));
    }
    return held(url, init);
  };
  try {
    const said = await refused(() => renew(ISSUE, "ISS-65"));
    assert.match(said, /ISS-65 is held by another run/u, "the run that took it over is not written over");
    assert.equal(gets, 2, "two reads for a lapsed lease, and the second is the one that decides");
    assert.equal(leaseOf(field).holder, "the-other-run");
  } finally {
    globalThis.fetch = held;
  }
});

/* The read that decides has to be the last read there was: the comment gate is a round trip of its
   own, and a reclaim landing during it would be written over (F3 of the whole-set review). */
test("the comment gate runs before the read that decides, not after it", async () => {
  field = lease("this-run", ago(45));
  sent.length = 0;
  await said(() => renew(ISSUE, "ISS-65"));
  const reads = sent.filter((one) => /:get$|forge_comments:list/u.test(one));
  assert.deepEqual(reads, ["forge_issues:get", "forge_comments:list", "forge_issues:get", "forge_issues:get"],
    "the state, the gate, the state again, then the write and its read-back");
});

test("a lease inside its window is read once, because nobody may take it", async () => {
  field = lease("this-run", ago(1));
  sent.length = 0;
  await said(() => renew(ISSUE, "ISS-65"));
  assert.deepEqual(sent.filter((one) => one.endsWith(":get")), ["forge_issues:get", "forge_issues:get"],
    "the read before the write and the read-back after it, and no third");
});

/* The last read is the whole authority, or the notice claims of a lease that is gone what only that
   read could say (F1 of the final review). */
test("a lease cleared between the two reads is free, and refuses", async () => {
  field = lease("this-run", ago(45));
  const stub = globalThis.fetch;
  let gets = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (reads(url, init)) {
      gets += 1;
      if (gets === 2) field = null;
    }
    return stub(url, init);
  };
  try {
    assert.match(await refused(() => renew(ISSUE, "ISS-65")), /carries no lease/u);
    assert.equal(field, null, "and nothing was written over the cleared field");
  } finally {
    globalThis.fetch = stub;
  }
});

/* The round this removes, the second of the two: the refusal named `forge claim`, the caller typed it,
   and re-sent the identical command. Nothing was learned in between, and what separates two callers
   who both read an empty field is the tracker's compare on the write, not which of them typed first. */
test("an issue nobody holds is taken by the payload write itself, for the duration a write with no work under it is owed", async () => {
  field = null;
  status = "open";
  sent.length = 0;
  const { answer, lines } = await said(() => renew(ISSUE, "ISS-1260"));
  assert.deepEqual(sent.filter((one) => one.endsWith(":get")), ["forge_issues:get", "forge_issues:get"],
    "the take's rung reuses the read the decision was made on: that read and the write's read-back, no third (ISS-187)");
  const took = leaseOf(field);
  assert.ok(took, "the write left a lease where there was none, which is the whole of the change");
  assert.equal(took.holder, "this-run");
  assert.equal(took.minutes, 10, "the short lease, and not the hour a default claim takes");
  assert.equal(took.next, NOTHING_WORKED, "carrying the line that says no work followed");
  assert.deepEqual(took.history.map((one) => one.how), ["write"],
    "under a word no other claim writes, so a reader can count the takes a write made");
  assert.equal(took.history[0].status, "open", "and the status it was taken at");
  assert.deepEqual(answer, field, "and it answers the value the write after it is conditional on, as a renew does");
  const notice = lines.find((one) => one.includes("carried no lease"));
  assert.ok(notice, `nothing said the write took a lease: ${lines.join(" | ")}`);
  assert.match(notice, /for 10 minute\(s\)/u, "naming the duration nobody asked for");
  assert.match(notice, /forge claim ISS-1260/u, "and the claim that takes a longer one");
});

/* The notice claims the write happened, so a failed write must not leave it standing — the same
   order the lapsed notice above is held to, for the same reason. */
test("the take is said after its write, not before it", async () => {
  field = null;
  status = "open";
  const stub = globalThis.fetch;
  const order = [];
  globalThis.fetch = async (url, init = {}) => {
    if ((init.method ?? "GET") === "PATCH") order.push("write");
    return stub(url, init);
  };
  const held = console.error;
  console.error = (line) => order.push(line.includes("carried no lease") ? "notice" : "other");
  try {
    await renew(ISSUE, "ISS-1260");
  } finally {
    console.error = held;
    globalThis.fetch = stub;
  }
  assert.deepEqual(order.filter((one) => one !== "other"), ["write", "notice"]);
});

/* The boundary, and the whole of it: the take reaches exactly where a bare claim would have been
   granted. Past the dispatch statuses that claim is refused in turn, and a write that took the lease
   there would be picking silently between the three readings the flag exists to ask a person about. */
test("a write finding no lease past the dispatch statuses is refused in the words the claim itself would have used", async () => {
  for (const at of ["in_progress:build", "in_progress:test", "awaiting_release"]) {
    field = null;
    status = at;
    const refusal = await refused(() => renew(ISSUE, "ISS-1260"));
    assert.match(refusal, new RegExp(`is at \`${at}\`, past the statuses a run is dispatched at`, "u"), at);
    assert.match(refusal, /forge claim ISS-1260 --unheld/u, "the claim that clears it and not one refused there");
    assert.doesNotMatch(refusal, /Take it first/u, "which is the route a bare claim was named by");
    assert.equal(field, null, "and nothing was taken");
  }
});

/* The boundary as one assertion rather than as two lists that could drift apart. A take reaching one
   status too far is invisible by construction — a wrongly-taken lease reads exactly like a rightly
   taken one until a second run collides with it — so what is asserted is the table itself. */
test("the statuses a write takes at are exactly the statuses a bare claim is granted at", async () => {
  const { TAKEABLE } = await import("../../src/rank/weights.mjs");
  for (const at of TAKEABLE) {
    field = null;
    status = at;
    await said(() => renew(ISSUE, "ISS-1260"));
    assert.equal(leaseOf(field)?.holder, "this-run", `${at}: a bare claim is granted here, so the write takes`);
  }
  for (const at of ["draft", "in_progress:build", "in_progress:test", "in_progress:release", "awaiting_release", "closed", "on_hold"]) {
    field = null;
    status = at;
    assert.match(await refused(() => renew(ISSUE, "ISS-1260")) ?? "", /--unheld/u,
      `${at}: a bare claim is refused here, so the write is`);
    assert.equal(field, null, `${at}: and the field is left as it was found`);
  }
});

/* What taking a lease is for, and the only thing that proves the take was the right run's: the next
   run is kept off. A take under the wrong holder passes every other assertion in this file. */
test("the lease a write took excludes the next run, and names the run whose write took it", async () => {
  field = null;
  status = "open";
  await said(() => renew(ISSUE, "ISS-1260"));
  const held = process.env.FORGE_SESSION_ID;
  process.env.FORGE_SESSION_ID = "run-two";
  try {
    const refusal = await refused(() => renew(ISSUE, "ISS-1260"));
    assert.match(refusal, /ISS-1260 is held by another run/u);
    assert.match(refusal, /this-run/u, "naming the run whose write took the lease");
    assert.equal(leaseOf(field).holder, "this-run", "and nothing of run two's was written over it");
  } finally {
    process.env.FORGE_SESSION_ID = held;
  }
});

/* Refused where `renew` takes: a landing state exists only past the statuses a run is dispatched at,
   so the empty field here is the anomaly, and what it owed was the right claim to name (ISS-1252). */
test("a landing write on a field holding no lease names the claim that clears it", async () => {
  field = null;
  status = "in_progress:release";
  const refusal = await refused(() => landingSaved(ISSUE, "ISS-1260", { state: "judged", judge: "a-judge" }));
  assert.match(refusal, /forge claim ISS-1260 --unheld/u);
  assert.equal(field, null, "and no landing was written either");
});

/* The one conditional renewal, and the default that keeps it from being one. `forge comment` posts
   for the holder and for whoever found something; every other payload write asks for nothing and
   keeps the refusal, because `writeField` awaits this and reads none of what it answers. */
test("the finder option renews the holder's lease and answers that it did", async () => {
  field = lease("this-run", ago(1));
  const { answer } = await said(() => renew(ISSUE, "ISS-348", undefined, null, { finder: true }));
  assert.ok(answer, "asked for or not, a lease of this run's is renewed");
  /* The answer is the `sessionContext` this renewal SENT, which is what the write after it is
     conditional on: a boolean would say it happened and leave that write nothing to expect. */
  assert.deepEqual(answer, field, "and what it answers is the value it left, not that it left one");
  assert.equal(leaseOf(field).holder, "this-run");
  assert.ok(Date.parse(leaseOf(field).renewedAt) > Date.now() - patience(60_000), "and the window starts again");
});

test("the finder option answers false on another run's lease and writes nothing", async () => {
  for (const minutes of [1, 45]) {
    field = lease("the-other-run", ago(minutes));
    const before = leaseOf(field).renewedAt;
    sent.length = 0;
    const { answer } = await said(() => renew(ISSUE, "ISS-348", undefined, null, { finder: true }));
    assert.equal(answer, false, `${minutes} minute(s) old: a finder is told, not refused`);
    assert.equal(leaseOf(field).renewedAt, before, "and the other run's lease is untouched");
    assert.deepEqual(sent.filter((one) => one.endsWith(":update")), [], "no write of any kind");
  }
});

test("the finder option answers false where nobody holds it, and takes nothing", async () => {
  field = null;
  const { answer } = await said(() => renew(ISSUE, "ISS-348", undefined, null, { finder: true }));
  assert.equal(answer, false, "a comment on an issue nobody holds is nobody's claim");
  assert.equal(field, null, "and a finder claims none");
});

/* The reason the reading is inside `renew` and not in front of it: a caller that classified first
   would have one read, and a handoff landing between it and the write would pass for a renewal. */
test("a handoff landing after the finder's first read is refused, comment and lease alike", async () => {
  field = lease("this-run", ago(45));
  const stub = globalThis.fetch;
  let gets = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (reads(url, init)) {
      gets += 1;
      if (gets === 2) field = lease("the-other-run", ago(0));
    }
    return stub(url, init);
  };
  try {
    const message = await refused(() => renew(ISSUE, "ISS-348", undefined, null, { finder: true }));
    assert.match(message, /ISS-348 is held by another run/u, "the option does not reach the second read");
    assert.equal(gets, 2, "which is still made, lapsed being the state another run may take");
    assert.equal(leaseOf(field).holder, "the-other-run", "and nothing of this run's was written over it");
  } finally {
    globalThis.fetch = stub;
  }
});

/* The default is what every field write inherits, and inheriting `false` would be a licence. */
test("no caller gets the finder branch without asking, whatever else it passes", async () => {
  for (const argv of [[], [undefined, null], ["a next line", { open: ["x"] }], [undefined, null, {}]]) {
    field = lease("the-other-run", ago(1));
    const message = await refused(() => renew(ISSUE, "ISS-348", ...argv));
    assert.match(message ?? "", /ISS-348 is held by another run/u, JSON.stringify(argv));
  }
});

test("the notice names the lease and the refusals stay four", () => {
  const held = { holder: "this-run", agent: "a-test-agent", pid: "4242", renewedAt: ago(45), minutes: 30, history: [] };
  assert.match(renewedLapsed("ISS-65", held), /read before it still named this-run/u);
  for (const state of ["free", "live", "expired"]) {
    assert.match(writeRefusal(state, "ISS-65", held), /forge claim ISS-65/u, state);
  }
  assert.throws(() => writeRefusal("lapsed", "ISS-65", held), /not a function/u,
    "and `lapsed` is no longer a refusal at all, which is the change this file exists for");
});

/* The half the take was missing. A lease the write claimed for itself covers that write: without the
   give-back the field names a run that has ended for the whole of the short duration, which is the
   1h58m ISS-291 stood still for. `releaseOwed` is what `plugin/src/cli.mjs` spends once a verb has
   returned, so a case that takes and then spends it is the call from end to end (ISS-1617). */
test("the lease a write took for itself is given back once the write has landed, and the claim history is unchanged", async () => {
  field = null;
  status = "open";
  await said(() => renew(ISSUE, "ISS-1617"));
  const took = leaseOf(field);
  assert.equal(took.holder, "this-run", "the take is the one that already existed");
  const { lines } = await said(() => releaseOwed());
  assert.equal(leaseOf(field), null, "and afterwards the field holds no lease at all");
  assert.ok(releasedIn(field), "read as a lease given back rather than as a field something emptied");
  assert.match(releasedIn(field), /^20\d\d-\d\d-\d\dT/u, "which names the moment it happened");
  assert.deepEqual(field.leaseLeft.history.map((one) => one.how), ["write"],
    "and the row the take wrote stands alone: releasing is not a reclaim and adds none");
  assert.equal(field.leaseLeft.next, NOTHING_WORKED, "the line the write left is kept");
  const notice = lines.find((one) => one.includes("is free again"));
  assert.ok(notice, `nothing said the lease went back: ${lines.join(" | ")}`);
  assert.match(notice, /claims with no wait/u, "which is what the give-back buys the run after it");
});

/* The other half of the same rule, and the one the issue's fourth rule is about: in ship mode `self`
   one run carries past `developed` and lands, so a release reaching a lease that run asked for would
   take the issue out from under it. Claiming is how a run says it means to keep the issue. */
test("a lease the run claimed for itself outlives the write made under it", async () => {
  field = lease("this-run", ago(1));
  await said(() => renew(ISSUE, "ISS-1617"));
  await said(() => releaseOwed());
  assert.equal(leaseOf(field)?.holder, "this-run", "the lease is still this run's");
  assert.equal(leaseOf(field).minutes, 30, "for the duration that run claimed");
  assert.equal(releasedIn(field), "", "and nothing on the field says it was given back");
});

/* Every lease released is one this process took, so a take landing in between is another run's and
   the compare-and-set is what stops this writing over it. Asserted on the field rather than on the
   call, a release that refused and a release that was skipped reading alike from the return. */
test("a lease another run took between the write and the release is not written over", async () => {
  field = null;
  status = "open";
  await said(() => renew(ISSUE, "ISS-1617"));
  field = lease("the-other-run", ago(0));
  await said(() => releaseOwed());
  assert.equal(leaseOf(field).holder, "the-other-run", "the run that took it keeps it");
  assert.equal(releasedIn(field), "", "and nothing of this run's release reached the field");
});

/* The boundary the release moves, and the only one: a field a lease was given back in is one write's
   own doing and names no reading to pick between, so the write after it takes where an empty field is
   still refused. The case above it, which asserts that refusal, is what holds the other side. */
test("a write takes a field a lease was given back in, at a status an empty one is refused at", async () => {
  for (const at of ["in_progress:build", "in_progress:test", "awaiting_release"]) {
    field = null;
    status = "open";
    await said(() => renew(ISSUE, "ISS-1617"));
    await said(() => releaseOwed());
    status = at;
    const { lines } = await said(() => renew(ISSUE, "ISS-1617"));
    assert.equal(leaseOf(field)?.holder, "this-run", `${at}: the write takes what the release left`);
    assert.equal(releasedIn(field), "", `${at}: and the lease it took carries no give-back mark`);
    assert.deepEqual(field.lease.history.map((one) => one.how), ["write", "write"],
      `${at}: with the row the first take wrote still on the record`);
    assert.ok(lines.some((one) => one.includes("carried no lease")), `${at}: and the take says so`);
  }
});

/* The message a run reads at the moment it learns it took a lease it did not ask for. It said the
   duration and stopped, which read as ten minutes of hold; what it has to say now is that the hold
   is the write and that the duration is only what stands if the call does not finish. */
test("the take's notice says the lease it took goes back when the write lands", async () => {
  field = null;
  status = "open";
  const { lines } = await said(() => renew(ISSUE, "ISS-1617"));
  const notice = lines.find((one) => one.includes("carried no lease"));
  assert.match(notice, /goes back when the write lands/u, "which is what the lease covers");
  assert.match(notice, /only what\s+stands if the call does not finish/u, "and what the duration is for");
  assert.match(notice, /forge claim ISS-1617/u, "with the claim that is the lease a run keeps");
});

/* The line is the last thing the record says about the run that is gone, so the write that takes a
   released field and names none of its own carries it forward. The derived line belongs to a field
   nobody released, where no line is owed to anybody (codex F2 of the whole-set read). */
test("a write taking a released field keeps the line the release left, and a bare one still gets the derived line", async () => {
  field = { lease: { holder: "", released: new Date(Date.now() - 120_000).toISOString(), next: "fold F1", history: [{ holder: "a-run-before", at: ago(30), how: "write", status: "approved" }] } };
  status = "in_progress:test";
  await said(() => renew(ISSUE, "ISS-1617"));
  assert.equal(leaseOf(field).next, "fold F1", "the line survives the take");
  assert.deepEqual(leaseOf(field).history.map((one) => one.holder), ["a-run-before", "this-run"],
    "and so does the row already on the field");

  field = null;
  status = "open";
  await said(() => renew(ISSUE, "ISS-1617"));
  assert.equal(leaseOf(field).next, NOTHING_WORKED,
    "while a field nobody released gets the derived line, no line being owed to anybody there");
});

/* Omission and a clearing are two answers: a transition passes an explicit null to clear the line the issue was carrying, and a coalesce reads that as silence and puts the line back (F1 of the read after the fix above). */
test("a transition's explicit null clears the line a release left, where silence would have carried it", async () => {
  const released = () => ({ lease: { holder: "", released: new Date(Date.now() - 120_000).toISOString(), next: "fold F1", history: [] } });
  field = released();
  status = "in_progress:test";
  await said(() => renew(ISSUE, "ISS-1617", null));
  assert.equal(leaseOf(field).next, null, "the clearing is honoured on a released field");

  field = { lease: { holder: "", released: new Date(Date.now() - 120_000).toISOString(), next: null, history: [] } };
  status = "in_progress:test";
  await said(() => renew(ISSUE, "ISS-1617", null));
  assert.equal(leaseOf(field).next, null,
    "and on a released field carrying no line either, which is released all the same");

  field = null;
  status = "open";
  await said(() => renew(ISSUE, "ISS-1617", null));
  assert.equal(leaseOf(field).next, NOTHING_WORKED,
    "and on a bare field, which has no line to clear, the null still resolves to the derived one");
});

/* The release settles a call whose payload has landed: the read-first gate was spent by that payload one
   write earlier in the same process, and asking it again is a round trip for a question already answered
   — one whose own refusal exits, and would fail a call that did what it was asked. */
test("the release asks the read-first gate nothing, that gate having been spent by the write it settles", async () => {
  field = null;
  status = "open";
  await said(() => renew(ISSUE, "ISS-1617"));
  sent.length = 0;
  await said(() => releaseOwed());
  assert.deepEqual(sent.filter((one) => one === "forge_comments:list"), [],
    "no comment page is read for the give-back");
  assert.equal(leaseOf(field), null, "and the lease went back all the same");
});

/* The release is the one lease write whose payload has already landed, so a transport that refuses it
   owes a line and never this call's exit code: a run told its record failed would go back and write it
   again (codex F1 of the whole-set read). */
test("a release the transport refuses says so and does not take the call down with it", async () => {
  field = null;
  status = "open";
  await said(() => renew(ISSUE, "ISS-1617"));
  const held = leaseOf(field);
  const stub = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) =>
    ((init.method ?? "GET") === "PATCH"
      ? { ok: false, status: 503, headers: new Map(), text: async () => "the tracker is down" }
      : stub(url, init));
  let lines = [];
  try {
    ({ lines } = await said(() => releaseOwed()));
  } finally {
    globalThis.fetch = stub;
  }
  assert.ok(lines.some((one) => /ISS-1617/u.test(one) && /not given back|did not read back/u.test(one)),
    `the refusal is said rather than swallowed: ${lines.join(" | ")}`);
  assert.equal(leaseOf(field)?.holder, held.holder, "and the lease the write took stands, nothing having been written");
});

/* What the two calls this route replaces left on the record is what the one call has to leave: a typed `forge claim` carried the dead run's step forward, so the take that stands in for it does too, and the transition after it is what clears the line (codex F1 of the whole-set read). */
test("a write reclaiming a lease the record proves dead carries the dead run's step, and a transition clears it", async () => {
  field = lease("the-other-run", ago(90));
  status = "awaiting_release";
  await said(() => renew(ISSUE, "ISS-1660"));
  const took = leaseOf(field);
  assert.equal(took.holder, "this-run", "the write took the lease rather than refusing");
  assert.equal(took.next, "fold F1", "and kept the step the run that is gone left behind");
  assert.equal(took.minutes, 10, "on the short lease, a call that had to claim for itself doing no more");

  field = lease("the-other-run", ago(90));
  await said(() => renew(ISSUE, "ISS-1660", null));
  assert.equal(leaseOf(field).next, null, "and a transition's own null clears it, as it does on any lease");
});

/* The reclaim reaches a lease whose renew time cannot be read — `expiryOf` answers zero and every guard reads that as long expired — so the row it writes must not name the epoch as a fact about anybody's run (codex F2 of the whole-set read). */
test("a displaced lease whose renew time cannot be read is recorded as unreadable, not as 1970", async () => {
  field = lease("the-other-run", ago(90));
  field.lease.renewedAt = "not a time";
  status = "awaiting_release";
  await said(() => renew(ISSUE, "ISS-1660"));
  const row = leaseOf(field).history.at(-1);
  assert.equal(row.how, "reclaim");
  assert.equal(row.from, "the-other-run");
  assert.equal(row.ranOut, "an unreadable time", "said, rather than a date nothing on the record supports");
  assert.doesNotMatch(row.ranOut, /1970/u);
});

