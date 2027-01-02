/* The tracker route's own surface: what each of its six subcommands takes, the one call it makes
   through the transport every other capability goes through, and the reading that turns a deploy the
   tracker held back into a refusal rather than a deploy that was sent. docs/cli/coolify.md. */
import { fail } from "../../../../resolve/settings.mjs";
import { flags } from "../../../../resolve/flags.mjs";
import { documentIdOf } from "../../../../tracker/issues.mjs";
import { callTool, tried } from "../../../../tracker/rest.mjs";
import { rowFor } from "../../../../tracker/routes.mjs";
import { keysOf, rendered, wrapper } from "../shape.mjs";
import {
  REFUSED_HERE, TAKEN_HERE, TO_INSTANCE, TRACKER_BOTH, TRACKER_GROUPS, TRACKER_ROWS, TRACKER_SCOPE, consentRefusal,
  listed, summaryLines, trackerRouteLines,
} from "../chosen-route.mjs";

export const TRACKER_USAGE = [
  `Usage: forge coolify <${TAKEN_HERE.join("|")}> [args]`,
  "The Coolify bindings of the project this CLI already names, on the credential it already holds.",
  "There is no instance to save, no token to save and no file for this checkout to carry.",
  "",
  ...summaryLines([...TRACKER_BOTH, ...TRACKER_ROWS, ...TRACKER_GROUPS]),
  "",
  `  ${listed(REFUSED_HERE)} are refused here, each saying what reaches it.`,
  `  The saved instance and the commands that are its own: \`${TO_INSTANCE}\`.`,
  "  A write needs --yes; --dry-run prints the request and sends nothing; --json and --table",
  "  choose the shape.",
].join("\n");

const ROWS = Object.fromEntries(TRACKER_ROWS.map((row) => [row.name, row]));

/* The group rows carry their own usage beside the single rows', so a help ask resolves `env` the way
   it resolves every other name the route takes. */
export const TRACKER_SAYS = Object.fromEntries(
  [...TRACKER_ROWS, ...TRACKER_GROUPS].map((row) => [row.name, row.usage]));

/* An issue is named the way every other verb takes one and turned into the identifier the route
   wants here, because the route takes a uuid and nobody types one. */
const argued = async (name, given) => {
  const held = {};
  for (const [flag, field] of Object.entries(ROWS[name].takes)) {
    const value = given[flag];
    if (value === undefined) continue;
    held[field] = field === "issueId" ? await documentIdOf(value) : value;
  }
  return held;
};

const AIMED = "<projectId>";

/* Off the row that would make the request rather than off a second description of it: a preview
   built here would be the one thing no captured pair judges. */
export const preview = (key, args) => {
  const { page } = rowFor(key, args).requests(args, AIMED);
  console.log(`${page.method ?? "GET"} /api${page.path}`);
  if (page.body) console.log(JSON.stringify(page.body, null, 2));
};

const CONFIRM = "the tracker's own confirm-prod-deploy route, which this CLI declares no request"
  + " for: release it from the project's own integrations screen";

/* The tracker answers a held deploy with a 200 whose body says nothing went. Printed as an answer it
   reads as a deploy that happened, which is the one reading that gets a person to stop watching. */
const dispatchRefusal = (answer, way = "") => {
  const held = answer?.pendingHumanConfirm
    ? `a production binding holds it until somebody confirms — ${CONFIRM}`
    : `the tracker gave the reason \`${answer?.reason ?? "none"}\``;
  return `coolify deploy: nothing was dispatched, and ${held}.\n`
    + `  bindings dispatched: ${(answer?.integrationIds ?? []).join(", ") || "none"}\n`
    + "  what this project is bound to: forge coolify list"
    + way;
};

/* `no-run` is an issue with no pipeline run of its own to deploy under, which is what a landing built
   by hand leaves: the deploy goes under a release batch's run instead. The open one is read and named,
   with the record core refuses that run's deploy without; with none open, the call that opens one. */
const NO_RUN = "no-run";

const runRoute = async (given) => {
  const active = await tried("forge_release_batch.active", {});
  const run = active && !active.refused ? active.runId : null;
  if (run) {
    return `\nA release batch is open for this project, run ${run}: use --run ${run}. Its deploy is refused `
      + `until the run has recorded its method, so where it has none, that first, then this deploy again `
      + `with --run ${run} in place of --issue:\n  forge release-batch method ${run} --skill <name>`;
  }
  return `\nNo release batch is open for this project. Open one over ${given.issue ?? "the issue"}, record its `
    + `method, and deploy under its run:\n  forge release-batch start ${given.issue ?? "<ISS-nn>"}`;
};

/* The one listing the answer carries, where it carries exactly one: a table of the row the caller
   asked about beats a table of the envelope it arrived in. */
const LISTING = ["integrations", "targets", "deliveries", "images"];

const bodyOf = (answer) => {
  const named = wrapper(answer, LISTING);
  return named ? answer[named] : answer;
};

const SWITCHES = ["--yes", "--dry-run", "--json", "--table"];

/** One subcommand of the tracker route, end to end. Its row's `key` is its row in the transport's own
 *  table, so the request, the retry decision and the refusal are all that table's. A refusal here ends
 *  with the route that answered because `overTracker` registered those lines before calling this; an
 *  empty listing says the same beside it, since printed bare it reads as an application that is gone. */
export const runTracker = async (name, argv) => {
  const { key, usage } = ROWS[name];
  const given = flags(argv, `coolify ${name}`, SWITCHES, { usage });
  const args = await argued(name, given);
  if (rowFor(key, args).writes && !given.yes && !given["dry-run"]) {
    fail(consentRefusal(name, TRACKER_SCOPE));
  }
  if (given["dry-run"]) {
    preview(key, args);
    return;
  }
  const answered = await callTool(key, args);
  if (name === "deploy" && answered?.dispatched === false) {
    fail(dispatchRefusal(answered, answered.reason === NO_RUN ? await runRoute(given) : ""));
  }
  const asTable = given.table || (process.stdout.isTTY && !given.json);
  const body = bodyOf(answered);
  /* The instance route's column preference is that platform's own field names, and none of them is
     on a row the tracker serves: a listing narrowed by it comes back one column wide. So the columns
     here are the ones the rows actually carry, in the order the tracker wrote them. */
  console.log(rendered(body, asTable, keysOf));
  if (Array.isArray(body) && !body.length) {
    console.error([`coolify ${name}: the tracker route answered with nothing.`, ...trackerRouteLines()].join("\n"));
  }
};
