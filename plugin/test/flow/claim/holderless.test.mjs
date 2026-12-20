/* The tracker refuses a lease naming no holder, BAD_REQUEST `holder is not a non-empty string`, and a
   run whose last write is that one ends with a lease stranded for its whole duration (ISS-1730).
   What is planted is the value a write hands the field writer, which is the last place to refuse it. */
import assert from "node:assert/strict";
import test from "node:test";

import { standsInNoTree, tempHome } from "../../fixtures.mjs";

const HOME = tempHome("lease-holderless");
process.env.XDG_CONFIG_HOME = HOME.path;
standsInNoTree("lease-holderless");
const { leaseShaped, releasedWrite } = await import("../../../src/flow/lease.mjs");

const AT = "2026-09-02T12:00:00.000Z";

/* `fail` exits; the exit is made catchable and the words it printed are kept. */
const refused = (call) => {
  let said = "";
  const exit = process.exit;
  const error = console.error;
  process.exit = () => { throw new Error("exited"); };
  console.error = (line) => { said += `${line}\n`; };
  try {
    assert.throws(call, /exited/u);
  } finally {
    process.exit = exit;
    console.error = error;
  }
  return said;
};

test("a lease naming no holder is refused by name before it is sent", () => {
  const empty = refused(() => leaseShaped({ lease: { holder: "", renewedAt: AT, minutes: 30, history: [] } }));
  assert.match(empty, /names no holder/u, "an empty holder is said to be one");
  assert.match(empty, /forge claim/u, "with the call that clears it");
  assert.match(refused(() => leaseShaped({ lease: { renewedAt: AT, minutes: 30 } })), /names no holder/u,
    "and so is a lease with no holder field at all");
});

test("what a release sends is still taken: null, an older release's marked remnant, and a held lease", () => {
  const held = { lease: { holder: "a-run", renewedAt: AT, minutes: 30, history: [] } };
  assert.equal(leaseShaped(held), held);
  assert.equal(leaseShaped({ lease: null }).lease, null);
  assert.equal(leaseShaped(releasedWrite(held, AT)).lease, null);
  const old = leaseShaped({ lease: { holder: "", released: AT, history: [] } });
  assert.equal(old.lease, null, "an older release's holder-less lease moves beside the field");
});
