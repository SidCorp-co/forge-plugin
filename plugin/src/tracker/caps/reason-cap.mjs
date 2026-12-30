/* A reason measured as core measures it on the route it goes to, before anything is sent: core's own
   refusal of a longer one names no limit (REQ-2 BC-5, ISS-178). The numbers are `REASONS` in
   ../declared/declares.mjs; a leaf, so the transport and every verb that sends a reason read one rule. */
import { REASONS } from "../declared/declares.mjs";

const NOTHING_SENT = " Nothing was sent.";

const countOf = (held, text) => (held.trims === false ? String(text) : String(text).trim()).length;

const clauseOf = (held, field, sent, given) => {
  const length = countOf(held, sent);
  if (length <= held.cap) return null;
  const typed = countOf(held, given);
  return `${field} is capped at ${held.cap} characters on ${held.door} (core's ${held.constant}, counted in `
    + `UTF-16 units${held.trims === false ? "" : " after trimming"}, so an emoji counts as two) and this one is `
    + `${length}: cut ${length - held.cap}.`
    + (typed === length ? ""
      : ` You wrote ${typed}; this project rewrites it on the way out and core measures the rewrite, so the `
        + "cut comes off what was posted.");
};

/** A verb's own reason, measured where the verb reads it, ahead of the first write it makes: the
 *  clause alone, for a verb that lists every fault of one call in one refusal. */
export const reasonClause = (route, text, field = "--why") => {
  const held = REASONS[route];
  return held && typeof text === "string" ? clauseOf(held, field, text, text) : null;
};

export const reasonRefusal = (route, text, field = "--why") => {
  const said = reasonClause(route, text, field);
  return said && said + NOTHING_SENT;
};

/** What the transport asks of a whole payload, each reason in it named by where it sits: `given` is
 *  the payload as the caller built it, where a rewrite on the way out made `data` a different text. */
export const reasonsOver = (route, data, given = data) => {
  const held = REASONS[route];
  if (!held || !data) return null;
  const pairs = held.each
    ? (Array.isArray(data[held.each]) ? data[held.each] : []).map((one, at) =>
      [`${held.each}[${at}].reason`, one?.reason, given?.[held.each]?.[at]?.reason])
    : [["reason", data.reason, given?.reason]];
  const over = pairs.filter(([, sent]) => typeof sent === "string")
    .map(([field, sent, typed]) => clauseOf(held, field, sent, typeof typed === "string" ? typed : sent))
    .filter(Boolean);
  return over.length ? over.join(" ") + NOTHING_SENT : null;
};
