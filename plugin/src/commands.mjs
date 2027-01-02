import { accountCredentials, fail, keepBody, leadOnFailure, slugIfAny } from "./resolve/settings.mjs";
import { AIM_FLAG, aimRefused, aimedBy } from "./resolve/project/aimed.mjs";
import { bodyFrom, notABody } from "./resolve/payload.mjs";
import { declaredFor, nothingWritten, refuseUnreadableDate, scoped } from "./tracker/rest.mjs";
import { EDGE_KINDS } from "./tracker/edges/kinds.mjs";
import { wroteEdge } from "./tracker/edges/write.mjs";
import { partsAmong } from "./tracker/routes.mjs";
import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  documentIdOf,
  everyIssue,
  projectedTo,
  queued,
  rowLine,
  rowsOf,
  shortOf,
} from "./tracker/issues.mjs";
import { commentPage, cutIn, mustBeShown, postComment, readThread } from "./tracker/comments.mjs";
import { attachmentNames, batchRefusal, uploadAll, uploadRead, urlBearing } from "./tracker/evidence.mjs";
import { attachmentsOn, downloadAttachment, showAttachments } from "./tracker/attachments/read.mjs";
import { KINDS_HELP, kindNeeded } from "./tracker/issue-shape.mjs";
import { KIND_NAMES } from "./tracker/declared/kinds.mjs";
import { keysFrom, rankFor } from "./tracker/filing/route.mjs";
import { fileAndSay } from "./tracker/filing/say.mjs";
import { moduleForFiling } from "./tracker/modules/definition.mjs";
import { routingBlock } from "./tracker/filing/plugin-defect.mjs";
import { kindOffProjectChannel } from "./tracker/filing/channel.mjs";
import { commentLanded, sayLanded } from "./tracker/filing/landed.mjs";
import { COMPLEXITY_NAMES } from "./ladder.mjs";
import { helpOf, isGated, refuseIfGated, skillRefusal, usageOf } from "./resolve/visibility.mjs";
import { didYouMean } from "./suggest.mjs";
import { askedInSource, exclusive, flags, partition, pullRepeated, unknownFlag, wantsHelp } from "./resolve/flags.mjs";
import { coreFirstFor, dispositionOf, localGuide, localListing, localSlugs, trackerHeader, visibleGuides, withholds } from "./guides/guides.mjs";
import { briefGoals, servesOwed } from "./tracker/knowledge/brief.mjs";
import { goalBlock } from "./goals.mjs";
import { typed } from "./hooks/shell-spans.mjs";
import { finderSaid, renew } from "./flow/lease.mjs";
import { writeFields } from "./tracker/field-write.mjs";
import { commentBodyRefusal } from "./tracker/caps/body-cap.mjs";
import { retiredFlagIn } from "./resolve/gone/retiring.mjs";

const show = (value) =>
  console.log(typeof value === "string" ? value : JSON.stringify(value, null, 2));

/* Every entry of the table below is a loader: called with nothing, it answers with the verb's own handler and runs none of it. The table named all nineteen verb modules at the top of this file until ISS-1775, so `forge -h` loaded every verb's imports to print a list of names and any one verb cost the lot. A specifier here is the only place a verb's module is named. */
const loads = (module, name) => async () => (await import(module))[name];

/* Absence means empty; the schema already says the field exists. */
const filled = (record) => {
  if (!record || typeof record !== "object" || Array.isArray(record)) return record;
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => {
      if (value === null || value === undefined) return false;
      return !(typeof value === "object" && !Object.keys(value).length);
    }),
  );
};

/* Reads never take the lease: a run reads the evidence an issue cites whoever holds it. */
const readAttachments = async (target, targetRef, paths, asked, usage) => {
  if (target !== "issue" || paths.length) {
    fail(`attach: ${paths.length ? "--get reads, so it takes no file to send" : "a read lists an issue's attachments, not a comment's"}. ${usage}`);
  }
  const read = await attachmentsOn(await documentIdOf(targetRef));
  return asked.get ? downloadAttachment(read, asked.get, asked.output, targetRef) : showAttachments(read, targetRef);
};

/* An attachment answers with its id, name, mime, size and timestamp: the name is what a record
   cites it by and the url what fetches it, so those two are kept, in the line `forge attach` prints
   (ISS-100). Keyed on carrying a url rather than on the field being called `attachments`, so a
   payload that grows another such list is covered. */
const named = (item) => (typeof item.name === "string" && item.name ? `${item.name}  ${item.url}` : item.url);

export const terse = (value) => {
  if (Array.isArray(value)) {
    return value.map((item) => (urlBearing(item) ? named(item) : terse(item)));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, held]) => [key, terse(held)]));
  }
  return value;
};

const limitFrom = (raw) => {
  if (raw === undefined) return DEFAULT_LIMIT;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    fail(`--limit takes an integer from 1 to ${MAX_LIMIT}, not \`${raw}\`.`);
  }
  return value;
};

/* Floor 0 and no ceiling: the offset indexes the set the walk already holds, so a page past its end is an answer and not a refusal, and page one is not a number to be refused for naming (ISS-1150). */
const offsetFrom = (raw) => {
  if (raw === undefined) return 0;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) fail(`--offset takes an integer from 0 up, not \`${raw}\`.`);
  return value;
};

/* The next page's whole call in the caller's own terms, because a footer naming a flag already at its ceiling is the unactionable advice ISS-264 was closed on. */
const nextCall = (asked, offset) => [
  "forge issue",
  ...Object.entries(asked.filters)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `--${name} ${typed(String(value))}`),
  ...(asked.raw === undefined ? [] : [`--limit ${asked.limit}`]),
  ...(asked.fields ? [`--fields ${typed(asked.fields.join(","))}`] : []),
  ...(asked.project ? [`${AIM_FLAG} ${typed(asked.project)}`] : []),
  `--offset ${offset}`,
].join(" ");

/* Every matching row being in hand, the only cut left is the printed one — by the order above and at the offset this call named, so the route past that cut is the offset and never `--limit`. */
const countSaid = (shown, read, asked) => {
  const total = read.rows.length;
  const behind = total - asked.offset - shown;
  const over = `${read.pages} page(s)`;
  if (shown === 0 && asked.offset > 0) {
    return total
      ? `Nothing at offset ${asked.offset}: ${total} issue(s) match this ask over ${over}, the last`
        + ` of them at offset ${total - 1}, so a walk by offset ends here.`
      : `Nothing at offset ${asked.offset}: nothing matches this ask at all, over ${over}.`;
  }
  const held = asked.offset
    ? `${asked.offset + 1} to ${asked.offset + shown} of ${total} issue(s) over ${over}`
    : `${shown === total ? total : `${shown} of ${total}`} issue(s) over ${over}`;
  return behind > 0
    ? `${held}. The ${behind} behind this page are the tail of the order above, and this call prints`
      + ` the next page of them:\n  ${nextCall(asked, asked.offset + shown)}`
    : `${held}${read.whole ? ", which is every row matching this ask." : "."}`;
};

/* One line per issue: the uuid column was 22% of this verb and bought nothing, and the rank is here
   because an order a reader cannot see reads as a shuffle. */
const printIssues = (read, asked, order) => {
  const shown = queued(read.rows, order).slice(asked.offset, asked.offset + asked.limit);
  /* Judged against a row the walk holds rather than one this page prints, so a name nobody carries is a typo at any offset; a set that came back empty has no row to judge one against and the count line is what that caller reads. */
  if (asked.fields && read.rows.length) rowLine(read.rows[0], asked.fields);
  for (const issue of shown) {
    console.log(asked.fields
      ? rowLine(issue, asked.fields)
      : `${(issue.issueId ?? "").padEnd(8)} ${(issue.priority ?? "").padEnd(8)} `
        + `${(issue.status ?? "").padEnd(12)} ${issue.title}`);
  }
  const say = asked.fields ? console.error : console.log;
  say(`${asked.fields ? "" : "\n"}${countSaid(shown.length, read, asked)}`);
  const said = shortOf(read, "This reading");
  if (said) say(said);
};

const fieldsIn = (given) =>
  (given ? { fields: given.split(",").map((name) => name.trim()) } : {});

export const LIST_USAGE = "Usage: forge issue [--status s] [--search q] [--limit n] [--offset n] [--fields a,b] [--project <slug>]";

export const READ_USAGE = "Usage: forge issue <uuid|ISS-45> [--fields a,b] [--full] [--project <slug>] [--set f=v... --why W] [--propose] [--redact]"
  + " [--blocks ISS-46|--relates ISS-46|--unlink ISS-46 --kind k|--unlink ISS-46 --edge id]";

/* The one thing a row cannot hold: what this project's own configuration does to a value before it is stored, which a caller otherwise learns by reading the body back. Which language, which file it came from and which setting are `forge doctor`'s to name, so none of the three is here (ISS-1790). */
const SET_PROSE = "`--set f=v` sends the value through this project's prose language, and so goes the rest of\n"
  + "the prose the same command writes, its `--why` note included: where one is set, none of it is\n"
  + "stored as you typed it — it is rewritten first, or the write refuses where this CLI does not\n"
  + "write that language. `forge doctor` names the language, where it was read from, and the\n"
  + "setting that stores prose unchanged.";

/* The caps `--set` is measured against, off the table the write measures by: a field of the issue's own
   row, each with its number, so a value is drafted to the cap rather than learnt from the refusal. */
const SET_CAPPED = ["title", "description", "category", "detectorKey", "acceptanceCriteria"];
const setCaps = () => {
  const caps = declaredFor("forge_issues", "caps");
  const held = SET_CAPPED.filter((name) => typeof caps[name]?.self === "number").map((name) => `${name}(${caps[name].self})`);
  return "`--set f=v` is measured against the field's cap in code points, and a value over it is refused\n"
    + `before the write: ${held.join(", ")}.`;
};

/* A module is a label the tracker holds as a set, so what a caller is owed is what happens to the rest of that set. */
const SET_MODULE = "`--set module=<name>` puts the issue in one of this project's modules as its primary: the primary\n"
  + "it held before is replaced and every other label stays. `forge doctor modules` lists the names.";

/* The one write to sessionContext that is not the lease's, said where a caller sent by the guard looks for it. */
const REDACT = "`--redact` masks with `[withheld]` every string of the issue's stored sessionContext the\n"
  + "credential guard would refuse, leaves every other value of it as it was, and posts a correction\n"
  + "naming the paths. A short credential inside prose is past the guard's edge, and is left.\n"
  + "It is refused while another run's lease holds the issue, and writes nothing where the field\n"
  + "carries no credential.";

/* Which of this verb's two outputs a program may key on, said where a caller looks for it: a column added to the browse rows once moved a positional parse one field along, and it kept finding the right issue and reading the wrong word off it (ISS-174). */
const WHICH_SURFACE = "The rows a call prints with no `--fields` are for a person to read. Which columns they are,\n"
  + "and in what order, is a judgement that has changed and will change again, so nothing keys on\n"
  + "their positions. `--fields a,b` is the surface a program reads: a listed row is the names asked\n"
  + "for, in the order asked; one issue is those names, the two identifiers and the project the key\n"
  + "was resolved in, keyed by name. One issue's status on its own is `forge issue ISS-45 --fields status`.\n"
  + "`--project <slug>` reads another project's issues for this call alone and saves nothing; beside a\n"
  + "write it is refused, an issue's fields and edges being written from a checkout of its own project.";

/* Read off the same grammar `forge record criteria` writes, so a filing refuses what the record write would. */
const criteriaFiled = async (path) => {
  const text = (await bodyFrom(path)).trim();
  const { criteriaLines } = await import("./flow/record/fields.mjs");
  criteriaLines(text, "the filing");
  return text;
};

/* The tracker's create refuses `acceptanceCriteria`, so the criteria go on as the update the issue's own record write makes, once the create has answered. A refusal there leaves the issue filed and names the command that writes them. */
const criteriaWrittenAfter = (text) => async (answer) => {
  const documentId = answer?.documentId ?? null;
  const ref = answer?.issueId ?? documentId;
  const again = `forge record criteria ${ref} <file.md>`;
  if (!documentId) return ["The criteria were not written: the create named no id to write them onto."];
  try {
    await writeFields(documentId, [{ field: "acceptanceCriteria", value: text }], {
      ref, refuse: (said) => { throw new Error(said); }, ask: askedInSource("new --criteria", "acceptanceCriteria"),
    });
    return [`Criteria written onto ${ref}.`];
  } catch (error) {
    return [`${ref} was filed without its criteria: ${error?.message ?? error}`, `Write them: ${again}`];
  }
};

/* One line per flag, then the one table a row cannot hold: what a body is read against depends on the kind it names. What is open beside a filing prints on the filing, and which rank it took is in the reply — the reasoning behind both is docs/cli/beside.md and docs/cli/new.md, whose second copy this help was. */
const NEW_FLAGS = [
  "  --title T      what is true once this is fixed, one line",
  `  --category C   ${KIND_NAMES.join(" | ")}`,
  "  --status S     the status to file at",
  "  --priority P   the tracker's own set; absent, the filing is unranked and the reply says so",
  `  --complexity C ${COMPLEXITY_NAMES.join(" | ")} — the tracker's field, the rung's one source`,
  "  --with ISS-45  a `relates` edge to it, or several, comma-separated",
  "  --module M     its primary module, which `forge doctor modules` lists",
  "  --criteria F   numbered `N. outcome` lines, its criteria",
  "  --new          file it past the duplicate hold and the fold, and say which",
  "",
  "An issue is a defect or debt; what users see or expect is Feedback: `forge product-feedback`.",
].join("\n");

const FEATURE_NOTE = "Note: a feature that changes what users see or expect is Feedback, not an issue an agent "
  + "files; triage turns it into a requirement and then an issue. This one was filed as asked. Next time: "
  + "`forge product-feedback <file.md> --title T --kind idea --requirement R` (`forge product-feedback -h`).";

/* The kinds table comes before the goals list: every filing reads the table to pick a category and
   its required sections, and most name no `Serves:` line at all (`none stated` is legal), so a
   `head` short of the whole text reaches the table it needs before the goals list it usually does
   not (ISS-2028). The goals are the project's own lines, read here rather than named: a caller who
   has to ask which goals there are has spent a round to write the `Serves:` line a filing carries. */
const newUsage = (goals) =>
  [helpOf("new"), NEW_FLAGS, KINDS_HELP, routingBlock(), goalBlock(goals, "A body filed here").join("\n")]
    .join("\n\n");

const selectorBelongsTo = (name, wrote) =>
  `issue: --${name} names which edge --unlink removes, and this call ${wrote === undefined
    ? `removes none — a read takes no ${name}`
    : `asks for --${wrote}, which names its own`}. Nothing was sent.`;

/* A read or a comment is what one call may take elsewhere; a field, an edge or a lease is written from
   a checkout of the project it belongs to, since the worklog and the lease are this tree's. */
const aimedWrite = (wrote) => `issue: ${AIM_FLAG} aims a read at another project, and --${wrote} writes. `
  + "An issue's fields and edges are written from a checkout of its own project. Nothing was sent.";

/* The project the key was resolved in, beside the two identifiers and on every shape of the read,
   so a row read off the wrong project says which one it was (ISS-2910). */
const resolvedIn = ({ documentId, issueId, ...rest }) => ({ documentId, issueId, project: slugIfAny(), ...rest });

const TWO_SELECTORS = "issue: --kind and --edge each name the edge --unlink removes, and a call names it "
  + "once — `--edge <id>` alone picks one edge whatever its kind. Nothing was sent.";

/* The five this table answers itself: each is a handler like an imported verb's, and `commands` below hands every one of them over by the same loader an imported verb gets, so the dispatch has one contract to hold and no entry of it is a handler to be called by mistake. */
const own = {
  /* One verb, two asks, and a flag of one is a stranger to the other, so each path hands the parser its own text and names the other as its `modes`: a combined set would take `--status` beside a key and answer nothing about it, and one text alone called the other's flag a flag nobody has (ISS-932). */
  issue: async (typed) => {
    if (wantsHelp(typed)) return console.log(`${helpOf("issue")}\n\n${WHICH_SURFACE}\n\n${SET_PROSE}\n\n${setCaps()}\n\n${SET_MODULE}\n\n${REDACT}`);
    const { rest: argv, slug: aimed } = aimedBy(typed, "issue");
    const [first, ...rest] = argv;
    if (first === undefined || first.startsWith("--")) {
      /* The listing writes nothing, so a refusal of it is no write's. */
      leadOnFailure(null);
      const declared = declaredFor("forge_issues", "filters").map((one) => `--${one}`);
      const { limit: raw, offset: atRaw, fields: named, ...filters } = flags(argv, "issue", [], { usage: LIST_USAGE, hidden: declared, modes: [READ_USAGE] });
      /* A filter whose values are a declared set was judged by the parser above. These three take a shape instead, which no declared set can hold (ISS-1081). */
      refuseUnreadableDate("issue", "createdAfter", filters.createdAfter);
      refuseUnreadableDate("issue", "createdBefore", filters.createdBefore);
      refuseUnreadableDate("issue", "updatedAfter", filters.updatedAfter);
      const asked = { filters, raw, limit: limitFrom(raw), offset: offsetFrom(atRaw), ...fieldsIn(named), project: aimed };
      return printIssues(await everyIssue(filters), asked, declaredFor("forge_issues", "priority"));
    }
    const reference = first;
    const pulled = pullRepeated(rest, "--set", "issue", { usage: READ_USAGE, boolean: ["--full", "--redact", "--propose"], modes: [LIST_USAGE] });
    const { fields, full, why, ...single } = flags(pulled.rest, "issue", ["--full", "--redact", "--propose"], { usage: READ_USAGE, modes: [LIST_USAGE] });
    const asked = { ...single, ...(pulled.values.length ? { set: pulled.values } : {}) };
    const [wrote] = exclusive(asked, [...EDGE_KINDS, "unlink", "set", "redact", "propose"], "issue", "writes and a call makes one");
    if (wrote !== undefined) aimRefused(typed, aimedWrite(wrote));
    /* Used or refused rather than read and dropped: `--kind` and `--edge` belong to `--unlink` alone,
       one of them at a time, and a kind this CLI does not serve is turned away before anything is sent. */
    for (const name of ["kind", "edge"]) {
      if (asked[name] !== undefined && wrote !== "unlink") fail(selectorBelongsTo(name, wrote));
    }
    if (asked.kind !== undefined && asked.edge !== undefined) fail(TWO_SELECTORS);
    if (asked.kind !== undefined) {
      if (!EDGE_KINDS.includes(asked.kind)) {
        fail(`issue: --kind takes ${EDGE_KINDS.join(" or ")}, and \`${asked.kind}\` is neither. Nothing was sent.`);
      }
    }
    if (wrote === "redact") {
      if (why !== undefined) fail("--why belongs to --set; --redact states its own reason, the credential the field carried. Nothing was sent.");
      const { redactStored } = await import("./tracker/credentials/redact.mjs");
      return redactStored(reference);
    }
    if (wrote === "propose") {
      if (why !== undefined) fail("--why belongs to --set; a proposal writes the model's own reason.");
      const { proposeFor } = await import("./codex/proposed/fields.mjs");
      return proposeFor(reference);
    }
    if (wrote === "set") {
      const { overrideFields } = await import("./flow/override.mjs");
      return overrideFields(reference, asked.set, why, { ask: pulled.ask });
    }
    if (wrote !== undefined) return console.log(await wroteEdge(reference, asked));
    leadOnFailure(null);
    if (why !== undefined) fail("--why belongs to --set; a read takes no reason.");
    const names = fieldsIn(fields).fields ?? null;
    const documentId = await documentIdOf(reference);
    /* The parts among the names ride along so the read skips the routes nothing asked for; the answer is the row whole either way, and the projection off it is this verb's own, which is why the names it cannot choose a route by are dropped here rather than sent to be refused. */
    const held = await scoped("forge_issues", { action: "get", documentId, ...(names ? { fields: partsAmong(names) } : {}) });
    const body = resolvedIn(filled(names ? projectedTo(held, names) : held));
    show(full ? body : terse(body));
    return null;
  },
  /* `open` marks the active set; `draft` never dispatches. A filing is read before it is made, because the flow costs the same for one line as for a feature: how/issue-shape.md. */
  new: async (argv) => {
    if (wantsHelp(argv)) return console.log(newUsage(await briefGoals()));
    const [path, ...rest] = argv;
    if (!path) fail(usageOf("new"));
    const row = { usage: usageOf("new") };
    if (path.startsWith("--")) fail(unknownFlag("new", [path], row) ?? notABody(path));
    /* Before the unknown-flag route, whose nearest live name answers a question nobody asked. */
    const retired = retiredFlagIn("new", rest);
    if (retired) fail(retired);
    const { with: rides, complexity, category, priority, new: fresh, module: named, criteria, ...given } = flags(rest, "new", ["--new"], row);
    if (criteria === "-" && path === "-") fail("The body and --criteria cannot both be read from stdin; give the criteria a file.");
    if (!given.title) fail("An issue needs --title; the tracker refuses an untitled one.");
    const { keys: withKeys, refusal: badKeys } = keysFrom(rides);
    if (badKeys) fail(badKeys);
    const relating = withKeys.length > 0;
    if (category === undefined) fail(kindNeeded());
    const offChannel = kindOffProjectChannel(category);
    if (offChannel) fail(offChannel);
    /* Every refusal a call could not change is above this line, and this is the one call a filing
       makes before the body: a rank outside the tracker's own set is knowable without one, and the
       filing takes this answer rather than asking again. */
    const rank = await rankFor(priority);
    if (rank.refusal) fail(rank.refusal.text);
    const { module, refusal: unknownModule } = await moduleForFiling(named, "new");
    if (unknownModule) fail(unknownModule);
    const body = await bodyFrom(path);
    /* Registered the moment there is something to lose, and only then: a body from a file is on
       disk, and one from stdin cannot be sent a second time. */
    const dropKept = path === "-" ? keepBody("body", body) : undefined;
    const unnamed = await servesOwed(body, "This body's `Serves:` line");
    if (unnamed) fail(unnamed);
    const acceptanceCriteria = criteria === undefined ? undefined : await criteriaFiled(criteria);
    const { title, ...carried } = given;
    /* Asked of the flags and never of the tracker: a field the filer typed is theirs, and only an absent one is the model's. */
    const absent = [priority === undefined && "priority", complexity === undefined && "complexity"].filter(Boolean);
    const after = absent.length
      ? (await import("./codex/proposed/fields.mjs")).proposeAtFiling({ title, body, kind: category }, absent)
      : null;
    const criteriaStep = acceptanceCriteria === undefined ? null : criteriaWrittenAfter(acceptanceCriteria);
    const noted = category === "feature" || criteriaStep
      ? async (answer) => [
        ...(after ? await after(answer) : []),
        ...(criteriaStep ? await criteriaStep(answer) : []),
        ...(category === "feature" ? [FEATURE_NOTE] : []),
      ]
      : after;
    return fileAndSay({
      title,
      body,
      kind: category,
      ranked: rank.ranked,
      complexity,
      fields: carried,
      routed: relating,
      fresh,
      module,
      relations: relating
        ? await Promise.all(withKeys.map(async (one) =>
          ({ kind: "relates", blocksId: await documentIdOf(one) })))
        : null,
    }, { withKeys, after: noted, dropKept });
  },
  /* One verb for one write: the holder's post renews the lease and a finder's takes nothing, read
     off the record rather than asked for, and said in the reply — a caller who thought they held the issue learns it here or not at all. `--title` frames a heading over the body. */
  comment: async (typed) => {
    const usage = usageOf("comment");
    const { rest: argv } = aimedBy(typed, "comment");
    const { positionals, flagArgv } = partition(argv, [], { verb: "comment", usage });
    const [reference, path] = positionals;
    if (!reference) fail(usage);
    const { title, parent } = flags(flagArgv, "comment", [], { usage });
    const issue = await documentIdOf(reference);
    /* No body is the read: one verb for the thread, whichever direction it is going. */
    if (!path) {
      /* The read of the thread, which writes nothing and is not a write's refusal. */
      leadOnFailure(null);
      if (title !== undefined) fail("comment: --title frames a body, and this call names none. Drop it to read the thread.");
      if (parent !== undefined) fail("comment: --parent replies under a comment, and this call names no body. Drop it to read the thread.");
      return readThread(reference, issue, (said) => console.log(said));
    }
    leadOnFailure(nothingWritten(`comment on ${reference}`));
    await mustBeShown([{ ref: reference, documentId: issue }]);
    const body = await bodyFrom(path);
    const text = title === undefined ? body : `## ${title}\n\n${body}`;
    const over = commentBodyRefusal(text);
    if (over) fail(`comment: ${over}`);
    const renewed = await renew(issue, reference, undefined, null, { finder: true });
    const posted = await postComment(issue, text, null, false, parent ?? null);
    show(posted);
    console.log(finderSaid(reference, renewed));
    return sayLanded(await commentLanded(issue, posted, reference));
  },
  attach: async (argv) => {
    const usage = usageOf("attach");
    const { positionals, flagArgv } = partition(argv, [], { verb: "attach", usage });
    const asked = flags(flagArgv, "attach", [], { usage });
    const [target, targetRef, ...paths] = positionals;
    if (!target || !targetRef) fail(usage);
    if (asked.output && !asked.get) fail(`attach: --output names where --get writes, and no --get was given. ${usage}`);
    if (!paths.length || asked.get) return readAttachments(target, targetRef, paths, asked, usage);
    /* The two names off the table that holds the routes they name, which is what `evidence.mjs` refuses on: here for the suggestion, since a caller who mistyped one is owed the nearest. */
    const targets = declaredFor("forge_uploads", "targets");
    if (!targets.includes(target)) fail(didYouMean("attach target", target, targets));
    const targetId = target === "issue" ? await documentIdOf(targetRef) : targetRef;
    /* One name on one issue names one document (ISS-137), and the read comes before the first
       request: what is up can be neither deleted nor replaced, so a collision seen afterwards is one
       nobody can clear. A comment id names no issue, so that route reads no names and refuses none. */
    let said = null;
    if (target === "issue") {
      const [page, body] = await Promise.all([
        commentPage(targetId),
        scoped("forge_issues", { action: "get", documentId: targetId, fields: ["attachments"] }),
      ]);
      const cut = cutIn(page);
      const read = uploadRead(paths, attachmentNames(body, page.comments), { reference: targetRef, cut });
      if (read.refusal) fail(read.refusal);
      said = read.said ?? null;
    }
    /* The renewal rides the sending pass; a comment id names no issue to read a lease from. */
    const batch = await uploadAll(target, targetId, paths, {
      renewing: target === "issue" ? () => renew(targetId, targetRef) : undefined,
      said,
    });
    if (batch.refused.length) fail(batchRefusal(targetRef, batch));
  },
  /* Read through this plugin's disposition of them, which guides/guides.mjs holds and explains. A held slug is answered as one the tracker never served, through that refusal's own call site so the two cannot drift, and its body is never fetched: a line saying a page exists and is stale is what sends an agent to read it.
     --tracker is the maintainer's way past that, and the only one. The contract is on disk, so it is answered before the transport is touched. */
  guide: async (argv) => {
    const usage = usageOf("guide");
    const { positionals, flagArgv } = partition(argv, ["--tracker"], { verb: "guide", usage });
    const asked = flags(flagArgv, "guide", ["--tracker"], { usage });
    const [slug, ...extra] = positionals;
    const held = slug ? skillRefusal(slug) : null;
    if (held) fail(`guide: ${held}`);
    /* Which phases an issue still owes is the tracker's to say, so the offline registry stays so. */
    if (asked.for) {
      if (extra.length) fail(`guide: --for takes the slug alone, not \`${positionals.join(" ")}\`. ${usageOf("guide")}`);
      if (asked.rung) fail(`guide: --for ${asked.for} reads the rung off that issue, so --rung ${asked.rung} decides nothing. Ask for one: \`forge guide ${slug} --for ${asked.for}\`, or \`forge guide ${slug} <part> --rung ${asked.rung}\`.`);
      const { indexFor } = await import("./flow/resume.mjs");
      return console.log((await indexFor(slug, asked.for)).join("\n"));
    }
    const local = localGuide(slug);
    if (local) {
      const [part, ...rest] = extra;
      if (!part && coreFirstFor(slug) && (asked.tracker || !asked.rung)) {
        if (asked.rung) fail(`guide: --rung renders this plugin's sections of ${slug} and --tracker reads core's whole page, so the two ask for different texts. Drop one, or name the section: \`forge guide ${slug} <section> --rung ${asked.rung}\`.`);
        const { coreFirst } = await import("./guides/core-first.mjs");
        const whole = await coreFirst(slug, { strict: Boolean(asked.tracker) });
        if (whole.refusal) fail(`guide: ${whole.refusal}`);
        return console.log(whole.lines.join("\n"));
      }
      const answer = local({ part, extra: rest, tracker: asked.tracker, rung: asked.rung });
      if (answer.refusal) fail(`guide: ${answer.refusal}`);
      return console.log(answer.lines.join("\n"));
    }
    if (asked.rung) fail(`guide: --rung renders this plugin's own guides — ${localSlugs().join(", ")} — and \`${slug}\` is the tracker's. ${usageOf("guide")}`);
    if (extra.length) fail(`guide: one slug, not \`${positionals.join(" ")}\`. ${usageOf("guide")}`);
    /* Echoing back a flag the caller typed, and saying nothing about what it does: what a copy or a
       credential cannot use is shown under `forge doctor` and nowhere else. */
    if (!slug && asked.tracker) fail(`guide: --tracker names no guide. ${usageOf("guide")}`);
    const standing = (rows) => {
      const shown = new Set(visibleGuides(rows.map((one) => one.slug)));
      return rows.filter((one) => shown.has(one.slug));
    };
    const listed = async () => standing(rowsOf(await scoped("forge_guide", { action: "list" }), "guides"));
    if (!slug) {
      const { listingRows } = await import("./guides/core-first.mjs");
      const gated = isGated("forge_guide");
      const { url, token } = accountCredentials();
      const answer = gated || !url.value || !token.value ? null : await scoped("forge_guide", { action: "list" }, true);
      const core = answer && !answer.refused ? standing(rowsOf(answer, "guides")) : [];
      for (const row of listingRows(localListing(), core)) console.log(row);
      if (gated) return console.log("The tracker's guides are withheld from this credential: `forge doctor`.");
      if (!answer) return listed();
      if (answer.refused) fail(answer.refused);
      return;
    }
    refuseIfGated("forge_guide");
    const row = dispositionOf(slug);
    /* The one place a slug the verb does not serve is refused, so a held one and an unserved one
       answer in the same words. A held slug reaches it without the get: the body is not wanted. */
    const noSuchGuide = async () =>
      fail(didYouMean("guide", slug, [...localSlugs(), ...(await listed()).map((one) => one.slug)],
        "`forge guide` lists the guides this plugin stands behind."));
    if (withholds(row) && !asked.tracker) await noSuchGuide();
    const answer = await scoped("forge_guide", { action: "get", slug }, true);
    if (answer?.refused) await noSuchGuide();
    console.log(`${trackerHeader(row).join("\n")}\n`);
    /* Markdown, not Markdown escaped inside JSON: every `\n` tokenizes worse than the character. */
    show(answer?.guide?.body ?? answer);
  },
};

own.issue.answersHelp = true;
own.new.answersHelp = true;

export const commands = {
  doctor: loads("./tools/doctor.mjs", "doctor"),
  claim: loads("./flow/claim.mjs", "claim"),
  resume: loads("./flow/resume.mjs", "resume"),
  record: loads("./flow/record/record.mjs", "record"),
  advance: loads("./flow/advance.mjs", "advance"),
  /* The one composition in this table: `spec/` reads the checkout and may not import the workflow, and the rung `--status` prints and the statuses `proofs` prints are derived from tracker records, so the halves are wired here — and loaded here, a caller typing any other verb needing neither of them. */
  spec: async () => {
    const [{ spec }, { statusOf }, { readOwing }] = await Promise.all([
      import("./spec/verbs.mjs"),
      import("./trace/citing.mjs"),
      import("./trace/owing.mjs"),
    ]);
    const composed = (argv) => spec(argv, { readStatus: statusOf, readOwing });
    composed.answersHelp = true;
    return composed;
  },
  project: loads("./tools/project.mjs", "project"),
  next: loads("./rank/next.mjs", "next"),
  brief: loads("./brief/brief.mjs", "brief"),
  alike: loads("./alike/alike.mjs", "alike"),
  knowledge: loads("./tools/knowledge.mjs", "knowledge"),
  tree: loads("./tree/verb.mjs", "tree"),
  cloudflare: loads("./tools/services/cloudflare.mjs", "cloudflare"),
  coolify: loads("./tools/services/coolify/coolify.mjs", "coolify"),
  "release-batch": loads("./tools/release-batch/verb.mjs", "releaseBatch"),
  google: loads("./tools/services/google/google.mjs", "google"),
  sheet: loads("./tools/services/google/linked-sheet.mjs", "sheet"),
  feedback: loads("./tools/feedback.mjs", "feedback"),
  "product-feedback": loads("./tools/product-feedback/verb.mjs", "productFeedback"),
  codex: loads("./codex/codex.mjs", "codex"),
  chatgpt: loads("./tools/services/chatgpt.mjs", "chatgpt"),
  hooks: loads("./hooks/log/hook-log.mjs", "hooks"),
  stats: loads("./stats/stats.mjs", "stats"),
  ...Object.fromEntries(Object.entries(own).map(([verb, held]) => [verb, () => held])),
};
