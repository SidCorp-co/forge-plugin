import { numbered } from "./replies.mjs";

const sameFinding = (head) => head.toLowerCase().replace(/\s+/gu, " ").trim();
const INDENTED = /^\s+\S/u;
const BULLET = /^\s*[-*]\s/u;

export const withoutRepeats = (reply, earlier) => {
  const known = new Set(numbered(earlier).map((one) => sameFinding(one.head)));
  if (!known.size) return reply;
  const text = String(reply);
  /* A finding's `at` is where its match begins, and the match opens on the whitespace before the bullet, so after a blank line it names that line and not the bullet's; the line start is what the loop below compares. */
  const gone = new Set(numbered(text).filter((one) => known.has(sameFinding(one.head)))
    .map((one) => text.lastIndexOf("\n", one.at + Math.max(0, text.slice(one.at).search(/\S/u))) + 1));
  const kept = [];
  let offset = 0;
  let dropping = false;
  for (const line of text.split("\n")) {
    if (gone.has(offset)) dropping = true;
    else if (!INDENTED.test(line) || BULLET.test(line)) dropping = false;
    if (!dropping) kept.push(line);
    offset += line.length + 1;
  }
  return kept.join("\n").replace(/\n{3,}/gu, "\n\n");
};

export const mergedReplies = (blocks) => blocks.filter((one) => String(one ?? "").trim())
  .reduce((whole, block) => (whole ? `${whole}\n\n${withoutRepeats(block, whole).trim()}` : block), "");
