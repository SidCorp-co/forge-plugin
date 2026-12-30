/* One record write posts one comment, and the tracker caps what a comment holds. The body is
   measured where it is rendered, ahead of every upload: the tracker refuses a longer one only after
   the files it cites are up, and there is no delete for those (ISS-489). It reads the caps of the
   writer in `../field-write.mjs`, importing the record's shape upward as `field-write.mjs` imports the lease. */
import { SHAPES, criterionNumber } from "../../flow/machine.mjs";
import { render } from "../../flow/record/page.mjs";
import { capsOf, lengthOf, unitOf } from "../field-write.mjs";
import { refuse } from "../../refusal.mjs";

const bodyRow = () => capsOf("forge_comments").body;

/** Null where nothing declares one, which measures nothing rather than guessing a number. */
export const bodyCap = () => bodyRow()?.self ?? null;

export const bodyUnit = () => unitOf(bodyRow());

const bodyLength = (text) => lengthOf(text, bodyUnit());

export const ATTACH_WHOLE = "Output too long to read in a comment is uploaded whole as an attachment "
  + "(`forge attach comment <uuid> <file>` or `forge attach issue <ISS-n> <file>`), and the comment names the "
  + "file and its total count.";

/** A comment body over the declared cap, refused before it is sent, or null where it fits. */
export const commentBodyRefusal = (text, cap = bodyCap()) => {
  const held = bodyLength(text);
  if (cap === null || held <= cap) return null;
  return `the body is capped at ${cap} ${bodyUnit()} and this one is ${held}. ${ATTACH_WHOLE} Nothing was sent.`;
};

const recordFieldRow = () => capsOf("forge_comments").recordField;

/** The `recordField` budget the declared table holds for a `forge-record` block. */
export const recordFieldCap = () => recordFieldRow()?.self ?? null;

/** The refusal of one value past that cap, before anything is sent: the field, its length and the
 *  limit, and the two ways under it, since core's own refusal of the record is the round this saves. */
export const recordFieldRefusal = (kind, flag, value, cap = recordFieldCap()) => {
  const unit = unitOf(recordFieldRow());
  const held = lengthOf(value, unit);
  if (cap === null || held <= cap) return null;
  return `record ${kind}: --${flag} is ${held} ${unit} and its cap is ${cap}, ${held - cap} over: core `
    + `screens every field of a record block at ${cap} (\`field-budget\`) and refuses the record whole. `
    + "Nothing was sent. Say less in it, or move what belongs elsewhere to the field that holds it — a "
    + "long account goes in a comment or an attachment the record cites.";
};

const nameOf = (per, got) => String(criterionNumber(got[per]) ?? got[per]);

/* In the order written, so each write is the typed command with blocks removed. A block over the
   cap by itself fits no write: it is set apart with the amount it is over by, and does not close
   the group around it, which would only owe one more write. */
const packed = (kind, blocks, stamp, cap) => {
  const groups = [];
  const alone = [];
  let open = [];
  for (const got of blocks) {
    const self = bodyLength(render(kind, [got], stamp));
    if (self > cap) {
      alone.push({ got, over: self - cap });
      continue;
    }
    if (open.length && bodyLength(render(kind, [...open, got], stamp)) > cap) {
      groups.push(open);
      open = [];
    }
    open.push(got);
  }
  if (open.length) groups.push(open);
  return { groups, alone };
};

const splitLines = (kind, blocks, stamp, { cap, uploads }) => {
  const per = SHAPES[kind].per;
  const { groups, alone } = packed(kind, blocks, stamp, cap);
  const names = (group) => group.map((got) => nameOf(per, got)).join(", ");
  const lines = [];
  if (groups.length) {
    /* Named as blocks and never as a flag to paste: a block carries its own values after its
       --criterion, and a line reading `--criterion 1, 2` retyped would be one value, not two. */
    lines.push(groups.length > 1
      ? `Split it into ${groups.length} writes, each this command keeping only the blocks on its line, whole:`
      : "The rest fit one write, this command keeping only these blocks, whole:");
    for (const group of groups) {
      lines.push(`  the --${per} blocks ${names(group)}  (${bodyLength(render(kind, group, stamp))} ${bodyUnit()})`);
    }
  }
  for (const { got, over } of alone) {
    lines.push(`--${per} ${nameOf(per, got)} is over the cap by itself, so no split carries it: `
      + `shorten its own values by ${over} and write it alone.`);
  }
  if (groups.length > 1 && uploads.length) {
    lines.push("A file goes up with the first of these writes that cites it. Every write after that "
      + "cites it by name, because sending the path again would collide with the name already there:",
    `  --evidence ${uploads.join(" --evidence ")}`);
  }
  return lines;
};

/** The comment the write posts, or a refusal of the one the tracker would refuse, naming the cap, the
 *  length, how much has to come off and, for a kind that opens a block per value, the writes it
 *  splits into. `uploads` are the files this write would send, each named as it would go up. */
export const renderedWithin = (kind, blocks, stamp, { reference, uploads }) => {
  const body = render(kind, blocks, stamp);
  const cap = bodyCap();
  const length = bodyLength(body);
  if (cap === null || length <= cap) return body;
  const opening = `record ${kind} on ${reference} would post a comment of ${length} ${bodyUnit()}, and the `
    + `tracker caps a comment at ${cap}. It refuses a longer one only after this write's uploads and `
    + `field writes have landed, and an upload cannot be deleted. Nothing was sent. ${length - cap} `
    + "has to come off.";
  const per = SHAPES[kind].per;
  const names = (uploads ?? []).map((one) => one.name);
  const more = per ? splitLines(kind, blocks, stamp, { cap, uploads: names }) : ["Shorten it by that much."];
  return refuse([opening, ...more].join("\n"));
};
