/* What this credential may see. Two mechanisms, deliberately not merged: the server REFUSES a
   tool, a human WITHHELD a verb. They differ in authority and consequence.
   docs/cli/withholding-a-verb.md. */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { ROUTES } from "../tracker/routes.mjs";
import { userConfig } from "./config.mjs";
import { declaredJobs, fail, feedbackScope, projectScope } from "./settings.mjs";
import { STORES } from "./machine/stores.mjs";
import { ENUM_FLAGS, valuesOf } from "./project/enum-keys.mjs";
import { unconfiguredTool } from "../tools/services/tool-config.mjs";
import { INSTANCE_NAMES, TAKEN_HERE, TO_TRACKER, TRACKER_GROUP_SERVED, TRACKER_SERVED, onTracker } from "../tools/services/coolify/chosen-route.mjs";
import { PLUGIN_ROOT } from "../tools/plugin-copy.mjs";
import { ATTACH_WHOLE, bodyCap, bodyUnit } from "../tracker/caps/body-cap.mjs";

/* A row names its group; `forge -h`'s headings are folded off that, so a verb reaching the table
   without one appears under no heading and `cli-help.test.mjs` refuses it rather than a reader. */
const BACKLOG = "The backlog";
const FLOW = "An issue's flow";
const METHOD = "The method";
const HARNESS = "The harness";

export const GROUPS = [BACKLOG, FLOW, METHOD, HARNESS];

/* Off the store table rather than typed here, so a key added there reaches the parser that accepts it. */
const STORE_FLAGS = STORES.flatMap((store) =>
  store.keys.map((one) => `[--${one.flag} ${one.key[0]}]`)).join(" ");

export const VERBS = [
  ["issue", "[<uuid|ISS-45>] [--status s] [--search q] [--limit n] [--offset n] [--fields a,b] [--full] [--project <slug>] [--set f=v... --why W] [--propose] [--redact] [--blocks|--relates|--unlink ISS-46 --kind k|--edge id]",
    "every matching issue with no key, or one body and the edges on it with one",
    "forge_issues", { group: BACKLOG, wraps: { list: "`forge issue`", get: "`forge issue ISS-45`",
      at: "`forge issue ISS-45`", by_key: "`forge issue ISS-45`",
      update: "`forge issue --set`", link: "`forge issue --blocks`", unlink_edge: "`forge issue --unlink`" } }],
  ["new", "<file.md|@file|-> --title T --category C [--status S] [--priority P] [--complexity xs|s|m|l|xl] [--with ISS-45,ISS-46] [--module M] [--criteria F] [--new]",
    "file one, read against the shape its category needs",
    "forge_issues", { group: BACKLOG, channel: "project", wraps: { create: "`forge new`" } }],
  ["product-feedback", "<file.md|@file|-> --title T --kind idea|bug|change_request|question --requirement R|--issue I|--release R|--workflow W|--endpoint E|--mockup M|--screen S [--severity S] [--where W] [--project <slug>]",
    "file a finding that changes what a user sees or should expect as the project's Feedback, which triage turns into a requirement; it is not an issue",
    null, { group: BACKLOG, wraps: { "forge_project_feedback.submit": "`forge product-feedback`" } }],
  ["comment", "<uuid|ISS-45> [<file.md|@file|->] [--title T] [--parent <comment-uuid>] [--project <slug>]",
    "the thread whole with no body, or post one; --parent replies under a comment, which is the one shape that clears a comment owed a reply; the lease on the record decides whether it renews",
    "forge_comments", { group: BACKLOG,
      wraps: { create: "`forge comment`", list: "`forge comment ISS-45`" } }],
  ["claim", "<uuid|ISS-45> [--minutes n] [--stopped] [--unheld] [--give-back] [--next <line>] [--pushed] [--review] [--open <line>] [--ready] [--take] [--judged] [--reconciled <sha>] [--recorded] [--landed] [--rebuilt sha --deployment sha|--undeployed]",
    "take the issue's lease, or reclaim one a dead run left", "forge_issues", { group: FLOW,
      /* The lease is a field of the issue, written through the route `forge issue --set` prints, under
         the seat core names where no run id was handed in (forge ISS-2410). */
      writesThrough: ["forge_issues.update"], wraps: { lease_seat: "`forge claim`" } }],
  ["resume", "<uuid|ISS-45> [...]", "one issue's whole context, re-minted from the record and the worklog",
    "forge_issues", { group: FLOW }],
  ["record", "<kind> <uuid|ISS-45> [...]", "a contract payload in the one shape the CLI owns; read back by kind",
    "forge_issues", { group: FLOW, wraps: {
      mark_merged: "`forge record merged`",
      unmark: "`forge record merged --undo`",
      review: "`forge record review --head`",
      verdicts: "`forge record verdict --probe`",
      record_design: "`forge record design`",
      "forge_questions.ask": "`forge record question`",
      "forge_questions.list": "`forge record question`" } }],
  ["advance", "<uuid|ISS-45> [...]", "the next status, earned by the record or refused with what it owes",
    "forge_issues", { group: FLOW, wraps: { transition: "`forge advance`", moves: "`forge advance`",
      criteria: "`forge advance ISS-45 --owed`", design: "`forge advance ISS-45 --owed`" } }],
  /* Another tool's route by its whole key: this verb owns none of its own. */
  ["spec", "<id>[~<rev>] [--status] | check | proofs", "one clause of the requirements tree, read by its identifier",
    null, { group: METHOD, wraps: { "forge_issues.citing": "`forge spec <id> --status`" } }],
  ["attach", "<issue|comment> <uuid|ISS-45> <file>... | issue <uuid|ISS-45> [--get <name|url> [--output F]]",
    "upload; with no file, an issue's attachments by name, and --get writes one's bytes to a file; no base64 through context",
    "forge_uploads", { group: BACKLOG, wraps: { request: "`forge attach`", download: "`forge attach --get`" } }],
  /* Owns no route: the search it spends is the knowledge verb's to declare. */
  ["alike", "",
    "every open issue measured against every other, and what reads alike grouped; writes nothing",
    "forge_issues", { group: BACKLOG, wraps: { "forge_find.issues": "`forge alike`" } }],
  ["next", "[--count n] [--why] [--json] [--graph [ISS-45]] [--holding ISS-45] [--checkout <dir>]",
    "the open issues to work next, ranked off their metadata; writes nothing", "forge_issues",
    { group: BACKLOG, wraps: { attributed: "`forge next`" } }],
  /* Reads git and the plugin cache and no tracker route, so no credential withholds it. */
  ["brief", "[ISS-45] [--batch ISS-46,ISS-47] [--tree <dir>] [--run <uuid>] [--judge (--url <url,...> | --program <path> [--tree <dir>]) --criteria 1,2 [--identity <id>] [--run <uuid>] [--project <slug>]] | --requirement REQ-79 [--criterion BC-6,...] --url <url,...> [--identity <id>] [--run <uuid>]",
    "the message a dispatch sends: the readings a run cannot take itself, generated, never typed, and the run id a tree it names lacks; --judge, a judging run's, names the criteria and where to judge — a deployment (--url) or an installed program (--program, which may take --tree, the directory to run it in); --requirement aims that judge at a requirement's criteria",
    null, { group: FLOW, wraps: { "forge_issues.judged_build": "`forge brief --judge`" } }],
  /* `--tracker` unnamed, a maintainer's alone (docs/cli/withholding-a-verb.md); `--for` every run's. */
  ["guide", "[contract [part]|<skill> [reference]|slug] [--for ISS-nn] [--rung <name>]",
    "this plugin's contract and each skill's method, one part per call, and the tracker's guides this flow stands behind",
    "forge_guide", { group: METHOD, needs: null,
      wraps: { list: "`forge guide`", get: "`forge guide <slug>`" } }],
  /* Owns the seven and spends the one the tracker spells in its own tool name, which is `needs`. */
  ["project", "[new --name N --slug S | <slug> [--set k=v|--archive|--unarchive]]",
    "the projects themselves, this CLI's one verb outside any project's scope",
    "forge_projects", { group: HARNESS, needs: "forge_projects.list",
      wraps: {
        list: "`forge project`",
        get: "`forge project <slug>`",
        create: "`forge project new`",
        read: "`forge project <slug>`",
        update: "`forge project <slug> --set`",
        archive: "`forge project <slug> --archive`",
        unarchive: "`forge project <slug> --unarchive`" } }],
  /* The store's own search left with its route; the recall that replaced it is another tool's, and
     `needs` stays this one's, because a refused recall must not hide the three reads that work. */
  ["knowledge", "<list|get|write|search|delete>",
    "what a run learned of this codebase, stored where the next one reads it", "forge_knowledge",
    { group: METHOD,
      wraps: {
        list: "`forge knowledge list`",
        get: "`forge knowledge get`",
        upsert: "`forge knowledge write`",
        "forge_memory.search": "`forge knowledge search`",
        delete: "`forge knowledge delete`" } }],
  ["tree", "<door> --room <id> [--ask <id>|--node <id>] [<payload.json|@file|->] | room --shape S --adapter A --scope <uuid,...> [--id <uuid>] [--siblings <id,...>] | person --room <id> --participant P [--user U] [--key K] [--label L] | message <file|@file|-> --room <id> --seq N --role user|assistant [--id <uuid>] [--author-user U] [--author-key K] [--author-label L] | sink",
    "a room's argument tree through forge-core's own doors, kept on Forge or in a store on this box as this project's treeSink says",
    null, { group: METHOD, wraps: Object.fromEntries(["place", "ask", "sent", "settle", "decision", "archive", "nodes", "branch",
      "precedents", "asks", "decisions", "unplaced"].map((door) => [`forge_tree.${door}`, `\`forge tree ${door}\``])) }],
  ["cloudflare", "<zones|zone|dns|purge|search>", "zones and DNS at Cloudflare, on local credentials",
    null, { group: HARNESS }],
  /* Two ways to one platform, and the row names the one that answers: a usage list offering the
     other way's commands offers every one of them to a refusal. */
  ["coolify", () => `<${(onTracker() ? TAKEN_HERE : INSTANCE_NAMES).join("|")}>`,
  () => (onTracker()
    ? "this project's own deployment bindings, on the credential already held"
    : "a pinned project's deployments, and nothing outside it"), null,
  /* The routes claimed are the tracker's on either way, so which verb owns one does not turn on whose
     machine asks; what the redirect names does, the instance's commands making none of these calls. */
  { group: HARNESS,
    wraps: () => {
      const named = (name) => (onTracker() ? `\`forge coolify ${name}\``
        : { line: `\`forge coolify ${name}\``, first: `\`${TO_TRACKER}\`` });
      return {
        ...Object.fromEntries(Object.entries(TRACKER_SERVED).map(([name, key]) => [key, named(name)])),
        /* The group's routes join the single rows here, the env group's among them (ISS-47). */
        ...Object.fromEntries(Object.entries(TRACKER_GROUP_SERVED).map(([key, name]) => [key, named(name)])),
      };
    } }],
  ["release-batch", "[status | readiness | roster | start | method --skill S | finish --commit C | record | recorded | clear --reason R]",
    "this project's release: what would refuse one, what waits, a batch run, and the record of one that shipped",
    "forge_release_batch", { group: HARNESS,
      wraps: { active: "`forge release-batch`", state: "`forge release-batch`",
        abort: "`forge release-batch clear`", readiness: "`forge release-batch readiness`",
        roster: "`forge release-batch roster`", create: "`forge release-batch start`",
        method: "`forge release-batch method`",
        finish: "`forge release-batch finish`", record: "`forge release-batch record`",
        recorded: "`forge release-batch recorded`" } }],
  ["google", "<service> <resource...> <method> | schema | auth | discovery | +<helper>",
    "Drive, Sheets, Docs, Gmail, Calendar and Meet, on a saved service account or Google-account login",
    null, { group: HARNESS }],
  ["sheet", "[<link>] [--spreadsheet-id ID] [--tab T] [--range A1] [--rows n]",
    "a linked Google Sheet's tab and rows, read through the project's Google connection on Forge",
    null, { group: HARNESS, wraps: { "forge_sheet.read": "`forge sheet`" } }],
  ["codex", "<consult|verdict|pending|show|log|stats|eval|marks|replay|complexity|image>",
    "a model on another provider: a second review of what this turn changed, or a picture", null, { group: HARNESS }],
  ["chatgpt", "<ask|image|collect|pending>",
    "one ChatGPT turn, or a picture, over the endpoint this machine has saved, and a long one collected later",
    null, { group: HARNESS }],
  ["hooks", "[--deny|--block|--notes|--rounds] [--hook h] [--last n] [--off h|--on h] [--how h]",
    "what the gates refused, why one does, which are off", null, { group: HARNESS }],
  /* No `needs`, though it writes: the gates below are the CALLER's project's — docs/cli/feedback.md. */
  ["feedback", "<file.md|@file|-> --title T [--kind K] [--with ISS-45,ISS-46] [--module M] [--new]",
    "`forge new` with the kind, the project and the Where filled in: a defect in this plugin, from any checkout",
    null, { group: HARNESS, channel: "plugin", wraps: { "forge_feedback.submit": "`forge feedback`" } }],
  ["doctor", `[<subject>] [--token t] [--url u] ${STORE_FLAGS}`
    + " [--hide v|--show v] [--job name|all]"
    + ENUM_FLAGS.map((key) => ` [--${key} ${valuesOf(key).join("|")}]`).join("")
    + " [--coolify-route m] [--set k=v] [--flow slug] [--adopt] [--credentials]"
    + " [--refresh <file.md|@file|->] [--confirm <source>] [--line <n> <text> --was <prose>]"
    + " [--after <n> <text> --was <prose>] [--title T]"
    + " [--confidence C] [--meta k=v]... [--full]",
    "what resolves and from where, subject by subject, and the keys of it that are written here",
    "forge_config", { group: HARNESS, needs: null,
      wraps: {
        get: "`forge doctor`",
        "forge_labels.list": "`forge doctor modules`",
        "forge_labels.create": "`forge doctor modules`",
        "forge_labels.update": "`forge doctor modules`",
        "forge_labels.delete": "`forge doctor modules`",
        "forge_install.plugin": "`forge doctor copy`",
        "forge_auth.me": "`forge doctor machine`",
        pipeline: "`forge doctor`",
        set_pipeline: "`forge doctor --set`",
        gates: "`forge doctor`",
        document: "`forge doctor`",
        testing_profiles: "`forge doctor`",
        "forge_project_pm.graph": "`forge doctor`",
        "forge_project_pm.snapshot": "`forge doctor`",
        "forge_project_pm.runner_load": "`forge doctor`" } }],
  ["stats", "<runs|models|eval|change|marks|diagnose|waves|surface|daily>",
    "where an issue-flow run's and a dispatch wave's time and rounds go, read off the transcripts the harness keeps", null,
    { group: HARNESS, wraps: { "forge_issues.activity": "`forge stats daily`", "forge_issues.issue_activity": "`forge stats daily`" } }],
];

export const VERB_NAMES = VERBS.map(([verb]) => verb);

const groupOf = (row) => row?.[4]?.group ?? null;

/* A row whose words depend on what this machine chose writes them as a function, read here at the
   call. Written as a string they would be fixed to the configuration directory that was set when
   this module loaded, which is not the one a caller setting its own home is answered from. */
const said = (held) => (typeof held === "function" ? held() : held);

export const spanOf = (row) => said(row?.[1]);
export const blurbOf = (row) => said(row?.[2]);

/** The offered rows under their heading, in `GROUPS`'s order; an empty group prints no heading. */
export const grouped = (rows) =>
  GROUPS.map((group) => [group, rows.filter((row) => groupOf(row) === group)])
    .filter(([, held]) => held.length);

export const rowFor = (verb) => VERBS.find(([name]) => name === verb);

export const usageOf = (verb) => {
  const row = rowFor(verb);
  const args = spanOf(row);
  return `Usage: forge ${verb}${args ? ` ${args}` : ""}`;
};

const NAMES_NO_FIELD = new Set(["data", "expect"]);

/* Read off the routes the verb owns, so the answer arrives with the question rather than in a second command that could go out of step with the table. Owning a route is the whole condition: a verb's own argument vocabulary says nothing about what the tracker takes, and a verb owning no route names no field. */
const fieldsOwned = (row) => {
  const owned = wrapsOf(row);
  if (!owned) return [];
  const said = Object.keys(owned).flatMap((key) => ROUTES[key]?.sends ?? []);
  /* `data` is the body every write is wrapped in and names no field, so a verb whose only send is that one names none: the fields inside it are `DECLARES`, which the verb's own flags carry. `expect` is the other, being a precondition on a write that the CLI fills from what it read and no caller types. */
  return [...new Set(said)].filter((one) => !NAMES_NO_FIELD.has(one)).sort();
};

/* The cap a verb's own write is measured against, read off the table the write is measured by, so
   the number a run drafts to is the number it would be refused at. */
const CAPPED = {
  comment: () => {
    const cap = bodyCap();
    return cap === null ? null : `A body is capped at ${cap} ${bodyUnit()}, the --title heading included, and a `
      + `longer one is refused before it is sent.\n${ATTACH_WHOLE}`;
  },
};

/** What `-h` on a verb answers: what to type, what it is for, the fields the tracker itself takes
 *  for the routes this verb is the route for, and the cap its write is measured against. */
export const helpOf = (verb) => {
  const row = rowFor(verb);
  const fields = fieldsOwned(row);
  const detail = fields.length && `The fields the tracker takes: ${fields.join(", ")}.`;
  return [usageOf(verb), blurbOf(row), detail, CAPPED[verb]?.()]
    .filter(Boolean)
    .join("\n");
};

export const helpLine = (row) =>
  `  ${`${row[0]} ${spanOf(row)}`.trim().padEnd(46)} ${blurbOf(row)}`;

/* A replay of what doctor measured, never a fresh probe, each record carrying its date. */
const recorded = () => {
  const { value: slug } = projectScope();
  const held = slug ? (userConfig().capabilities ?? {})[slug] : null;
  if (!held) return { gates: {}, checkedAt: null };
  const { checkedAt, ...gates } = held;
  return { gates, checkedAt };
};

export const isGated = (tool) => Boolean(recorded().gates[tool]);
/* One key over three states, why a bare list of names still reads and why it reads `hidden`: docs/cli/withholding-a-verb.md. */
export const HIDDEN = "hidden";
export const OFF = "off";

/** The states a config's `withheld` value reads as, for a reader and for a write rebuilding it. */
export const statesIn = (config) => {
  const held = config.withheld;
  if (Array.isArray(held)) return Object.fromEntries(held.map((verb) => [verb, HIDDEN]));
  if (!held || typeof held !== "object") return {};
  return Object.fromEntries(Object.entries(held)
    .map(([verb, state]) => [verb, state === OFF ? OFF : HIDDEN]));
};

export const verbStates = () => statesIn(userConfig());

export const stateOf = (verb) => verbStates()[verb] ?? null;
const withheldVerbs = () => new Set(Object.keys(verbStates()));

/* A job offers this whether it names it or not: a machine whose report verb has gone missing has no
   surface left allowed to say what else has. The bulk write alone is bound; `--hide` is not. */
const JOB_KEEPS = "doctor";

export const withheldForJob = (verbs) => {
  const offers = new Set([...verbs, JOB_KEEPS]);
  return VERB_NAMES.filter((verb) => !offers.has(verb));
};

export const SKILLS_WITHIN = "skills";

/** Every skill this copy ships, read off the one directory the session host loads them from. */
export const shippedSkills = (root = PLUGIN_ROOT) => {
  const dir = join(root, SKILLS_WITHIN);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((one) => one.isDirectory() && existsSync(join(dir, one.name, "SKILL.md")))
    .map((one) => one.name).sort();
};

/* One state, and a key of its own rather than a name inside `withheld`: docs/cli/a-job.md. */
export const withheldSkills = () => {
  const held = userConfig().withheldSkills;
  return new Set(Array.isArray(held) ? held.filter((one) => typeof one === "string") : []);
};

export const skillsWithheldForJob = (skills, shipped = shippedSkills()) =>
  (skills === null ? [] : shipped.filter((slug) => !skills.includes(slug)));

export const offeredSkills = (shipped = shippedSkills()) => {
  const withheld = withheldSkills();
  return shipped.filter((slug) => !withheld.has(slug));
};

export const skillWithheld = (slug) => withheldSkills().has(slug);

/* Both complements at once, so no row has to say which half it matched on: docs/cli/a-job.md. */
const standsAt = ({ verbs, skills }, held, heldSkills) => {
  const want = withheldForJob(verbs);
  const wantSkills = skillsWithheldForJob(skills);
  return want.length === held.size && want.every((verb) => held.has(verb))
    && wantSkills.length === heldSkills.size && wantSkills.every((slug) => heldSkills.has(slug));
};

/* Matching is the whole of the claim — an array built by hand matches, and two jobs offering the
   same verbs both do — so every match is named. Storing the name would be a second switch. */
export const matchingJobs = () => {
  const held = withheldVerbs();
  const heldSkills = withheldSkills();
  return Object.entries(declaredJobs().jobs)
    .filter(([, job]) => standsAt(job, held, heldSkills))
    .map(([name]) => name);
};

const unknownIn = (named, known) => named.filter((one) => !known.includes(one));

/* A shipped skill no job names is offered to nobody, which is the drift a second list buys; asked
   only where every job has declared, so a project halfway through deciding is told nothing. */
const skillsNobodyNames = (jobs, shipped) => {
  const declared = Object.values(jobs).map((job) => job.skills);
  if (!declared.length || declared.some((one) => one === null)) return [];
  const named = new Set(declared.flat());
  return shipped.filter((slug) => !named.has(slug));
};

/** What a project's own jobs get wrong, for the one surface allowed to say a thing is unusable. */
export const jobProblems = () => {
  const { jobs, problems } = declaredJobs();
  const shipped = shippedSkills();
  const orphans = skillsNobodyNames(jobs, shipped);
  return [...problems, ...Object.entries(jobs)
    .flatMap(([name, job]) => [
      [name, unknownIn(job.verbs, VERB_NAMES), "which this CLI has no verb for"],
      [name, unknownIn(job.skills ?? [], shipped), "which this copy ships no skill for"],
    ])
    .filter(([, unknown]) => unknown.length)
    .map(([name, unknown, said]) => `the \`${name}\` job names ${unknown.join(", ")}, ${said}`),
  ...(orphans.length
    ? [`no declared job names ${orphans.join(", ")}, so no job offers ${orphans.length > 1 ? "them" : "it"}`]
    : [])];
};

const atJob = () => {
  const matched = matchingJobs();
  return matched.length === 1 ? `, which is at the \`${matched[0]}\` job` : "";
};

/** Why a skill is not served, in the words a verb turned off is refused in, or nothing where it is. */
export const skillRefusal = (slug) => (skillWithheld(slug)
  ? `the ${slug} skill is off on this machine${atJob()} — \`forge doctor --job all\` offers it again.`
  : null);

const FEEDBACK_VERB = "feedback";

/** The project's say over the channel to this plugin's backlog, beside this machine's over the verb:
 *  neither grants what the other withholds, and a closed one is refused in a line naming the key. */
export const pluginChannel = () => feedbackScope().plugin;

/* The channel a verb files through is its row's, so a verb a project can close says so where it is declared. */
const channelOf = (verb) => rowFor(verb)?.[4]?.channel ?? null;

const closedByProject = (verb) => {
  const channel = channelOf(verb);
  return channel !== null && feedbackScope()[channel].value === "off";
};

export const verbForPluginDefect = () =>
  (closedByProject(FEEDBACK_VERB) || withheldVerbs().has(FEEDBACK_VERB) ? null : FEEDBACK_VERB);

/* What each channel's closing leaves a finding, said in the refusal because the verb it was reached for is gone. */
const INSTEAD = {
  plugin: "a defect in this plugin goes in the run's report and is filed nowhere",
  project: "a run fixes a finding in the issue it is working and declares it there, or records it on "
    + "that issue, and a person files one on the tracker's own screen",
};

const closedLine = (verb) => {
  const channel = channelOf(verb);
  return `\`forge ${verb}\` is withheld here: this project sets feedback.${channel} to off in`
    + ` ${feedbackScope()[channel].from}, so ${INSTEAD[channel]}`;
};

export const channelRefusal = (verb) => (closedByProject(verb) ? `${closedLine(verb)}.` : null);

/* Two jobs, two columns: `row[3]` is the tool whose routes this verb OWNS, `needs` the capability it
   SPENDS, and a verb can own a route it must not be hidden by. Read by presence, so an explicit
   `null` spends none and an omitted one derives what it always did. */
export const gateKey = (row) => {
  const held = row?.[4];
  if (held && Object.hasOwn(held, "needs")) return held.needs;
  return held?.action ? `${row[3]}.${held.action}` : row?.[3];
};

/* One spelling everywhere, `<tool>.<action>`: a claim writes the bare action under the tool its row owns, or the whole key where the route is another tool's, and two spellings of one route is how a claim stops matching. */
const routeKey = (owns, action) => (String(action).includes(".") ? String(action) : `${owns}.${action}`);

/* The routes this verb is the ROUTE for, not every route it spends; wrapped.test.mjs keeps the two apart. */
export const wrapsOf = (row) => {
  const claims = said(row?.[4]?.wraps)
    ?? (row?.[4]?.action ? { [row[4].action]: `\`forge ${row[0]}\`` } : null);
  if (!claims) return null;
  return Object.fromEntries(Object.entries(claims)
    .map(([action, line]) => [routeKey(row[3], action), line]));
};

/** Whether a verb writes to the tracker, read off the route table rather than kept beside it: a route
 *  the verb claims, or one it writes through another verb's (`writesThrough`), that the table marks
 *  `writes`. Every refusal such a verb ends on leads with whether anything was written. */
export const writesVerb = (verb) => {
  const row = VERBS.find((one) => one[0] === verb);
  if (!row) return false;
  return [...Object.keys(wrapsOf(row) ?? {}), ...(row[4]?.writesThrough ?? [])].some((key) => ROUTES[key]?.writes === true);
};

/* Read backwards: which verb is the route a raw call asks for, the table's silence being a decision. */
export const actionIn = (input) => {
  const held = input?.action;
  return typeof held === "string" ? held : null;
};

/* The ask too, its callers spelling it differently: the MCP gate names a bare tool with an action, the generated help a whole key with none. Matched on the route, never the owning column, or a verb owning another tool's route answers for nothing. */
export const verbFor = (tool, action) => {
  if (!tool || (!action && !String(tool).includes("."))) return null;
  const wanted = String(tool).includes(".") ? String(tool) : routeKey(tool, action);
  for (const row of VERBS) {
    const claimed = wrapsOf(row);
    if (!claimed || !Object.hasOwn(claimed, wanted)) continue;
    /* A claim is the command, or the command with the one `first` that has to run before it answers. */
    const { line, first = null } = typeof claimed[wanted] === "string" ? { line: claimed[wanted] } : claimed[wanted];
    return { verb: row[0], line, first, key: wanted };
  }
  return null;
};

/* Why a verb cannot be typed, in the words its own refusal already carries, or nothing where it
   can. The argument for refusing rather than falling back: how/wrapped-route.md. */
const unavailable = (verb) => {
  const state = stateOf(verb);
  if (state) {
    return `\`forge ${verb}\` is ${state} on this machine${atJob()} — \`forge doctor --show ${verb}\` offers it again`;
  }
  return closedByProject(verb) ? closedLine(verb) : blockedLine(verb);
};

/** The one sentence for a verb this credential is refused the capability of, typed or reached through the route it wraps, or nothing where it is not refused one. */
export const blockedLine = (verb) => {
  const blocked = blockedBy(verb);
  return blocked
    ? `\`forge ${verb}\` needs ${blocked}, which this credential may not call; \`forge doctor\` measured that, so re-run it after a credential change`
    : null;
};

/** Why a TYPED verb does not run, or nothing where it does; `hidden` never answers here. */
export const typedRefusal = (verb) => (stateOf(verb) === OFF ? `${unavailable(verb)}.` : null);

export const wrappedRefusal = (tool, action) => {
  const found = verbFor(tool, action);
  if (!found) return null;
  /* Named off the key that matched, not the arguments: a caller naming the whole pair in the tool slot leaves the action slot empty, and `<key> null` is a refusal that reads as a bug. */
  const said = found.key.replace(".", " ");
  const asked = found.first ? `${found.first}, then ${found.line},` : found.line;
  const wraps = `${said} is what ${found.line} wraps${found.first ? ` once ${found.first} has run` : ""}`;
  const gone = unavailable(found.verb);
  if (gone) {
    return `Use ${asked} and not the raw call — ${gone.replace(/\.$/u, "")}.\n\n`
      + `${wraps}, and the raw call is not the way round its absence.`;
  }
  return `Type ${asked} instead.\n\n${wraps}: it makes this call and takes the reading this route skips.`;
};

export const offeredVerbs = () => {
  const withheld = withheldVerbs();
  return VERBS.filter((row) => {
    const key = gateKey(row);
    return !withheld.has(row[0]) && !closedByProject(row[0]) && !(key && isGated(key))
      && !unconfiguredTool(row[0]);
  });
};

export const blockedBy = (verb) => {
  const key = gateKey(rowFor(verb));
  return key && isGated(key) ? key : null;
};

/* A gated tool's schema is an invitation to a call that cannot succeed. */
export const refuseIfGated = (tool, override = false) => {
  const { gates, checkedAt } = recorded();
  if (override || !gates[tool]) return;
  fail(
    `${tool} is not available to this credential: ${gates[tool]}\n` +
      `Measured ${checkedAt} by \`forge doctor\`. Re-run it after a credential change, or --all.`,
  );
};

export const callable = (declared) => declared.filter((tool) => !isGated(tool.name));
