/* The four groups over core's ISS-2427 doors past an existing target — `template`, `settings`,
   `backup` and `restore` — dispatched off one table: each action's route row, the flags it maps onto
   that row's arguments, its switches and the flags it cannot go without. Everything else is the route
   table's, as for `env`: the request, the consent read off `writes`, the --dry-run preview and the
   rendering. docs/cli/coolify.md. */
import { fail } from "../../../../resolve/settings.mjs";
import { flags, partition, firstLine } from "../../../../resolve/flags.mjs";
import { HELP_WORDS } from "../../../../resolve/help-word.mjs";
import { didYouMean } from "../../../../suggest.mjs";
import { callTool } from "../../../../tracker/rest.mjs";
import { rowFor } from "../../../../tracker/routes.mjs";
import { keysOf, rendered, wrapper } from "../shape.mjs";
import { TRACKER_GROUPS, TRACKER_SCOPE, consentRefusal, trackerRouteLines } from "../chosen-route.mjs";

const integration = { integration: "integrationId" };
const health = { "health-path": "healthPath", "health-port": "healthPort" };

/* `group action` → its row. A switch maps onto an argument sent as true; `needs` is refused here, by
   flag, before anything is sent, since core would refuse the same call one round trip later. */
const ACTIONS = {
  "template create": { key: "forge_coolify.template_create", needs: ["name", "domains"],
    takes: { ...integration, from: "from", name: "name", label: "label", domains: "domains", server: "server",
      ...health, drain: "drainSeconds" } },
  "settings get": { key: "forge_coolify.settings_get", takes: { ...integration, resource: "resourceUuid" } },
  "settings set": { key: "forge_coolify.settings_set",
    takes: { ...integration, resource: "resourceUuid", health: "healthEnabled", ...health,
      "health-interval": "healthInterval", drain: "drainSeconds", "stop-grace": "stopGraceSeconds" } },
  "backup list": { key: "forge_coolify.backup_list", needs: ["database"],
    takes: { ...integration, database: "database" } },
  "backup create": { key: "forge_coolify.backup_create", needs: ["database", "frequency"],
    takes: { ...integration, database: "database", frequency: "frequency", keep: "keepAmount" },
    switches: { "--now": "runNow" } },
  "backup run": { key: "forge_coolify.backup_run", needs: ["database", "backup"],
    takes: { ...integration, database: "database", backup: "backup" } },
  "backup runs": { key: "forge_coolify.backup_runs", needs: ["database", "backup"],
    takes: { ...integration, database: "database", backup: "backup" } },
  "restore start": { key: "forge_coolify.restore_start", needs: ["database", "backup", "run", "into"],
    takes: { ...integration, database: "database", backup: "backup", run: "run", into: "into",
      "pg-database": "postgresDatabase" },
    switches: { "--create-database": "createDatabase" } },
  "restore status": { key: "forge_coolify.restore_status", needs: ["into", "activity"],
    takes: { ...integration, into: "into", activity: "activityId" } },
};

const SWITCHES = ["--yes", "--dry-run", "--json", "--table"];
const AIMED = "<projectId>";

/* The one listing an answer carries, where it carries exactly one. */
const LISTING = ["backups", "runs"];
const bodyOf = (answer) => {
  const named = wrapper(answer, LISTING);
  return named ? answer[named] : answer;
};

const preview = (key, args) => {
  const { page } = rowFor(key, args).requests(args, AIMED);
  console.log(`${page.method ?? "GET"} /api${page.path}`);
  if (page.body) console.log(JSON.stringify(page.body, null, 2));
};

/** One action of one of the four groups, end to end; its refusals end naming the route, as every
 *  refusal on this route does (`overTracker`). */
export const runResource = async (name, argv) => {
  const group = TRACKER_GROUPS.find((one) => one.name === name);
  const verb = `coolify ${name}`;
  if (argv.some((one) => HELP_WORDS.includes(one))) {
    console.log(group.usage);
    return;
  }
  const switches = [...SWITCHES, ...new Set(group.actions.flatMap((action) =>
    Object.keys(ACTIONS[`${name} ${action}`].switches ?? {})))];
  const { positionals, flagArgv } = partition(argv, switches, { verb, usage: group.usage });
  const [action, ...more] = positionals;
  if (action === undefined) fail(group.usage);
  if (!group.actions.includes(action)) fail(`${verb}: ${didYouMean("subcommand", action, group.actions)}\n${firstLine(group.usage)}`);
  if (more.length) fail(`${verb} ${action}: \`${more[0]}\` is extra; every value here is a flag's.\n${firstLine(group.usage)}`);
  const row = ACTIONS[`${name} ${action}`];
  const given = flags(flagArgv, `${verb} ${action}`, switches, { usage: group.usage });
  const missing = (row.needs ?? []).filter((flag) => given[flag] === undefined);
  if (missing.length) {
    fail(`${verb} ${action}: it needs ${missing.map((flag) => `--${flag}`).join(" and ")}. Nothing was sent.\n${firstLine(group.usage)}`);
  }
  const args = Object.fromEntries([
    ...Object.entries(row.takes).flatMap(([flag, field]) => (given[flag] === undefined ? [] : [[field, given[flag]]])),
    ...Object.entries(row.switches ?? {}).flatMap(([flag, field]) => (given[flag.slice(2)] ? [[field, true]] : [])),
  ]);
  if (rowFor(row.key, args).writes && !given.yes && !given["dry-run"]) fail(consentRefusal(`${name} ${action}`, TRACKER_SCOPE));
  if (given["dry-run"]) {
    preview(row.key, args);
    return;
  }
  const answered = await callTool(row.key, args);
  const body = bodyOf(answered);
  console.log(rendered(body, given.table || (process.stdout.isTTY && !given.json), keysOf));
  if (Array.isArray(body) && !body.length) {
    console.error([`${verb} ${action}: the tracker route answered with nothing.`, ...trackerRouteLines()].join("\n"));
  }
};
