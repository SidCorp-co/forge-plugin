// cm:guard a leaf over the declared table alone — resolve/visibility.mjs reads the body cap here, and importing the tracker's writer from it puts the lease and the worklog in the gate scratch's copy set (tools/test/gates/scratch.mjs, ISS-180)
import { declaredFor } from "../declared/declares.mjs";

// cm:why a row naming no unit counts in code points, never above the code-unit count, so it can only miss a refusal
export const CODE_POINTS = "code points";
const COUNTS = {
  [CODE_POINTS]: (text) => [...text].length,
  "UTF-16 units": (text) => text.length,
};

export const unitOf = (row) => row?.unit ?? CODE_POINTS;

export const lengthOf = (value, unit = CODE_POINTS) => COUNTS[unit](String(value));

// cm:why the routes refuse a bad length without naming the number, so the number is declared beside them
export const capsOf = (tool = "forge_issues") => declaredFor(tool, "caps");

const bodyRow = () => capsOf("forge_comments").body;

/** Null where nothing declares one, which measures nothing rather than guessing a number. */
export const bodyCap = () => bodyRow()?.self ?? null;

export const bodyUnit = () => unitOf(bodyRow());

export const bodyLength = (text) => lengthOf(text, bodyUnit());

export const ATTACH_WHOLE = "Output too long to read in a comment is uploaded whole as an attachment "
  + "(`forge attach comment <uuid> <file>` or `forge attach issue <ISS-n> <file>`), and the comment names the "
  + "file and its total count.";

/** A comment body over the declared cap, refused before it is sent, or null where it fits. */
export const commentBodyRefusal = (text) => {
  const cap = bodyCap();
  const held = bodyLength(text);
  if (cap === null || held <= cap) return null;
  return `the body is capped at ${cap} ${bodyUnit()} and this one is ${held}. ${ATTACH_WHOLE} Nothing was sent.`;
};
