/* The verb itself: which of the two ways to the platform answers, the two built-ins that are the
   saved instance's credential rather than a call, and — on the instance route — the one order the
   pieces run in: resolve the operation, read its arguments against that operation's own
   declaration, put both past the guard, and only then send. docs/cli/coolify.md. */
import { configPath, saveNested } from "../../../resolve/config.mjs";
import { fail, keepOnFailure } from "../../../resolve/settings.mjs";
import { flags, helpAskedOf } from "../../../resolve/flags.mjs";
import { didYouMean } from "../../../suggest.mjs";
import { masked } from "../masked.mjs";
import { NO_TARGET, PIN_WAYS, configured, coolifyTarget, pinSaid, pinned } from "./config.mjs";
import { pin } from "./pin.mjs";
import { holes, pinOnly, resolveCommand, servedNames } from "./routes.mjs";
import { ask, session, struck } from "./client.mjs";
import { active, applicationIds, check, environmentIds, filterList, label, makeScope } from "./scope.mjs";
import { hiddenNames, normalize, redact, rendered, secretsIn, striking, summarize } from "./shape.mjs";
import { readArgs } from "./args.mjs";
import { composeLines, composeReading } from "./compose/reading.mjs";
import {
  BOTH_KIND, GROUP_KIND, NOT_KEPT_KIND, INSTANCE_NAMES, INSTANCE_ROWS, INSTANCE_SCOPE, ROUTELESS_KIND, SERVED_KIND,
  TAKEN_HERE, TO_TRACKER, consentRefusal, onTracker, summaryLines, trackerName, trackerRouteLines,
} from "./chosen-route.mjs";
import { noRouteRefusal } from "../../../tracker/declared/no-route.mjs";

export const USAGE = [
  `Usage: forge coolify <${INSTANCE_NAMES.join("|")}> [args]`,
  "A pinned project's deployments, on the instance `login` saved locally. Every resource command",
  "runs inside the project `pin` recorded for this checkout and refuses anything outside it.",
  "",
  ...summaryLines(INSTANCE_ROWS),
  "",
  "  apps, logs, env, restart, start, stop, deployments, projects, ps are short for the above.",
  "  --dry-run prints the request and sends nothing; a write needs --yes; --reveal unmasks a",
  "  secret; --full prints a whole object; --json and --table choose the shape.",
].join("\n");

export const SAYS = Object.fromEntries(INSTANCE_ROWS.map((row) => [row.name, row.usage]));

const noPin = (from) =>
  `coolify: no project is pinned for ${from}, and there is no unscoped mode.\n`
  + "  every resource command runs inside the project this machine's record of the checkout pins\n"
  + `  pin one:\n${PIN_WAYS.join("\n")}\n`
  + "  or, where Forge holds this project's Coolify as a binding, deploy it with no pin of your own\n"
  + `  by taking the tracker route:\n    ${TO_TRACKER}`;

const SWITCHES = ["--dry-run", "--yes", "--full", "--reveal", "--json", "--table"];

/* The verb's own switches out of the way first, wherever they sit, so what is left is the operation's
   own arguments and a flag it does not declare can be refused by name rather than swallowed here. */
const pullSwitches = (argv) => {
  const held = {};
  const rest = argv.filter((one) => {
    if (!SWITCHES.includes(one)) return true;
    held[one.slice(2)] = true;
    return false;
  });
  return { held, rest };
};

const saveTarget = (argv) => {
  const { url, token, forget } = flags(argv, "coolify login", ["--forget"], { usage: SAYS.login, secret: ["--token"] });
  if (forget) {
    saveNested("coolify", { url: null, apiToken: null });
    console.log(`Dropped the Coolify instance and its token from ${configPath()}`);
    return;
  }
  if (!url || !token) fail("coolify login needs --url and --token, or --forget.");
  saveNested("coolify", { url, apiToken: token });
  console.log(`Saved ${url} to ${configPath()} (0600).`);
};

const showTarget = (argv) => {
  const { full } = flags(argv, "coolify accounts", ["--full"], { usage: SAYS.accounts });
  const target = coolifyTarget();
  if (!target.url) {
    console.log(NO_TARGET);
    return;
  }
  console.log(`instance  ${target.url}`);
  console.log(`token     ${masked(target.token, full)}  ← ${target.from}`);
  console.log(`pinned    ${pinSaid(pinned())}`);
};

const whoami = async (argv) => {
  flags(argv, "coolify whoami", [], { usage: SAYS.whoami });
  const held = session(configured(), {});
  const token = held.target.token;
  const version = await ask(held, "GET", "/version");
  const team = await ask(held, "GET", "/teams/current");
  say(token, `instance  ${held.target.url}`);
  say(token, `version   ${String(version).trim()}`);
  if (team && typeof team === "object") say(token, `team      ${team.name} (id ${team.id})`);
  const recorded = pinned();
  const scope = makeScope(held, recorded);
  if (!active(scope)) {
    console.log(`scope     none — every resource command refuses here\n${noPin(process.cwd())}`);
    return;
  }
  const ids = [...(await environmentIds(scope))].sort((one, two) => Number(one) - Number(two));
  console.log(`scope     project ${label(scope)}, environment ids ${ids.join(", ") || "(none)"}  ← ${recorded.at}`);
  console.log(`apps      ${(await applicationIds(scope)).size} in scope`);
};

const refuseUnserved = (found) => {
  if (found.kind === "group") {
    fail(`coolify: ${didYouMean("group", found.unknown, [...new Set(servedNames().map((one) => one.split(" ")[0]))])}`);
  }
  if (found.kind === "unserved") {
    fail(`coolify: \`${found.unknown}\` is in the route index but is not one of the operations this verb serves.\n`
      + `  what it serves: ${servedNames().join(", ")}`);
  }
  fail(`coolify: ${didYouMean("command", found.unknown, servedNames())}`);
};

/* A tag spans projects, and on an operation that acts there is no answer to cut down afterwards,
   so the pin can vouch for nothing it selects. The Python warns and sends anyway. */
const refuseLooseSelectors = (entry, values) => {
  const loose = holes(entry).filter((one) => values[one] !== undefined);
  if (!loose.length) return;
  const flag = `--${loose[0]}`;
  fail(`coolify ${entry.name}: ${flag} names resources the pin cannot be checked against, so it is refused.\n`
    + "  name what to act on with --uuid instead");
};

/* Everything this verb prints goes through here. `--reveal` unmasks what the platform calls a
   secret; it never unmasks OUR credential, and a log line or a `message` echoing the header back is
   how that would otherwise reach a transcript — and from a transcript a review or a comment. */
const say = (token, text, stream = console.log) => stream(struck(text, token));

const emit = (answer, { group, dropped, unplaced, held, token, secrets, compose = null }) => {
  if (answer === null) return;
  /* An answer can quote the request back, so what the caller wrote is struck out of it beside our
     own credential, and by the same walk: a value re-escaped into a rendered line is past striking
     once the line exists. The structural rule still runs first, being what hides what we never sent. */
  const data = striking(held.reveal ? normalize(answer) : redact(normalize(answer)), [token, ...secrets]);
  const asTable = held.table || (process.stdout.isTTY && !held.json);
  const summary = held.full ? data : summarize(data, group);
  const hidden = held.full ? [] : hiddenNames(data, summary);
  const reading = compose && striking(compose, [token, ...secrets]);
  const shown = reading && !asTable ? { ...summary, compose: reading } : summary;
  /* Struck at the leaves just above, which is the strike that holds: a table cell cut at its width
     can carry part of a token that a pass over the finished line no longer matches. */
  console.log(rendered(shown, asTable));
  if (reading && asTable) say(token, composeLines(reading));
  if (hidden.length) {
    say(token, `${hidden.length} field(s) hidden by the summary — --full for: ${hidden.join(", ")}`, console.error);
  }
  if (dropped) console.error(`${dropped} item(s) outside the pinned scope filtered out`);
  if (unplaced) {
    console.error(`${unplaced} item(s) answered without the field that places them in a project, `
      + "and nothing but this filter holds this listing to the pin, so they are not shown");
  }
};

const routed = async (argv) => {
  const { held: switches, rest } = pullSwitches(argv);
  const found = resolveCommand(rest);
  if (found.unknown !== undefined) refuseUnserved(found);
  const target = configured();
  const held = session(target, { dryRun: Boolean(switches["dry-run"]), reveal: Boolean(switches.reveal) });
  const scope = makeScope(held, pinned());
  if (!active(scope)) fail(noPin(process.cwd()));
  const { path, query, body, values } = readArgs(found.entry, found.rest);
  const secrets = switches.reveal ? [] : secretsIn(body);
  refuseLooseSelectors(found.entry, values);
  await check(scope, found.entry.scope, values);
  if (found.entry.method !== "GET" && !switches.yes && !switches["dry-run"]) {
    fail(consentRefusal(found.name, INSTANCE_SCOPE));
  }
  const answer = await ask(held, found.entry.method, path, { query, body, secrets, cache: found.entry.method === "GET" });
  const cut = await filterList(scope, found.entry.returns, answer, { mustFilter: pinOnly(found.entry) });
  const compose = found.name === "app get" ? composeReading(answer) : null;
  emit(cut.kept, { group: found.group, dropped: cut.dropped, unplaced: cut.unplaced, held: switches, token: target.token,
    secrets, compose });
};

const BUILTIN = { login: saveTarget, accounts: showTarget, whoami, pin };

/* Whether the other route has this name at all, asked of that route's own index and its own
   built-ins rather than of a list kept here. A word neither route serves is not the other route's,
   and calling it that sends a caller to switch credentials for a word the other route lacks too. */
const onInstance = (name) => Object.hasOwn(BUILTIN, name) || resolveCommand([name]).kind !== "group";

/* Refused before anything is sent, with the sentence the kind `chosen-route.mjs` put the name in
   earns. Each returns, though `fail` does not come back: a reader should not have to know that to
   see that one sentence is printed and not three. */
const refuseOffTracker = (found) => {
  if (found.kind === ROUTELESS_KIND) return fail(noRouteRefusal(found.key));
  if (found.kind === NOT_KEPT_KIND) {
    return fail(`coolify: core keeps no \`${found.name}\`: ${found.why}.\n  ${found.instead}`);
  }
  if (!onInstance(found.name)) return fail(`coolify: ${didYouMean("command", found.name, TAKEN_HERE)}`);
  return fail(`coolify: \`${found.name}\` is a command of the saved instance, which is not the `
    + `route answering here.\n  what this route takes: ${TAKEN_HERE.join(", ")}`);
};

export const GROUP_RUNNERS = {
  env: async (name, argv) => (await import("./tracker/env.mjs")).runEnv(argv),
  resource: async (name, argv) => (await import("./tracker/resources.mjs")).runResource(name, argv),
};

const answerOverTracker = async ([sub, ...rest]) => {
  const { TRACKER_SAYS, TRACKER_USAGE, runTracker } = await import("./tracker/tracker.mjs");
  const help = helpAskedOf([sub, ...rest], TAKEN_HERE);
  if (help?.subject) {
    console.log(TRACKER_SAYS[help.subject] ?? SAYS[help.subject] ?? TRACKER_USAGE);
    process.exit(0);
  }
  if (sub === undefined) fail(TRACKER_USAGE);
  const found = trackerName(sub);
  if (found.kind === BOTH_KIND) return BUILTIN[sub](rest);
  if (found.kind === GROUP_KIND) return GROUP_RUNNERS[found.runner](sub, rest);
  if (found.kind !== SERVED_KIND) refuseOffTracker(found);
  await runTracker(found.name, rest);
};

/* Every refusal while this route answers ends with the route and the command that changes it, the
   built-ins, a bare call and a mistyped name included (ISS-2207, ISS-3127): registered here, once,
   so no refusal on this route can be the one that forgot. Dropped when the call is over, so a later
   refusal in the same process does not inherit them. */
const overTracker = async (argv) => {
  const drop = keepOnFailure(trackerRouteLines().join("\n"));
  try {
    await answerOverTracker(argv);
  } finally {
    drop();
  }
};

export const coolify = async (argv) => {
  if (onTracker()) return overTracker(argv);
  const [sub, ...rest] = argv;
  const help = helpAskedOf(argv, Object.keys(SAYS));
  if (help?.subject) {
    console.log(SAYS[help.subject] ?? USAGE);
    process.exit(0);
  }
  if (sub === undefined) {
    console.error(USAGE);
    process.exit(1);
  }
  if (Object.hasOwn(BUILTIN, sub)) return BUILTIN[sub](rest);
  await routed(argv);
};
