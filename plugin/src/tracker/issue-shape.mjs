/* What a filing has to carry before the flow can carry it: the kinds this CLI defines and the
   sections each one's body owes, stated once below, and the reading of a body against them. One
   module, because the verb that files an issue and the gate that refuses one through the tracker's
   own tool have to refuse the same body, and because a set of sections held apart from the reader of
   them is two places to correct. The tracker's half of the schema is read live from its own schema
   and copied nowhere. Why these kinds and why these sections: docs/cli/the-kinds.md;
   plugin/hooks/how/issue-shape.md. */
import { DEFAULT_OVERLAP_THRESHOLD, findOverlapsAgainst } from "../../hooks/vendor/text-overlap.js";
import { sentences } from "../checks/duplication.mjs";
import { COMPLEXITY_NAMES, FIX, MARK_LINE, complexityFor, belowTop, rungFrom } from "../ladder.mjs";
import { CODE_SPAN_NONEMPTY_PATTERN } from "../markdown.mjs";
import { MAX_LIMIT, distinctKeysIn, everyIssue, holdsTerm, listIssues, rowsOf, searchCapped, shortOf } from "./issues.mjs";
import { declaredFor } from "./rest.mjs";
import { KIND_ROUTE, priorityFor } from "./declared/value-sets.mjs";
import { DEFAULT_KIND, KIND_NAMES } from "./declared/kinds.mjs";
import { partsIn, prefixesOf } from "./filing/parts.mjs";
import { NO_LONGER_OWES } from "../flow/earned/park-status.mjs";

export { partsIn };

const CANDIDATES = 4;
const TOKENS = 3;
const SEARCHED = MAX_LIMIT;

const SUBSTANTIAL = 4;

const LINE = `and under it one line of ${SUBSTANTIAL} words or more`;

const section = ({ spoken = null, substantial = true, ...rest }) =>
  ({ ...rest, spoken, substantial, add: `## ${rest.title}` });

const OUTCOME = section({
  title: "Outcome",
  reads: "the outcome",
  bare: "outcome",
  wants: `a heading naming the outcome, ${LINE} saying what is true after the change`,
  heading: /\boutcome\b/iu,
});
const RULES = section({
  title: "Rules",
  reads: "rules, invariants or acceptance",
  bare: "rule",
  wants: `a heading of rules, invariants or acceptance, ${LINE}`,
  heading: /\b(?:rules?|invariants?|acceptance|behaviours?)\b/iu,
});
/* The one section a sentence may carry instead: refusing it would teach an empty heading. */
const SCOPE = section({
  title: "Out of scope",
  reads: "the out-of-scope",
  bare: "out-of-scope",
  wants: "an out-of-scope heading, or one line saying nothing is out of scope",
  heading: /\bout[\s-]of[\s-]scope\b/iu,
  spoken: /\bnothing\b[^.\n]{0,60}\bout[\s-]of[\s-]scope\b/iu,
  substantial: false,
});
const HAPPENED = section({
  title: "What happened",
  reads: "what happened",
  bare: "what-happened",
  wants: `a heading saying what happened, ${LINE} naming the failure a reader has to reproduce`,
  heading: /\bwhat happened\b|\bwhat went wrong\b|\bwhat broke\b/iu,
});
const CAUSE = section({
  title: "Why it happens",
  reads: "why it happens",
  bare: "cause",
  wants: `a heading naming the cause, ${LINE} giving the line, verb or clause the symptom comes from`
    + `, or saying none was found and what was looked at`,
  heading: /\bwhy (?:it|this) happens\b|\b(?:root )?causes?\b|\bwhere it comes from\b/iu,
});
const TODAY = section({
  title: "What happens today",
  reads: "what happens today",
  bare: "what-happens-today",
  wants: `a heading saying what happens today, ${LINE} describing the behaviour being replaced`,
  heading: /\btoday\b|\b(?:it|there) is now\b|\bit does now\b|\bcurrently\b/iu,
});
const WHERE = section({
  title: "Where",
  reads: "where",
  bare: "where",
  wants: "the file, the verb or the screen it happens on",
  heading: /\bwhere\b/iu,
});
const WHY = section({
  title: "Why",
  reads: "why",
  bare: "why",
  wants: "what makes it worth a round of the flow",
  heading: /\bwhy\b/iu,
});

/* Three measured off the bodies this backlog had written, and a fourth this CLI writes itself: a
   batch reading filed as one of the three reads as work somebody still has to do. A row rather than
   a synonym for the feature shape it copies, the value having to reach the field to be filtered.
   Keyed by the names plugin/src/tracker/declared/kinds.mjs holds, and read against them in both directions
   below, so a kind named there and shaped nowhere refuses at import rather than reading as no shape. */
const SHAPES = {
  bug: {
    is: "something that worked, or was meant to, and does not",
    needs: [HAPPENED, CAUSE, OUTCOME, RULES, SCOPE],
    says: [WHERE],
  },
  enhancement: {
    is: "something that works, and should work better",
    needs: [TODAY, OUTCOME, RULES, SCOPE],
    says: [WHY],
  },
  feature: {
    is: "something that is not there at all",
    needs: [OUTCOME, RULES, SCOPE],
    says: [WHY],
  },
  review: {
    is: "a reading of work already landed, whose outcome is findings landed or filed and a mark moved",
    needs: [OUTCOME, RULES, SCOPE],
    says: [WHY],
  },
};

/** The table the rest of this module reads, in the order the names are held: a name with no shape, or a shape with no name, is one list disagreeing with itself. */
export const kindsFrom = (names = KIND_NAMES, shapes = SHAPES) => {
  const unshaped = names.filter((name) => !Object.hasOwn(shapes, name));
  const unnamed = Object.keys(shapes).filter((name) => !names.includes(name));
  if (unshaped.length || unnamed.length) {
    throw new Error([
      "The kinds this CLI files and the sections each owes are one list, and they disagree.",
      unshaped.length ? `Named and shaped by nothing: ${unshaped.join(", ")}.` : "",
      unnamed.length ? `Shaped and named nowhere: ${unnamed.join(", ")}.` : "",
      "Set or drop that row in `SHAPES` in plugin/src/tracker/issue-shape.mjs;"
        + " the names are `KIND_NAMES` in plugin/src/tracker/declared/kinds.mjs.",
    ].filter(Boolean).join(" "));
  }
  return names.map((kind) => ({ kind, ...shapes[kind] }));
};

export const KINDS = kindsFrom();

export const shapeFor = (kind) => KINDS.find((one) => one.kind === (kind || DEFAULT_KIND)) ?? null;

/** Whether this kind's body says where its subject comes from, read off the table above and never named here: what the fold does with the answer, and why a kind without one lands nowhere, are docs/cli/the-fold.md's. */
export const owesCause = (kind) => Boolean(shapeFor(kind)?.needs.includes(CAUSE));

const listed = (names) => names.join(", ");
const titles = (sections) => sections.map((one) => one.title);

const VOWEL = /^[aeiou]/iu;
export const article = (word) => (VOWEL.test(word) ? "an" : "a");

const KIND_WANTS = `one of ${listed(KIND_NAMES)} — ${KIND_ROUTE}`;

/** A filing that named none at all: prose decides neither the sections nor the field, the same headings carrying a bug and a feature. */
export const kindNeeded = () =>
  `A filing needs --category. It decides which sections the body is read against and it is the`
  + ` tracker's own field for it, so a filing without one is read against a guess and`
  + ` stored against nothing.\nName one of ${listed(KIND_NAMES)} — ${KIND_ROUTE}. \`forge new -h\``
  + ` is the table of what each one's body owes.`;

/** The one writer, and nothing where nothing was named: a default reads later as one somebody chose. */
export const trackerFields = ({ category = null, complexity = null }) => ({
  ...(category ? { category } : {}),
  ...(complexity ? { complexity } : {}),
});

/** The reading with the set read, which is where both filing routes take it from: the declaration is
 *  named once, and neither route decides for itself what an empty set would mean. */
export const rankOf = async (given) => priorityFor(given, declaredFor("forge_issues", "priority"));

/** The rank the filed line names, against what the read-back found: `as given` says the row holds the
 *  rank the filer typed, so it is said only where the row was read holding it. */
export const rankSaid = (ranked, { rank = "unread", stored } = {}) => {
  if (rank === "held") return ranked.said;
  if (rank === "moved") return `priority ${stored}, where ${ranked.value} was asked`;
  return ranked.given ? `priority ${ranked.value}, asked and not read back` : ranked.said;
};

export const filedAs = (answer, said) => {
  const key = answer?.issueId ?? answer?.documentId ?? null;
  return key ? `${key} is filed, ${said}.` : `Filed, ${said}; the reply named no key to say it of.`;
};

const ROW = 15;
const kindRows = (one) => [
  `  ${one.kind.padEnd(ROW)}${one.is}`,
  `    required   ${listed(titles(one.needs))}`,
  `    nice       ${listed(titles(one.says))}`,
];

export const KINDS_HELP = [
  "The kinds, and the sections a body of each carries. A required section missing is refused with",
  "the section named; a nice-to-have one missing is said in a line and filed.",
  "",
  ...KINDS.flatMap(kindRows),
  "",
  "A heading is matched by family and not by that wording: `Business rules` is a rule section and",
  "`What it is now` is a today one. `forge new` refuses a filing that names no category. A filing",
  "whose `complexity` claims a rung below the top is read against no",
  "section and no category, and nothing is said of it — the value is no exemption from the flag.",
].join("\n");

/** One string, printed by both verbs that file, so the sentence a filer meets at the moment of filing is one sentence; `forge guide issue-flow learning` is the rule's home and this cites it. */
export const CAUSE_HELP = [
  `A ${KINDS[0].kind} names where the defect comes from — the line, verb or clause the symptom comes`,
  `from, or that none was found and what was looked at. That is the *${CAUSE.title}* section, and it`,
  "is what the neighbour block is measured on: a neighbour already naming that place takes",
  "`forge comment`, and the workaround the run paid goes there as the cost it was, not into a second",
  "issue. `forge guide issue-flow learning` is the whole of the rule.",
].join("\n");

/** One line or nothing: what the body was read as, and what it left out. Neither is a refusal. */
export const noticeFor = ({ kind, named, left }) => {
  if (named && !left.length) return null;
  const head = named
    ? `Read as ${article(kind)} ${kind}.`
    : `Read as ${article(DEFAULT_KIND)} ${DEFAULT_KIND}, the kind a filing naming none is read as.`;
  const rest = left.length
    ? ` It leaves out ${listed(titles(left))}, nice to have on ${article(kind)} ${kind}`
      + " and refused on nothing."
    : "";
  return `${head}${rest}`;
};

/** The keys a body names that `--with` did not relate, each offered as the edge write that still
 *  exists once the create has landed, since `--with` belongs to the create (ISS-571). `filed` is the
 *  new issue's key; `elsewhere` the project it landed on where that is not the caller's, whose
 *  edges are written only from a checkout of their own project. */
export const keysOffered = (keys, held = [], { filed = null, elsewhere = null } = {}) => {
  const taken = new Set(held.map((one) => String(one).toUpperCase()));
  const left = (keys ?? []).filter((one) => !taken.has(one));
  if (!left.length) return null;
  const where = elsewhere ? ` from a checkout of ${elsewhere}, the project it landed on` : "";
  return [`This body names ${listed(left)}, and nothing related them: nothing is written from a body`
    + " on its own, a key being as often a sentence's reason as it is work this filing relates to."
    + ` Each it does relate to is one call${where}:`,
  ...left.map((one) => `  forge issue ${filed ?? "<the filed key>"} --relates ${one}`)].join("\n");
};

export const openTitles = (rows) =>
  rows.filter((one) => !NO_LONGER_OWES.includes(one.status)).map((one) => ({
    issueId: one.issueId ?? "",
    documentId: one.documentId ?? null,
    title: String(one.title ?? "").trim(),
  }));

const HEADING = /^(#{1,6})[ \t]+(.*)$/gmu;

/* A body's own title line is the parent of its sections and never one of them, and it is passed
   beside the body anyway. Read as a section it let any title answer for the section named after the
   same word (ISS-633). What tells a title from a section is being the first heading and shallower
   than every other one: sections of a level with subsections under them are still sections. */
const sectionsOf = (body) => {
  const found = [...String(body).matchAll(HEADING)];
  const titled = found.length > 1 && found[0][1].length === 1
    && found.slice(1).every((one) => one[1].length > 1);
  return titled ? found.slice(1) : found;
};

const headingsOf = (body) => sectionsOf(body).map((one) => one[2].trim());

/* To the next heading of any depth: a section name with nothing under it is no section. */
const sectionIn = (body, wanted) => {
  const found = sectionsOf(body).find((one) => wanted.test(one[2]));
  if (!found) return null;
  const from = found.index + found[0].length;
  const rest = String(body).slice(from);
  const next = /^#{1,6}[ \t]+/mu.exec(rest);
  return { heading: found[2].trim(), under: next ? rest.slice(0, next.index) : rest };
};

const sectionUnder = (body, wanted) => sectionIn(body, wanted)?.under ?? null;

const hasLine = (text) =>
  String(text ?? "").split("\n").some((line) => line.replace(/^[-*\d.\s]+/u, "").trim().split(/\s+/u).length >= SUBSTANTIAL);

const CODE_SPAN = new RegExp(CODE_SPAN_NONEMPTY_PATTERN, "gu");
/* Not the writer's word: a code span in prose names this CLI by its name alone, and one opening with a path names a file, which the identifier branch below keeps whole. */
const VERB_SPAN = /^forge[ \t]+[a-z][\w-]*/u;
const IDENTIFIER = /[_./]|^--/u;

/** A code span with no space in it, or one opening with this CLI's own name: a bare English word
 *  names nothing and a search on one answers with the backlog. */
export const tokensNamed = (body, most = TOKENS) => {
  const found = [];
  for (const [, span] of String(body).matchAll(CODE_SPAN)) {
    const one = span.trim();
    const named = VERB_SPAN.exec(one)?.[0] ?? (/\s/u.test(one) || !IDENTIFIER.test(one) ? null : one);
    if (named && !found.includes(named)) found.push(named);
  }
  return found.slice(0, most);
};

/* The two queries the memory search is asked, off the same scan as the shape, and how much of a
   section seeds the semantic one. Both: docs/cli/beside.md; the fold they feed: docs/cli/the-fold.md. */
const SEED = 1000;

/** The cause first and *Where* second: a symptom shows in one place and comes from another, and it is the cause a second report shares. A body naming no cause is measured where it always was. */
export const placeIn = (body) => {
  const cause = sectionUnder(body, CAUSE.heading);
  const where = sectionUnder(body, WHERE.heading);
  return tokensNamed(cause ?? "", 1)[0] ?? tokensNamed(where ?? "", 1)[0]
    ?? tokensNamed(body, 1)[0] ?? null;
};

export const originIn = (body) =>
  [sectionUnder(body, CAUSE.heading), sectionUnder(body, WHERE.heading)].filter(Boolean).join("\n");

export const seedFor = ({ title, body, kind = null }) => {
  const text = String(body ?? "").replace(MARK_LINE, "");
  const under = shapeFor(kind)?.needs.map((one) => sectionUnder(text, one.heading))
    .find((one) => one?.trim());
  return `${String(title ?? "").trim()}\n\n${(under ?? text).trim().slice(0, SEED)}`.trim();
};

const MODAL = /\b(?:should|must|shall|needs? to|ought to)\b/iu;
const JOIN = " and ";
const SENTENCE = /[^.!?\n]+[.!?]/gu;
const firstSpan = (text) => [...text.matchAll(CODE_SPAN)].map((one) => one[1].trim())[0] ?? null;

/** An `and` with a claim on either side, each naming a different thing. Two claims about one token
 *  are one change described twice, and without that second name a lexical read cannot tell two
 *  clauses of one outcome from two outcomes. */
export const twoChangesIn = (body) => {
  for (const [sentence] of String(body).matchAll(SENTENCE)) {
    for (let at = sentence.indexOf(JOIN); at >= 0; at = sentence.indexOf(JOIN, at + 1)) {
      const left = sentence.slice(0, at);
      const right = sentence.slice(at + JOIN.length);
      const [one, two] = [firstSpan(left), firstSpan(right)];
      if (MODAL.test(left) && MODAL.test(right) && one && two && one !== two) {
        return { sentence: sentence.trim(), named: [one, two] };
      }
    }
  }
  return null;
};

const TITLE_WORD = /[A-Za-z][A-Za-z'-]*/gu;
/* A path has a slash. A bare `name.ext` is as often a library (highlight.js, node.js) as a file, so it is not refused (ISS-1700). */
const PATH_IN_TITLE = /[\w.@-]*\/[\w./-]+/u;
const WORK_VERB = new Set(
  ("fix fixes fixed update updates updated add adds added remove removes removed delete deletes "
    + "change changes changed rename renames move moves refactor refactors replace replaces improve "
    + "improves tweak tweaks correct corrects handle handles support supports implement implements "
    + "make makes makeover do does drop drops restore restores split splits extend extends").split(" "),
);
const CARRIER = new Set("a an the to for of in on at and or it its this that".split(" "));

const need = (read, wants, clear) => ({ read, wants, clear });
/* The shape is the tracker's own tool description: a description is a requirements contract. Its
   writing-an-issue guide states an older six-block form, which `forge guide` no longer serves, so
   no line below sends a reader to a guide — what to add is the way out. */
const RESEND = "and re-send the same command";
const RETITLE = '--title "<what is true after the change>"';

const titleGaps = (title) => {
  const words = String(title).match(TITLE_WORD) ?? [];
  const out = [];
  if (words.length < 2) {
    out.push(need(`the title \`${title}\``, "a sentence saying the behaviour after the change, not one word", RETITLE));
  } else if (words.every((one) => CARRIER.has(one.toLowerCase()) || WORK_VERB.has(one.toLowerCase()))) {
    out.push(need(`the title \`${title}\``, "what is true after the change, which a work verb alone never says", RETITLE));
  }
  if (PATH_IN_TITLE.test(String(title))) {
    out.push(need(`a file path in the title \`${title}\``, "the behaviour, and the path in the body where a reader can act on it", RETITLE));
  }
  return out;
};

const namesKind = (kind) => kind !== null && kind !== undefined;

/* Whether the section is there, and the heading and text of it for the lines that say what was read. */
const held = (text, section) => {
  const found = sectionIn(text, section.heading);
  const spoken = section.spoken?.test(text) ?? false;
  const ok = spoken || (section.substantial ? hasLine(found?.under) : Boolean(found?.under?.trim()));
  return { under: found?.under ?? null, heading: found?.heading ?? null, ok };
};

const readFor = (section, { under, heading }, among) => {
  if (under !== null) {
    const floor = section.substantial ? ` of ${SUBSTANTIAL} words or more` : "";
    return `${article(section.bare)} ${section.bare} heading \`${heading}\` with nothing under it${floor}`;
  }
  const spoken = section.spoken ? ", and no line saying there is none" : "";
  return `no heading naming ${section.reads}, ${among}${spoken}`;
};

/* The heading quoted is the one read: `sectionIn` takes the first of a family, so a second added below it would leave the thin one answering. */
const clearFor = (section, { under, heading }) => {
  if (under === null) return `add \`${section.add}\` ${RESEND}`;
  const floor = section.substantial ? `one line of ${SUBSTANTIAL} words or more` : "one line";
  return `write ${floor} under the heading \`${heading}\` already there ${RESEND}`;
};

const sectionGaps = (text, shape, among) =>
  shape.needs.flatMap((section) => {
    const found = held(text, section);
    return found.ok ? [] : [need(
      readFor(section, found, among),
      `${section.wants}, required of ${article(shape.kind)} ${shape.kind}`,
      clearFor(section, found),
    )];
  });

/** What a filing asks the backlog with: the place its body names, and the words it is found by. */
export const asksOf = ({ title, body, kind = null }) => {
  const text = String(body ?? "");
  return { place: placeIn(text), seed: seedFor({ title, body: text, kind }) };
};

/** Every gap the body decides with no tracker read, and the one line a shortfall no gap refuses
 *  earns. `fix` is returned rather than refused: what clears it is the route the caller named.
 *  `everySection` is for a filing with no such route and no light path — docs/cli/feedback.md;
 *  `prefixes` the ones the project's keys are spelled in, beside the legacy one. */
export const shapeOf = ({ title, body, kind = null, complexity = null },
  { everySection = false, prefixes = [] } = {}) => {
  const text = String(body ?? "");
  const written = text.replace(MARK_LINE, "").trim();
  /* The keys apart from `asksOf`: ranking a head reads the place and the seed, never these. */
  const asks = { ...asksOf({ title, body: text, kind }), keys: distinctKeysIn(text) };
  if (!written) {
    return { ...asks, gaps: [need(`${text.length} character(s) of body and no text in them`, "the issue itself: "
      + "what is true after the change, the rule that says so, and what is out of scope",
      "write the body to a file and name it, or pipe it in")], fix: false, tokens: [], said: null };
  }
  const gaps = titleGaps(title ?? "");
  const split = twoChangesIn(text) ?? null;
  const parts = partsIn(text, prefixes);
  if (split) {
    gaps.push(need(
      `one sentence asking for two changes — "${split.sentence}"`,
      `one change per issue: a sibling for ${split.named.join(" and ")}, each body naming the others`,
      "file each of them on its own, one `forge new` per change",
    ));
  }
  if (parts) {
    const related = parts.keys.join(",");
    gaps.push(need(`a line naming ${parts.keys.join(" and ")} as this issue's parts`,
      "the parts themselves as issues, held on an edge rather than claimed in this body's prose",
      `take the claim off the line and re-send with \`--with ${related}\`, which relates them in the same create; `
      + `a line only citing them clears by rewording it so \`${parts.phrase}\` no longer leads into the keys`));
  }
  const tokens = tokensNamed(text);
  /* Before the complexity, which exempts the sections and not the set: a category nobody has decided
     the sections of is not made one by the filing calling itself small. Presence, never truth — a
     payload may carry the field as `""`, which is a value nobody defined and not an absence. */
  if (namesKind(kind) && !KIND_NAMES.includes(kind)) {
    gaps.push(need(`a kind of \`${kind}\`, which this CLI does not define`, KIND_WANTS,
      `set the kind to one of ${KIND_NAMES.join(", ")} ${RESEND}`));
    return { ...asks, gaps, fix: false, tokens, said: null };
  }
  if (!everySection) {
    if (belowTop(rungFrom(complexity))) return { ...asks, gaps, fix: false, tokens, said: null };
    if (tokens.length && !held(text, SCOPE).ok && !sectionUnder(text, RULES.heading)) {
      return { ...asks, gaps, fix: true, tokens, said: null };
    }
  }
  const shape = shapeFor(kind);
  const headings = headingsOf(text);
  const among = headings.length
    ? `among ${headings.map((one) => `\`${one}\``).join(", ")}`
    : "and the body has no heading at all";
  gaps.push(...sectionGaps(text, shape, among));
  const left = shape.says.filter((section) => !held(text, section).ok);
  return { ...asks, gaps, fix: false, tokens,
    said: noticeFor({ kind: shape.kind, named: namesKind(kind), left }) };
};

/** The shape against the project a page of its rows was read from: those rows' keys name the
 *  prefixes a parts claim is read under. Both doors a filing reaches go through this. */
export const shapeAgainst = (filing, page, options = {}) =>
  shapeOf(filing, { ...options, prefixes: prefixesOf(page?.read?.rows) });

/** Every issue still open to work, by title: the projection carries no description, so a title is
 *  all a duplicate is measured on. `read` travels with them — a reading that fell short changes what
 *  a silent answer means. */
export const liveTitles = async () => {
  const read = await everyIssue();
  return { live: openTitles(read.rows), read };
};

/** At the threshold this repository's own documents are held to, so one measure covers both. */
export const duplicateOf = ({ title, body }, live, threshold = DEFAULT_OVERLAP_THRESHOLD) => {
  const theirs = live.filter((one) => one.title).map((one) => [one.issueId, one.title]);
  const mine = [["the title", String(title ?? "")], ...sentences(String(body ?? "")).map((one, at) => [`sentence ${at + 1}`, one])];
  const [worst] = findOverlapsAgainst(mine, theirs, { threshold });
  return worst ? { score: worst[0], where: worst[1][0], key: worst[2][0], title: worst[2][1] } : null;
};

/* One page at the route's own cap, so the bound is a count of rows; and neither a failure nor rows
   left unserved reads as a backlog holding nothing like this, which `whole` tells apart (ISS-565).
   Read through the projection that keeps `matchedFields`, because core's search answers the find
   door's issue filter, whose hits by meaning name the token nowhere (forge ISS-1256), and a page the
   door's cap filled is no proof that nothing else names it. */
const searched = async (token, most = CANDIDATES) => {
  const filters = { search: token };
  const payload = await listIssues(filters, MAX_LIMIT, { action: "citing" });
  return {
    open: openTitles(rowsOf(payload).filter(holdsTerm)).slice(0, most),
    whole: payload?.hasMore === false && !searchCapped(filters, payload),
  };
};

/* Reached only past the walk's ceiling, where a name is the one axis left. The pages ride back beside the issues: the route block below needs the first token's page, and asking again is a second two-hundred-row read of an answer this call already holds. */
const alsoNamed = async (tokens, live) => {
  const pages = await Promise.all(tokens.map((one) => searched(one, SEARCHED)));
  const held = new Set(live.map((one) => one.issueId));
  const named = [];
  for (const one of pages.flatMap((page) => page.open)) {
    if (held.has(one.issueId)) continue;
    held.add(one.issueId);
    named.push(one);
  }
  return { named, pages };
};

/* The value a filing takes to reach the light path, read off the ladder rather than spelt here. */
const LIGHT = complexityFor(FIX);

const unread = (token) =>
  `Whether an open issue names ${token} is unread: the search for it did not come back whole, so no `
  + `candidate here is this reading's silence rather than the backlog's. \`forge issue `
  + `--search ${token}\` finishes it; --complexity ${LIGHT} is the route either way.`;

const fixRoutes = (tokens, { open, whole }) => [
  `  forge comment ISS-nn <body>   post this body there and file nothing; it needs no --category,`,
  `                  a comment being read against no shape, and renews a lease only where it is yours`,
  `  --with ISS-nn   file it and relate it, so one branch, one review and one release carry both`,
  `  --complexity ${COMPLEXITY_NAMES.join("|")}`,
  `                  the tracker's own value: the two claiming a rung below the top carry it on the light path`,
  "Whichever of those you take, an open issue that both reads like this filing and names the place its",
  "cause names takes it as a finding rather than a second issue; `--new` declines that.",
  open.length
    ? `Naming ${tokens[0]}, still open: ${open.map((one) => `${one.issueId} ${one.title}`).join("; ")}`
    : whole
      ? `No open issue names ${tokens[0]}, so --complexity ${LIGHT} is the route unless you know one.`
      : unread(tokens[0]),
].join("\n");

const rendered = (gaps) =>
  gaps.map((one) => `- read: ${one.read}\n  wants: ${one.wants}\n  clear: ${one.clear}`).join("\n");

const SHAPE_HEAD = "Hold — run the command each line below names under `clear:`, then re-send.\n\n"
  + "This files an issue the flow cannot carry. Each line is what was read and what the shape wants.";

export const shapeRefusal = ({ gaps }) =>
  (gaps.length ? [SHAPE_HEAD, rendered(gaps)].join("\n\n") : null);

/* Which of the three refusals this is, as its gate names it: the first line it lists, the duplicate
   being put ahead of the gaps, or the route where nothing else refused. */
const causeOf = (duplicate, gaps) => {
  if (duplicate) return "duplicate-filing";
  return gaps.length ? "filing-shape" : "filing-route";
};

/** Why a filing is refused, as the parts a caller branches on beside the text a person reads: the
 *  key it duplicates, whether the shape refused the body, whether a route is owed, and the `cause` a
 *  gate names the refusal by. `fresh` is `--new`, and `declined` the duplicate it waved through,
 *  with `text` null where nothing else refused. Reading any
 *  of those off the text is matching a paragraph written for somebody else. The read is handed in
 *  rather than taken: a body scanned twice for one filing is the reading done twice, and this asks
 *  the tracker what else is open where the `shapeOf` line owes no such read. `routed` is a route the
 *  command named and the body cannot show, `page` a projection already fetched. */
export const filingRefusal = async (filing, { gaps, fix, tokens },
  { routed = false, page = null, fresh = false } = {}) => {
  const owesRoute = fix && !routed;
  const { live, read } = page ?? await liveTitles();
  /* Searched only where the walk fell short: a whole reading already holds every open issue. */
  const said = shortOf(read, "the set the duplicate check read");
  const found = said ? await alsoNamed(tokens, live) : null;
  const wider = found ? [...live, ...found.named] : live;
  if (said) {
    console.error(`${said}\nPast that ceiling the measure is what a search for `
      + `${tokens.join(", ") || "nothing"} returned, and a duplicate sharing no such name is not `
      + "measured.");
  }
  const same = duplicateOf(filing, wider);
  /* `--new` is the filer's word that this is an issue of its own, and a split's sibling reads like
     its parent by construction; so it declines this line and no other, and a hold a reworded title
     alone clears is gone (ISS-2527). */
  const declined = fresh ? same : null;
  const out = [...gaps];
  if (same && !fresh) {
    out.unshift(need(
      `${same.where} of this filing, against ${same.key} \`${same.title}\`, overlapping at ${same.score.toFixed(2)}`,
      "one issue per problem",
      `forge comment ${same.key} <body> --title "<title>"; or, for a split of its own, the same `
        + `forge new with --with ${same.key} --new`,
    ));
  }
  if (!out.length && !owesRoute) return declined ? { text: null, duplicate: null, shaped: false, declined } : null;
  const held = found?.pages[0];
  const routes = owesRoute
    ? fixRoutes(tokens, held
      ? { open: held.open.slice(0, CANDIDATES), whole: held.whole }
      : await searched(tokens[0]))
    : null;
  const head = owesRoute && !out.length
    ? "Hold — name one of the routes below, then re-send.\n\n"
      + `This body names ${tokens[0]}, carries no rule or invariant and no out-of-scope, and reads as a `
      + "fix: filed as a feature the flow costs a confirmation, a decision, a plan, criteria, a "
      + "review, a verdict per criterion, a verification, a release note and eight transitions, and the mark "
      + "is what drops the decision, the plan and the note."
    : SHAPE_HEAD;
  const duplicate = declined ? null : same?.key ?? null;
  return {
    text: [head, out.length ? rendered(out) : null, routes].filter(Boolean).join("\n\n"),
    duplicate,
    shaped: gaps.length > 0,
    declined,
    cause: causeOf(duplicate, gaps),
  };
};

