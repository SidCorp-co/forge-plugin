/* The one route from a body to an issue: every verb that files calls it, and what stays a route's
   is its flags and the lines it prints. Nothing here prints and nothing here exits: docs/cli/filing.md. */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { foldFiling, neighboursOf } from "./neighbours.mjs";
import { settledOf } from "./settled.mjs";
import { filingRefusal, liveTitles, rankOf, shapeAgainst, shapeOf, shapeRefusal, trackerFields }
  from "../issue-shape.mjs";
import { write } from "../rest.mjs";
import { notAReference } from "../issues.mjs";
import { pluginDefectHold } from "./plugin-defect.mjs";

const withSections = (body, sections) => {
  const written = String(body ?? "").replace(/\s*$/u, "");
  const filled = sections.map((one) => String(one).replace(/\s*$/u, "")).filter(Boolean);
  return filled.length ? `${written}\n\n${filled.join("\n\n")}\n` : written;
};

/** Why a filing did not become an issue, as a value a caller branches on rather than text it
 *  matches: `collided` is the key it duplicates, `mine` a body no backlog would take. */
const refusalOf = (refused) => {
  if (!refused) return null;
  const { text, duplicate = null, shaped = true } = typeof refused === "string" ? { text: refused } : refused;
  return { text, collided: duplicate, mine: !duplicate && shaped };
};

/** The rank, for a route wanting it before it reads a body: refused after, an invalid one has
 *  already consumed a stdin nothing can send twice. */
export const rankFor = async (priority) => {
  const ranked = await rankOf(priority);
  return ranked.refusal ? { refusal: refusalOf(ranked.refusal) } : { ranked };
};

export const bodyOf = ({ title, body, kind = null, sections = [], complexity = undefined, everySection = false }) => {
  const description = withSections(body, sections);
  const shape = shapeOf({ title, body: description, kind, complexity }, { everySection });
  return { description, shape, refusal: refusalOf(shapeRefusal(shape)) };
};

const RELATIONS_MAX = 20;

const UNTRANSLATED = "> Untranslated: the Vietnamese gateway was down when this was filed, so the English source stands as a draft until it is written.";

const draftedInEnglish = (kept) => (data, outage) => {
  const room = mkdtempSync(join(tmpdir(), "forge-untranslated-"));
  const file = join(room, "description.en.md");
  writeFileSync(file, data.description ?? "");
  kept.value = { file, said: outage.message };
  return { ...data, status: "draft", description: `${UNTRANSLATED}\n\n${data.description ?? ""}` };
};

/** An edge asked for and not carried, absent in silence, reads as one nobody wanted; so say it. */
export const edgesLeft = ({ unknown = [], dropped = 0 } = {}) => [
  dropped ? `${dropped} over the ${RELATIONS_MAX} one create carries` : null,
  unknown.length ? `${unknown.join(", ")} names no issue on this project` : null,
].filter(Boolean).join("; ") || null;

/** `--with`, read the same way by both verbs: a list, refused empty and refused above what one
 *  create carries, so no key a call named is written and no key it named is dropped. */
export const keysFrom = (given) => {
  if (given === undefined) return { keys: [] };
  const keys = String(given).split(",").map((one) => one.trim()).filter(Boolean);
  if (!keys.length) {
    return { keys, refusal: "--with takes an issue key, or several separated by commas, and this "
      + "named none: --with ISS-45 or --with ISS-45,ISS-46." };
  }
  const wrong = keys.map((one) => notAReference(one)).find(Boolean);
  if (wrong) return { keys, refusal: wrong };
  if (keys.length > RELATIONS_MAX) {
    return { keys, refusal: `--with names ${keys.length} issues and one create carries `
      + `${RELATIONS_MAX} relations. Name ${RELATIONS_MAX} or fewer here; the same field is written `
      + "by an update, so the rest go on in a second write once this filing has a key." };
  }
  return { keys };
};

/** Edges from keys, against every row of the reading already made — a batch reading's issues are
 *  closed by the time it files. A key it does not hold comes back unresolved rather than guessed. */
const relatedTo = (keys, rows) => {
  const held = new Map(rows
    .filter((one) => one?.documentId && one?.issueId)
    .map((one) => [String(one.issueId).toUpperCase(), one.documentId]));
  const wanted = [...new Set(keys.map((one) => String(one).toUpperCase()))];
  return {
    relations: wanted.filter((one) => held.has(one))
      .map((one) => ({ kind: "relates", blocksId: held.get(one) })),
    unknown: wanted.filter((one) => !held.has(one)),
  };
};

const readFiling = async (filing, read, shape, { routed = false, fresh = false, duplicates = true } = {}) => {
  const refused = duplicates
    ? await filingRefusal(filing, shape, { routed, page: read, fresh })
    : shapeRefusal(shape);
  const declined = refused?.declined ?? null;
  if (refused && (typeof refused === "string" || refused.text)) {
    return { refusal: refusalOf(refused), shape, beside: null, declined };
  }
  return { refusal: null, shape, beside: await neighboursOf(shape, read.live, settledOf(read.read?.rows)), declined };
};

/** One filing, from what a route knows to an issue or a reason there is none. `routed` rides another
 *  issue's branch and owes no fold, `fresh` is `--new` declining one and the duplicate hold, `everySection` is a route with
 *  no lighter path, `duplicates` off the finder's route, where a refusal loses the finding.
 *  `page`, `ranked` and `read` are the projection, the rank and `bodyOf`'s answer, for a caller that already holds them.
 *  `relations` are edges the caller resolved itself and `relateKeys` ones this resolves softly, and `onBeside` is the caller's own printer, handed the neighbours before the fold acts on them. */
export const fileIssue = async ({
  title,
  body,
  kind = null,
  priority = undefined,
  sections = [],
  complexity = undefined,
  routed = false,
  fresh = false,
  everySection = false,
  duplicates = true,
  relations = null,
  relateKeys = [],
  fields = {},
  page = null,
  ranked: asked = null,
  read = null,
  soft = false,
  onBeside = null,
  module = null,
}) => {
  const ranked = asked ?? await rankOf(priority);
  if (ranked.refusal) return { refusal: refusalOf(ranked.refusal), description: null, shape: null };
  const { description, shape: known } = read ?? bodyOf({ title, body, kind, sections, complexity, everySection });
  /* The hold reads where this call is aimed: the verb carrying a plugin defect aims at the plugin's backlog before it files, and holding that one would lose the finding. */
  const held = pluginDefectHold(description);
  if (held) return { refusal: refusalOf(held), description, shape: known };
  const seen = page ?? await liveTitles();
  /* Once the rows are in, which `shapeAgainst` reads. */
  const shaped = shapeAgainst({ title, body: description, kind, complexity }, seen, { everySection });
  const { refusal, shape, beside, declined } = await readFiling({ title, body: description, kind }, seen, shaped,
    { routed, fresh, duplicates });
  if (refusal) return { refusal, description, shape };
  const { joined, answer: comment } =
    await foldFiling(beside, { title, body: description, kind, routed, fresh, declined, soft, onBeside });
  if (joined) return { refusal: null, description, shape, joined, answer: comment, ranked };
  const found = relateKeys.length ? relatedTo(relateKeys, seen.read.rows) : { relations: [], unknown: [] };
  const wanted = [...(relations ?? []), ...found.relations];
  const edges = wanted.slice(0, RELATIONS_MAX);
  const related = { unknown: found.unknown, dropped: wanted.length - edges.length };
  /* After `fields`: a route's flag naming a field decided here may not overwrite it. */
  const data = {
    title,
    description,
    status: "open",
    ...fields,
    priority: ranked.value,
    ...trackerFields({ category: kind, complexity }),
    ...(edges.length ? { relations: edges } : {}),
    ...(module ? { labels: [{ labelId: module.id, isPrimary: true }] } : {}),
  };
  const untranslated = { value: null };
  let sent = data;
  const answer = await write("forge_issues", { action: "create", data }, (went) => { sent = went; }, soft,
    { whenDown: draftedInEnglish(untranslated) });
  /* `sent` is the payload as it went, which is what a read-back compares the stored row against. */
  return { refusal: null, description, shape, joined: null, answer, ranked, related, sent, untranslated: untranslated.value };
};
