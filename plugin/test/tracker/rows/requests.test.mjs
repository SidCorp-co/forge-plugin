// cm:why the half of a route row a captured answer cannot see: the request it builds, judged on the row itself before anything is sent
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ROUTES, declaredFor, served } from "../../../src/tracker/routes.mjs";

describe("the request an upload makes", () => {
  const row = ROUTES["forge_uploads.request"];
  const bytes = Buffer.from("two lines\nof it\n");

  it("is one POST to the target's own attachment route, carrying the file as a part", () => {
    const asked = { data: { target: "issue", targetId: "u-1", name: "gate.txt" }, bytes };
    const requests = row.requests(asked);
    assert.deepEqual(Object.keys(requests), ["page"], "one request and no round trip before it");
    assert.equal(requests.page.method, "POST");
    assert.equal(requests.page.path, "/issues/u-1/attachments");
    assert.deepEqual(requests.page.form.file, { name: "gate.txt", mime: "text/plain", bytes });
    const other = row.requests({ data: { target: "comment", targetId: "c-1", name: "gate.txt" }, bytes });
    assert.equal(other.page.path, "/comments/c-1/attachments");
  });

  it("is listed as both the routes it may take, a row with no target being the listing's read", () => {
    const printed = served().find((one) => one.key === "forge_uploads.request");
    assert.deepEqual(printed.requests,
      ["POST /issues/:targetId/attachments", "POST /comments/:targetId/attachments"]);
    assert.deepEqual(printed.sends, ["data", "bytes"]);
  });
});

/* The half a fixture at the tool boundary cannot see: `needs` reaches the transition's `data` and the
   body that leaves the machine is built here, where a pass-through is the whole of the row (ISS-1396). */
describe("the request a transition makes", () => {
  const row = ROUTES["forge_issues.transition"];

  it("carries every field beside the status, and the status only as toStatus", () => {
    const asked = { documentId: "u-1", data: { status: "needs_info", reason: "why it stopped", needs: "what settles it" } };
    const sent = row.requests(asked).page;
    assert.equal(sent.method, "POST");
    assert.equal(sent.path, "/issues/u-1/transition");
    assert.deepEqual(sent.body, { toStatus: "needs_info", reason: "why it stopped", needs: "what settles it" });
  });

  it("leaves out a field the caller did not set, so an absent needs is an absent key", () => {
    const sent = row.requests({ documentId: "u-1", data: { status: "on_hold", reason: "why it stopped" } }).page;
    assert.deepEqual(Object.keys(sent.body).sort(), ["reason", "toStatus"]);
  });

  /* Twenty-five status moves in the Agenfold sessions of 2026-10-30/31 were refused
     ISSUE_STATUS_LEGACY: the door every move goes out through sends none, and names what took it over. */
  it("refuses a name core retired, and a place, before any request is built", () => {
    assert.throws(() => row.requests({ documentId: "u-1", data: { status: "developed" } }),
      /`developed` is no status core holds[\s\S]*ISSUE_STATUS_LEGACY[\s\S]*`in_progress:test`/u);
    assert.throws(() => row.requests({ documentId: "u-1", data: { status: "in_progress:test" } }),
      /`in_progress:test` is no status core holds[\s\S]*`in_progress` and then its work step/u);
    for (const status of ["confirmed", "clarified", "waiting", "testing", "tested", "releasing"]) {
      assert.throws(() => row.requests({ documentId: "u-1", data: { status } }), /ISSUE_STATUS_LEGACY/u, status);
    }
  });
});

/* The two question routes answer their rows whole, so the projection check above says nothing of
   them; what `forge record question` depends on is the request, held here (ISS-2317). */
describe("the requests a question makes", () => {
  it("lists an issue's questions by the issue's id, and asks one with the payload as built", () => {
    const listed = ROUTES["forge_questions.list"].requests({ issueId: "u-1" }).page;
    assert.equal(listed.method ?? "GET", "GET");
    assert.equal(listed.path, "/questions?issueId=u-1");
    const data = { issueId: "u-1", prompt: "which?", recommendedOptionId: "reading-1", options: [
      { id: "reading-1", label: "keep it -> nothing moves", authority: "writer", bindsTo: "session", executedBy: "agent" }] };
    const sent = ROUTES["forge_questions.ask"].requests({ data }).page;
    assert.equal(sent.method, "POST");
    assert.equal(sent.path, "/questions");
    assert.deepEqual(sent.body, data);
  });

  it("declares the ask route's caps as its schema states them", () => {
    assert.deepEqual(Object.fromEntries(Object.entries(declaredFor("forge_questions", "caps"))
      .map(([name, cap]) => [name, cap.self])), { prompt: 8000, options: 10 });
  });
});

describe("the requests a room's tree doors make", () => {
  it("names the room and the ask or point in core's path, and a set of states as one query word each", () => {
    const room = "r-1";
    assert.deepEqual(ROUTES["forge_tree.settle"].requests({ room, askId: "a-1", data: { state: "expired" } }).page,
      { path: "/conversations/r-1/tree/asks/a-1/settle", method: "POST", body: { state: "expired" } });
    assert.equal(ROUTES["forge_tree.archive"].requests({ room, node: "n-1", data: { marked: true } }).page.path,
      "/conversations/r-1/tree/nodes/n-1/archive");
    assert.equal(ROUTES["forge_tree.nodes"].requests({ room, state: ["open", "waiting"], archived: "include" }).page.path,
      "/conversations/r-1/tree/nodes?state=open&state=waiting&archived=include");
    assert.equal(ROUTES["forge_tree.branch"].requests({ room, message: "m-1" }).page.path, "/conversations/r-1/tree/branch?message=m-1");
  });
});
