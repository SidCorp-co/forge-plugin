/* What a skill reads on a minority of its invocations is served from the running copy rather than
   loaded with the session: a long method as a body plus references, a short one as references alone
   beside an inline SKILL.md. The directory and the decision: docs/cli/the-guides.md, and why the
   flow is a segment of the path rather than a fence inside a file: docs/cli/the-flow-axis.md. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { didYouMean } from "../suggest.mjs";
import { SKILLS_WITHIN, shippedSkills } from "../resolve/visibility.mjs";
import { conditionsAt } from "./conditions.mjs";
import { CONFIGURABLE, configureSaid, unconfiguredTool } from "../tools/services/tool-config.mjs";
import { roundLines, rungRefusal, rungServed } from "./rounds.mjs";
import {
  SLUG as CONTRACT_SLUG, contractKeys, contractRoot, joinedParts, partEntriesIn, partNamesIn, partSetProblems,
  subdirectoriesIn,
} from "./contract.mjs";
import { DEFAULT, flowPinned, flowRefusal, servedFor } from "./flow.mjs";
import { openersOf, phasesOf, render } from "./render.mjs";
import { PLUGIN_ROOT } from "../tools/plugin-copy.mjs";

const WITHIN = join("guides", "skills");
export const GUIDE = "guide";
const REFERENCES = "references";

const namesIn = (dir) => (existsSync(dir)
  ? readdirSync(dir).filter((one) => one.endsWith(".md")).map((one) => one.slice(0, -3)).sort()
  : []);

export const skillGuidesRoot = (root = PLUGIN_ROOT) => join(root, WITHIN);

/** Where one flow's whole text for one skill sits: the flow is a segment, so `ls` is what that flow serves and nothing resolves through another. */
export const skillFlowDir = (slug, root = PLUGIN_ROOT, flow = flowPinned().value) =>
  join(skillGuidesRoot(root), slug, flow);

export const referencesOf = (slug, root = PLUGIN_ROOT, flow = flowPinned().value) =>
  namesIn(join(skillFlowDir(slug, root, flow), REFERENCES));

export const guideParts = (slug, root = PLUGIN_ROOT, flow = flowPinned().value) =>
  partEntriesIn(join(skillFlowDir(slug, root, flow), GUIDE));

/** The method as one text, joined from the flow's own parts in their own order, or null where this flow serves none for that skill. */
export const servedBody = (slug, root = PLUGIN_ROOT, flow = flowPinned().value) => {
  const parts = guideParts(slug, root, flow);
  return parts === null ? null : joinedParts(parts);
};

/** Whether the flow serves a method body for the skill, answered from the part names without reading a part. */
export const hasBody = (slug, root = PLUGIN_ROOT, flow = flowPinned().value) =>
  partNamesIn(join(skillFlowDir(slug, root, flow), GUIDE)) !== null;

/** A method part answers to the contract's own one-heading rule, so a phase this copy lost its heading for is named rather than served under the phase above it. A caller that already read the parts hands them in. */
export const bodyProblems = (slug, root = PLUGIN_ROOT, flow = flowPinned().value, parts = guideParts(slug, root, flow)) =>
  partSetProblems(join(skillFlowDir(slug, root, flow), GUIDE), parts ?? []);

/* What one skill holds under the flow, read once and handed to both the listing's filter and its row. */
const holdingOf = (slug, root, flow) => ({ body: hasBody(slug, root, flow), references: referencesOf(slug, root, flow) });

/* Read off the directories, for the flow served. Where the keys name a flow this copy cannot serve every slug is offered anyway, because a slug this listing drops is one `forge guide` looks for among the tracker's guides instead and answers *no guide named that*. */
const offeredSkills = (root, flow) => {
  const refused = flowRefusal() !== null;
  return subdirectoriesIn(skillGuidesRoot(root)).sort()
    .map((slug) => ({ slug, holding: refused ? null : holdingOf(slug, root, flow) }))
    .filter(({ holding }) => refused || holding.body || holding.references.length > 0);
};

export const skillGuideSlugs = (root = PLUGIN_ROOT, flow = flowPinned().value) =>
  offeredSkills(root, flow).map(({ slug }) => slug);

const sizeOf = (path) => (existsSync(path) ? statSync(path).size : 0);

const INLINE = (slug) => `The ${slug} skill's method is the tracker's guide, which this plugin ships no copy of; this copy serves its references.`;

/** The line `forge guide` prints for a skill: what it is, and the command that reads it. */
export const skillListingRow = (slug, root = PLUGIN_ROOT, holding = null) => {
  const refused = flowRefusal();
  if (refused) return `${slug}\n  ${refused}`;
  const { body, references } = holding ?? holdingOf(slug, root, flowPinned().value);
  const count = `${references.length} reference(s)`;
  if (!body) {
    return `${slug}\n  the ${slug} skill's references, this copy's own: \`forge guide ${slug} <reference>\` prints one of its ${count}`;
  }
  return `${slug}\n  the ${slug} skill's method, this copy's own:`
    + ` \`forge guide ${slug}\` prints it, and \`forge guide ${slug} <reference>\` one of its ${count}`;
};

/** Every skill the listing offers with its row, each built from the one reading that decided it is offered. */
export const skillGuideRows = (root = PLUGIN_ROOT, flow = flowPinned().value) =>
  offeredSkills(root, flow).map(({ slug, holding }) => ({ slug, row: skillListingRow(slug, root, holding) }));

/* What is left of a reference is what decides, not what it is called and not that it names a tool: a
   text with one fenced paragraph still has the rest to serve, and a text that renders to nothing is
   the empty reference this change exists to stop offering. A marked-wrong text is not this — it is a
   refusal of its own, and answering it here would report a fence somebody mistyped as a credential
   somebody never saved. Named directly it is refused with what configures the tool, because unlike a
   verb a reference has no call of its own left to give that sentence. */
const toolFencing = (dir, part, rung) => {
  const path = join(dir, REFERENCES, `${part}.md`);
  if (!existsSync(path)) return null;
  const held = read(path);
  const { text: left, problems } = render(held, conditionsAt(rungServed(rung)));
  if (problems.length || left.trim()) return null;
  const opened = openersOf(held);
  return CONFIGURABLE.find((verb) => opened.includes(`tool.${verb}`) && unconfiguredTool(verb)) ?? null;
};

const offeredIn = (dir, rung) =>
  namesIn(join(dir, REFERENCES)).filter((one) => toolFencing(dir, one, rung) === null);

const referenceLines = (slug, dir, rung) => {
  const names = offeredIn(dir, rung);
  if (!names.length) return [];
  const width = names.reduce((wide, one) => Math.max(wide, one.length), 0);
  return ["", `References, each \`forge guide ${slug} <reference>\`:`, ...names.map((one) =>
    `  ${one.padEnd(width)}  ${String(sizeOf(join(dir, REFERENCES, `${one}.md`))).padStart(6)}`)];
};

export const sectionLines = (slug, root = PLUGIN_ROOT, flow = flowPinned().value) =>
  referenceLines(slug, skillFlowDir(slug, root, flow), null);

const read = (path) => readFileSync(path, "utf8").replace(/\s+$/u, "");

const served = (slug, text, tail, rung) => {
  const { text: out, problems } = render(text, conditionsAt(rungServed(rung)));
  if (problems.length) return { refusal: `${slug}'s served text is marked wrong — ${problems[0]}` };
  return { lines: [out, ...tail] };
};

/** The answer shape `contractAnswer` gives, for one skill: the body, one reference, one numbered
 *  phase of the method, or a refusal. Every answer ends by naming the flow it was rendered for. */
export const skillGuideAnswer = (slug, root = PLUGIN_ROOT, flow = flowPinned().value) => ({ part = null, tracker = false, extra = [], rung = null } = {}) => {
  if (tracker) {
    return { refusal: part
      ? `\`${part}\` is a section of ${slug} this plugin holds, and the tracker serves none:`
        + ` \`forge guide ${slug} ${part}\` prints it.`
      : `--tracker does not apply to ${slug}, which is this plugin's own, not the tracker's.`
        + ` \`forge guide ${slug}\` prints it.` };
  }
  if (extra.length) {
    return { refusal: `${slug} takes one reference, not \`${[part, ...extra].join(" ")}\`.`
      + ` \`forge guide ${slug}\` lists them.` };
  }
  const held = flowRefusal();
  if (held) return { refusal: held };
  const noSuchRung = rungRefusal(rung);
  if (noSuchRung) return { refusal: noSuchRung };
  const dir = skillFlowDir(slug, root, flow);
  const tail = ["", ...roundLines(rung), "", ...servedFor(flow)];
  const parts = guideParts(slug, root, flow);
  const wrong = bodyProblems(slug, root, flow, parts);
  if (wrong.length) return { refusal: `${wrong[0]}. \`forge doctor\` reports which copy is running.` };
  const body = parts === null ? null : joinedParts(parts);
  if (!part) return served(slug, body ?? INLINE(slug), [...referenceLines(slug, dir, rung), ...tail], rung);
  const withheld = toolFencing(dir, part, rung);
  if (withheld) {
    return { refusal: `\`forge guide ${slug} ${part}\` is about \`forge ${withheld}\`, which this machine`
      + ` saved nothing for — ${configureSaid(withheld)}. \`forge doctor\` reports the rest.` };
  }
  /* The fence above already answered for this one, so the hit is the directory's own listing. */
  if (namesIn(join(dir, REFERENCES)).includes(part)) {
    return served(slug, read(join(dir, REFERENCES, `${part}.md`)), tail, rung);
  }
  const phases = body === null ? [] : phasesOf(body);
  const phase = phases.find((one) => one.number === String(part));
  if (phase) return served(slug, phase.text, tail, rung);
  return { refusal: didYouMean(`guide ${slug}`, part, [...offeredIn(dir, rung), ...phases.map((one) => one.number)],
    phases.length
      ? `\`forge guide ${slug}\` lists every reference, and each phase of the method is its number.`
      : `\`forge guide ${slug}\` lists every reference.`) };
};

const CITATION = /`forge guide ([a-z][a-z0-9-]*) ([a-z][a-z0-9-]*)`/gu;

/* A citation of the contract resolves against its parts, the way the verb would answer it, and under the flow whose text carries the citation: a reader following it is being served that flow. */
const answers = (skill, reference, root, flow) => {
  if (skill === CONTRACT_SLUG) return contractKeys(root, flow).includes(reference);
  return referencesOf(skill, root, flow).includes(reference);
};

const stubsOf = (root) =>
  shippedSkills(root).map((one) => join(root, SKILLS_WITHIN, one, "SKILL.md"));

/** Every `forge guide <slug> <part>` a skill text names that this copy cannot answer: a citation is a path with no directory to resolve against, so it is checked here instead. Every flow the copy ships is read and the pin is not, so the finding is about the copy and does not move with the configuration the checkout beside it resolves. A stub names no flow, so it is held to the flow a project falls back to; holding one to every shipped flow is a reading left to whoever ships the second flow. */
export const unresolvedCitations = (root = PLUGIN_ROOT) => {
  const out = [];
  const files = stubsOf(root).map((file) => ({ file, flow: DEFAULT }));
  for (const slug of subdirectoriesIn(skillGuidesRoot(root))) {
    for (const flow of subdirectoriesIn(join(skillGuidesRoot(root), slug))) {
      const dir = skillFlowDir(slug, root, flow);
      const at = (where, name) => ({ file: join(dir, where, name), flow });
      files.push(...(guideParts(slug, root, flow) ?? []).map(({ name }) => at(GUIDE, name)));
      files.push(...referencesOf(slug, root, flow).map((one) => at(REFERENCES, `${one}.md`)));
    }
  }
  for (const { file, flow } of files) {
    for (const [, skill, reference] of readFileSync(file, "utf8").matchAll(CITATION)) {
      if (!answers(skill, reference, root, flow)) out.push({ file, skill, reference, flow });
    }
  }
  return out;
};

const FENCED_ON = "flow";

const mdUnder = (dir, out = []) => {
  for (const one of subdirectoriesIn(dir)) mdUnder(join(dir, one), out);
  out.push(...namesIn(dir).map((one) => join(dir, `${one}.md`)));
  return out;
};

/** Every served text fencing a block on the flow, in either tree and under every flow this copy
 *  ships. Two routes for one axis is a precedence rule with nothing to decide it, so the fence goes
 *  and the flow's own directory is where a difference between flows is written. */
export const flowFences = (root = PLUGIN_ROOT) =>
  [...mdUnder(contractRoot(root)), ...mdUnder(skillGuidesRoot(root))]
    .filter((file) => openersOf(readFileSync(file, "utf8")).includes(FENCED_ON))
    .map((file) => `${file} fences a block on \`forge:when ${FENCED_ON}\`, and a flow's directory is`
      + " the whole of what that flow serves — write the block as a part file under that flow's own"
      + " directory instead");
