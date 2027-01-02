/* Which of the two ways to the deployment platform answers, and what every name typed after the verb
   is on each. One reader for the switch and one table for the names: a route a second reader could
   decide is a precedence rule with no undo, and a name in two tables is a fall-through to a
   credential the caller did not choose. A hook loads this file, so it imports nothing that loads
   more than a table. docs/cli/coolify.md. */
import { configSource, userConfig } from "../../../resolve/config.mjs";
import { chosen } from "../../../resolve/settings.mjs";
import { NO_ROUTE_KEYS } from "../../../tracker/declared/no-route.mjs";

/* Every subcommand of `forge coolify`, one row each, on both routes. A usage row, a help ask, a
   refusal's list and the verb's row in `forge -h` are all read off these, so a name added here is
   offered everywhere at once and a name typed anywhere else is a second copy that goes stale. */
const DRY_RUN = "  --dry-run        print the request that would be sent, and send nothing";
const YES = "  --yes            carry it out; without it this is refused";
const INTEGRATION = "  --integration I  which binding, where the project has more than one";

/** Shared by both routes, being about the instance credential itself rather than a platform call. */
const LOGIN_USAGE = [
  "Usage: forge coolify login --url U --token T | --forget",
  "Save the instance and its API token locally, at 0600, or drop them.",
  "",
  "  --url U        the instance, with or without its /api/v1 tail",
  "  --token T      an API token made under Keys & Tokens",
  "  --forget       drop what is saved",
].join("\n");

const ACCOUNTS_USAGE = [
  "Usage: forge coolify accounts [--full]",
  "What resolved and from where; the token is masked unless you ask.",
  "",
  "  --full         the ends of the token rather than its length alone",
].join("\n");

/** Shared by both routes as `login` is, and summarised alike on each. */
const ACCOUNTS = { name: "accounts", line: "what resolved, and from where", usage: ACCOUNTS_USAGE };

/* `writes` is not a field here: whether a subcommand acts is its route-table row's, which is also
   what decides whether a transient answer is sent again, and a second statement of it here is how a
   write comes to go out without consent. `takes` maps each flag to the argument the row sends. */
export const TRACKER_ROWS = [
  { name: "list", key: "forge_coolify.list", takes: {},
    line: "the bindings this project has: their stages, targets and health",
    usage: [
      "Usage: forge coolify list",
      "The Coolify integrations this project is bound to: each one's stages, its targets and its health.",
      "An empty answer is the tracker's own word for a project nothing deploys.",
    ] },
  { name: "targets", key: "forge_coolify.targets", takes: { integration: "integrationId" },
    line: "each target of one binding, against what the platform itself lists",
    usage: [
      "Usage: forge coolify targets [--integration I]",
      "Each target of one binding, resolved against what the platform lists.",
      "",
      INTEGRATION,
    ] },
  { name: "status", key: "forge_coolify.status", takes: { integration: "integrationId" },
    line: "the latest delivery per target",
    usage: [
      "Usage: forge coolify status [--integration I]",
      "The latest delivery per target: which deployment it was, what it says, and whether the breaker is open.",
      "",
      "  --integration I  narrow to one binding rather than every one",
    ] },
  { name: "deploy", key: "forge_coolify.deploy",
    takes: { issue: "issueId", integration: "integrationId", run: "pipelineRunId", target: "target" },
    line: "dispatch every target of one binding, or the one --target names",
    usage: [
      "Usage: forge coolify deploy [--issue ISS-45] [--integration I] [--run R] [--target T] [--yes]",
      "Dispatch every target of the resolved binding, one platform build per target.",
      "",
      "  --issue ISS-45   track the deploy against that issue's own pipeline run; without it a",
      "                   binding carrying the live stage is only dispatched at the release stage",
      "  --integration I  dispatch that binding alone",
      "  --run R          an open pipeline run to dispatch under, instead of an issue",
      "  --target T       that target of the binding alone, by its label (`forge coolify list`), such",
      "                   as staging while production is held; a label it does not hold is refused",
      "                   naming those it holds. Not with --run, which deploys every target",
      YES,
      DRY_RUN,
    ] },
  { name: "cancel", key: "forge_coolify.cancel",
    takes: { integration: "integrationId", deployment: "deploymentUuid" },
    line: "stop a deployment that is still queued or building",
    usage: [
      "Usage: forge coolify cancel [--integration I] [--deployment D] [--yes]",
      "Stop a deployment that is still queued or building.",
      "",
      INTEGRATION,
      "  --deployment D   which deployment; without it the binding's most recent delivery",
      YES,
      DRY_RUN,
    ] },
].map((row) => ({ ...row, usage: row.usage.join("\n") }));

/** The two built-ins the tracker route answers too, each summarised as that route reads it. */
export const TRACKER_BOTH = [
  { name: "login", line: "save a Coolify instance and its token, which the other route uses", usage: LOGIN_USAGE },
  ACCOUNTS,
];

/* A subcommand group, not a single row: `env` carries three of core's env routes (ISS-47), a
   positional KEY the generic dispatcher has no slot for, and a value `env set` reads from stdin and
   never from argv. So it is dispatched by a module of its own rather than by `runTracker`, and stands
   here only to be named — in the usage summary, the help ask and the refusal list — off one row like
   every other name. */
const ENV_ONE_TARGET = "one bound target";
export const ENV_USAGE = [
  "Usage: forge coolify env <list | set KEY | delete KEY> [--integration I] [--resource R]",
  `The environment variables of ${ENV_ONE_TARGET}, through the tracker's own door: the project's own`,
  "binding, on the credential it already holds. Values come back masked ******** and are not unmasked",
  "here, the platform masking them server-side.",
  "",
  "  list             every key, each value masked ********",
  "  set KEY          create or update KEY; its value is read from stdin, or --value-file FILE, and",
  "                   never from the command line, so a secret stays out of shell history",
  "  delete KEY       drop KEY",
  "",
  INTEGRATION,
  "  --resource R     which target, where the binding holds more than one",
  "  --value-file F   read set's value from F rather than from stdin",
  "  --redeploy       redeploy the target after the write",
  "  --yes            carry out a write; without it set and delete are refused",
  "  --dry-run        print the request that would be sent, its value masked, and send nothing",
].join("\n");

// cm:why a group flag's value is read to its type here, once, so the route rows convert nothing: `--health yes` went out as off and `--drain abc` as null (ISS-190)
const WHOLE = { takes: "a whole number",
  read: (word) => (/^\d+$/u.test(word) && Number.isSafeInteger(Number(word)) ? Number(word) : undefined) };
const ON_OFF = { takes: "on or off", read: (word) => (word === "on" ? true : word === "off" ? false : undefined) };
const LIST = { takes: "comma-separated values",
  read: (word) => {
    const held = word.split(",").map((one) => one.trim()).filter(Boolean);
    return held.length ? held : undefined;
  } };

const INTEGRATION_FLAG = { flag: "integration", field: "integrationId", shown: "I", line: INTEGRATION };
const DRAIN = { flag: "drain", field: "drainSeconds", shown: "N", type: WHOLE,
  line: "  --drain N        seconds the old container serves once the new one is healthy" };
const DATABASE = { flag: "database", field: "database", shown: "D" };
const BACKUP = { flag: "backup", field: "backup", shown: "B" };

// cm:why one declaration per group: its usage, the parser in tracker/resources.mjs and each route row's `sends` in tracker/rows/coolify-routes.mjs are all read off it, so a flag added in one place and missed in another can no longer reach the transport and be refused there (ISS-191)
const RESOURCE_GROUPS = [
  { name: "template", runner: "resource", line: "a new application made from a bound one, bound at once",
    says: ["A new application made from one the binding deploys, on its server: the platform copies its build",
      "pack, variables and health check; it takes its own name and domains and joins the binding undeployed."],
    flags: [
      { flag: "name", field: "name", shown: "N", line: "  --name N         the new application's name; it needs this and --domains" },
      { flag: "domains", field: "domains", shown: "D", type: LIST,
        line: "  --domains D      its own domains, comma-separated URLs; never the template's" },
      { flag: "from", field: "from", shown: "R",
        line: "  --from R         the bound application copied, where the binding deploys more than one" },
      { flag: "label", field: "label", shown: "L", line: "  --label L        its label in the binding; its name where not given" },
      { flag: "server", field: "server", shown: "S", line: "  --server S       refused unless it is the server the template runs on" },
      { flag: "health-path", field: "healthPath", shown: "P", line: "  --health-path P  turn its health check on at path P" },
      { flag: "health-port", field: "healthPort", shown: "N", type: WHOLE, line: "  --health-port N  the port the health check asks" },
      DRAIN, INTEGRATION_FLAG,
    ],
    acts: [{ name: "create", needs: ["name", "domains"],
      takes: ["integration", "from", "name", "label", "domains", "server", "health-path", "health-port", "drain"] }],
    yes: YES },
  { name: "settings", runner: "resource", line: "a bound application's health check and rolling replace",
    says: ["A bound application's health check and rolling replace; `rolling.blockers` in the answer names",
      "what still stops a replace without downtime."],
    flags: [
      { flag: "resource", field: "resourceUuid", shown: "R",
        line: "  --resource R     which application, where the binding deploys more than one" },
      { flag: "health", field: "healthEnabled", shown: "on|off", type: ON_OFF, line: "  --health on|off  the health check on or off" },
      { flag: "health-path", field: "healthPath", shown: "P", line: "  --health-path P  the path it asks, as /health" },
      { flag: "health-port", field: "healthPort", shown: "N", type: WHOLE, line: "  --health-port N  the port it asks" },
      { flag: "health-interval", field: "healthInterval", shown: "N", type: WHOLE,
        line: "  --health-interval N  seconds between two checks" },
      DRAIN,
      { flag: "stop-grace", field: "stopGraceSeconds", shown: "N", type: WHOLE,
        line: "  --stop-grace N   seconds the old container is given to stop" },
      INTEGRATION_FLAG,
    ],
    acts: [
      { name: "get", line: "  get              what it reads at now", takes: ["integration", "resource"] },
      { name: "set", line: "  set              change only the fields given, then read them back",
        takes: ["integration", "resource", "health", "health-path", "health-port", "health-interval", "drain", "stop-grace"] },
    ],
    yes: "  --yes            carry out a set; without it a set is refused" },
  { name: "backup", runner: "resource", line: "a bound database's scheduled backups and their runs",
    says: ["Scheduled backups of a database the binding names under its databases, and each run's result."],
    flags: [
      { ...DATABASE, line: "  --database D     the bound database, by label or uuid; every action needs it" },
      { flag: "frequency", field: "frequency", shown: "F" },
      BACKUP,
      { flag: "keep", field: "keepAmount", shown: "N", type: WHOLE, line: "  --keep N         how many backups it keeps on the server" },
      { flag: "now", field: "runNow", switch: true },
      INTEGRATION_FLAG,
    ],
    acts: [
      { name: "list", line: "  list             every schedule of the database, each with its runs",
        needs: ["database"], takes: ["integration", "database"] },
      { name: "create", line: "  create           schedule one: --frequency daily, hourly or a cron line; --now takes one at once",
        needs: ["database", "frequency"], takes: ["integration", "database", "frequency", "now", "keep"] },
      { name: "run", line: "  run              take one backup of schedule --backup now",
        needs: ["database", "backup"], takes: ["integration", "database", "backup"] },
      { name: "runs", line: "  runs             the runs of schedule --backup, newest first, each with its status and file",
        needs: ["database", "backup"], takes: ["integration", "database", "backup"] },
    ],
    yes: "  --yes            carry out a create or run; without it they are refused" },
  { name: "restore", runner: "resource", line: "a backup run restored into a scratch database",
    says: ["One backup run restored into a scratch database the binding names, never the database it was",
      "taken of, and whether that restore succeeded."],
    flags: [
      { flag: "scratch", field: "into", shown: "S", line: "  --scratch S      a database bound with scratch: true, on the backup's server" },
      DATABASE, BACKUP,
      { flag: "run", field: "run", shown: "X" },
      { flag: "pg-database", field: "postgresDatabase", shown: "N",
        line: "  --pg-database N  the database inside it to restore into; --create-database makes it" },
      { flag: "create-database", field: "createDatabase", switch: true },
      { flag: "activity", field: "activityId", shown: "A" },
      INTEGRATION_FLAG,
    ],
    acts: [
      { name: "start", line: "  start            restore run --run of --backup of --database into --scratch",
        needs: ["database", "backup", "run", "scratch"],
        takes: ["integration", "database", "backup", "run", "scratch", "pg-database", "create-database"] },
      { name: "status", line: "  status           read restore --activity: succeeded is true, false, or null while it runs",
        needs: ["scratch", "activity"], takes: ["integration", "scratch", "activity"] },
    ],
    yes: "  --yes            carry out a start; without it a start is refused" },
];

const shownOf = ({ flag, shown }) => `[--${flag}${shown ? ` ${shown}` : ""}]`;
const rowsOf = (held) => held.flatMap((one) => (one.line ? [one.line] : []));

const groupUsage = ({ name, says, flags, acts, yes }) => [
  `Usage: forge coolify ${name} ${acts.length === 1 ? acts[0].name : `<${acts.map((act) => act.name).join(" | ")}>`} `
    + [...flags.map(shownOf), "[--yes]", "[--dry-run]"].join(" "),
  ...says, "", ...rowsOf(acts), ...rowsOf(flags), yes, DRY_RUN,
].join("\n");

export const TRACKER_GROUPS = [
  { name: "env", runner: "env", actions: ["list", "set", "delete"],
    line: `the env of ${ENV_ONE_TARGET}: list, set KEY, delete KEY`, usage: ENV_USAGE },
  ...RESOURCE_GROUPS.map((group) => ({ ...group, actions: group.acts.map((act) => act.name), usage: groupUsage(group) })),
];

export const GROUP_ACTIONS = Object.fromEntries(RESOURCE_GROUPS.flatMap((group) => group.acts.map((act) => {
  const takes = act.takes.map((flag) => group.flags.find((one) => one.flag === flag));
  return [`forge_coolify.${group.name}_${act.name}`,
    { group: group.name, action: act.name, needs: act.needs ?? [], takes, sends: takes.map((one) => one.field) }];
})));

/* A group's own routes, keyed as the transport holds them and named as the CLI reaches them, so the
   coolify verb owns them and a raw call to one is redirected to the CLI rather than left a route no
   verb names. Apart from `TRACKER_SERVED` because a group is not one route the generic dispatch runs;
   not an MCP action either, env delivery being REST. */
export const TRACKER_GROUP_SERVED = Object.fromEntries(TRACKER_GROUPS.flatMap((group) =>
  group.actions.map((action) => [`forge_coolify.${group.name}_${action}`, `${group.name} ${action}`])));

export const PIN_USAGE = [
  "Usage: forge coolify pin [--app A | --project P [--environment E]] [--yes] [--dry-run]",
  "Pin this checkout to a project of the saved instance, looked up by name, in this machine's",
  "record of the project. With neither --app nor --project, lists the projects this token can see.",
  "",
  "  --app A          an application's name or uuid; pins its project and its environment",
  "  --project P      a project's name or uuid",
  "  --environment E  narrow a --project pin to one of that project's environments",
  "  --yes            replace a different pin already recorded; without it that is refused",
  "  --dry-run        print the pin and the file it would go to, and write nothing",
].join("\n");

export const INSTANCE_ROWS = [
  { name: "login", line: "save the instance and its token, or forget them", usage: LOGIN_USAGE },
  ACCOUNTS,
  { name: "whoami", line: "the instance, the team, and what this directory is pinned to",
    usage: "Usage: forge coolify whoami\nThe instance, its version, the team, and what this directory is pinned to." },
  { name: "pin", line: "pin this checkout to a project, by an application's name or the project's", usage: PIN_USAGE },
  { name: "app", line: "list, get, logs, env list, env create, env update, restart, start, stop",
    usage: [
      "Usage: forge coolify app <list|get|logs|env list|env create|env update|restart|start|stop> [uuid] [args]",
      "Applications of the pinned project. A uuid outside it is refused before anything is sent.",
      "",
      "  --key K        which environment variable, on `env create` and `env update`",
      "  --value V      what to set it to; masked in what --dry-run prints unless --reveal",
      "  --lines n      how many log lines `logs` asks for",
      "  --full         every field of one application rather than the summary",
      "  --reveal       print a masked value as it stands",
      "  --yes          carry out a write; without it a write is refused",
      "  --dry-run      print the request that would be sent, and send nothing",
    ].join("\n") },
  { name: "deploy", line: "deploy one application, service or database by uuid",
    usage: [
      "Usage: forge coolify deploy --uuid U [--force] [--yes]",
      "Deploy one application, service or database of the pinned project.",
      "",
      "  --uuid U       what to deploy; refused where it sits outside the pin",
      "  --force        rebuild rather than reuse the cache",
      "  --yes          carry it out; without it this is refused",
      "  --dry-run      print the request that would be sent, and send nothing",
    ].join("\n") },
  { name: "deployment", line: "list, get, list-by-app, cancel",
    usage: [
      "Usage: forge coolify deployment <list|get|list-by-app|cancel> [uuid]",
      "Deployments of the pinned project's applications.",
      "",
      "  --take n       how many `list-by-app` returns",
      "  --skip n       how many it passes over first",
      "  --full         every field of one deployment, its logs among them",
      "  --yes          carry out a cancel; without it the cancel is refused",
    ].join("\n") },
  { name: "project", line: "list, get, env list",
    usage: "Usage: forge coolify project <list|get|env list> [uuid]\nThe pinned projects themselves, and their environments." },
  { name: "resource", line: "everything the pin holds, in one listing",
    usage: "Usage: forge coolify resource list\nEverything the pin holds — applications, databases and services — in one listing." },
];

/** A route's summary block: each name padded to the longest beside it, so the column is the rows'. */
export const summaryLines = (rows) => {
  const width = Math.max(...rows.map((row) => row.name.length)) + 2;
  return rows.map((row) => `  ${row.name.padEnd(width)}${row.line}`);
};

/** `a, b and c`: how a usage row names a set in prose. */
export const listed = (names) =>
  (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export const TRACKER = "tracker";
export const INSTANCE = "instance";
export const ROUTE_MODES = [TRACKER, INSTANCE];

export const ROUTE_KEY = "coolifyRoute";
export const TO_INSTANCE = `forge doctor --coolify-route ${INSTANCE}`;
export const TO_TRACKER = `forge doctor --coolify-route ${TRACKER}`;

const DEFAULTED = "the plugin's default, this machine having chosen neither";

/** Which way answers and what said so, in the shape every keyed choice comes in. The tracker's where
 *  nothing did, that being the one this machine needs no credential of its own for; a value outside
 *  the two answers the same and is carried as `unknown`, which is what `forge doctor` names. */
export const coolifyRoute = () =>
  chosen(userConfig()[ROUTE_KEY], ROUTE_MODES, TRACKER, { source: configSource(ROUTE_KEY), absent: DEFAULTED });

export const onTracker = () => coolifyRoute().value === TRACKER;

/* The name typed and the capability behind it, off the rows. Eight of the tracker tool's actions are
   named here — five served and three the transport refuses off its own no-route table, which is
   where a capability REST does not serve is answered, so the typed name of each is read off that
   table's key rather than listed a second time. */
export const TRACKER_SERVED = Object.fromEntries(TRACKER_ROWS.map((row) => [row.name, row.key]));

const TOOL = "forge_coolify.";

export const ROUTELESS = Object.fromEntries(NO_ROUTE_KEYS.filter((key) => key.startsWith(TOOL))
  .map((key) => [key.slice(TOOL.length).replaceAll("_", "-"), key]));

/* A capability core keeps none of on purpose, refused by name with the way it is done instead: every
   rollback path is deleted and a broken deploy is fixed forward (forge ISS-1638, REQ-122 BC-61). */
const NOT_KEPT = {
  rollback: {
    why: "every rollback path is deleted, and a broken deploy is fixed forward",
    instead: "land the fix, then deploy it: forge coolify deploy",
  },
};

/** The names both ways answer, off the rows above. */
const BOTH_WAYS = TRACKER_BOTH.map((row) => row.name);

/** The groups the tracker route dispatches to a module of their own, by name, off the rows above. */
const GROUPS = Object.fromEntries(TRACKER_GROUPS.map((row) => [row.name, row]));

/** What the tracker's way answers to, which is what its usage row offers, what a help ask resolves
 *  against and what a refusal lists. One list, because a usage row built apart from the refusal's is
 *  how a verb comes to offer a name it turns away. */
export const TAKEN_HERE = [...BOTH_WAYS, ...Object.keys(TRACKER_SERVED), ...Object.keys(GROUPS)];

/** What the tracker's way turns away by name, in the order a usage row lists them. */
export const REFUSED_HERE = [...Object.keys(ROUTELESS), ...Object.keys(NOT_KEPT)];

/** What the saved instance's way answers to, for the same three readers on that route. */
export const INSTANCE_NAMES = INSTANCE_ROWS.map((row) => row.name);

/* A write nobody asked for is refused in one sentence, built here, naming the route that would have
   taken it: the same words composed in each route's own file leave a caller who reads the refusal
   unable to tell which of the two deployment scopes `--yes` reaches. */
export const TRACKER_SCOPE = "this project's own binding on the tracker";
export const INSTANCE_SCOPE = "the saved instance, inside the project this checkout pins";

/** What every refusal on the tracker route ends with: that route as the one answering, where that
 *  choice was read, and the command that changes it. A refusal that names neither reads as a fact
 *  about the deployment rather than about the route, which sends a run looking for an application
 *  that was never gone (ISS-2207). */
export const trackerRouteLines = () => [
  `  route answering: ${TRACKER}, ${TRACKER_SCOPE}  ← ${coolifyRoute().from}`,
  `  the saved instance and its own commands: ${TO_INSTANCE}`,
];

export const consentRefusal = (name, scope) =>
  `coolify ${name}: a write is refused without --yes, and it would go to ${scope}.\n`
  + `  see it first: forge coolify ${name} --dry-run`;

export const SERVED_KIND = "served";
export const ROUTELESS_KIND = "routeless";
export const NOT_KEPT_KIND = "not-kept";
export const BOTH_KIND = "both";
export const GROUP_KIND = "group";
const ELSEWHERE_KIND = "elsewhere";

/** What one name is on the tracker route. Every name lands in exactly one kind, which is what lets a
 *  refusal be specific: an action the tracker has on no route this CLI declares is a different thing
 *  from one core keeps none of on purpose, and both are different from a command that only ever belonged
 *  to the saved instance. */
export const trackerName = (name) => {
  if (BOTH_WAYS.includes(name)) return { kind: BOTH_KIND, name };
  if (Object.hasOwn(GROUPS, name)) return { kind: GROUP_KIND, name, runner: GROUPS[name].runner };
  if (Object.hasOwn(TRACKER_SERVED, name)) return { kind: SERVED_KIND, name };
  if (Object.hasOwn(ROUTELESS, name)) return { kind: ROUTELESS_KIND, name, key: ROUTELESS[name] };
  if (Object.hasOwn(NOT_KEPT, name)) return { kind: NOT_KEPT_KIND, name, ...NOT_KEPT[name] };
  return { kind: ELSEWHERE_KIND, name };
};
