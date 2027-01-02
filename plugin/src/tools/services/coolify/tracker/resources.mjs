import { fail } from "../../../../resolve/settings.mjs";
import { flags, partition, firstLine } from "../../../../resolve/flags.mjs";
import { HELP_WORDS } from "../../../../resolve/help-word.mjs";
import { didYouMean } from "../../../../suggest.mjs";
import { callTool } from "../../../../tracker/rest.mjs";
import { rowFor } from "../../../../tracker/routes.mjs";
import { keysOf, rendered, wrapper } from "../shape.mjs";
import { preview } from "./tracker.mjs";
import { GROUP_ACTIONS, TRACKER_GROUPS, TRACKER_SCOPE, consentRefusal, trackerRouteLines } from "../chosen-route.mjs";

const SWITCHES = ["--yes", "--dry-run", "--json", "--table"];

const LISTING = ["backups", "runs"];
const bodyOf = (answer) => {
  const named = wrapper(answer, LISTING);
  return named ? answer[named] : answer;
};

const listedFlags = (names, joint) => names.map((flag) => `--${flag}`).join(joint);

const valueOf = (one, word, said, usage) => {
  if (one.switch) return true;
  if (!one.type) return word;
  const value = one.type.read(word);
  if (value === undefined) {
    fail(`${said} --${one.flag}: it takes ${one.type.takes}, not \`${word}\`. Nothing was sent.\n${firstLine(usage)}`);
  }
  return value;
};

const argsOf = (row, given, said, usage) => {
  const stray = Object.keys(given).filter((flag) => !SWITCHES.includes(`--${flag}`)
    && !row.takes.some((one) => one.flag === flag));
  if (stray.length) {
    fail(`${said}: it does not take ${listedFlags(stray, " or ")}, which another action does; it takes `
      + `${listedFlags(row.takes.map((one) => one.flag), ", ")}. Nothing was sent.\n${firstLine(usage)}`);
  }
  const missing = row.needs.filter((flag) => given[flag] === undefined);
  if (missing.length) fail(`${said}: it needs ${listedFlags(missing, " and ")}. Nothing was sent.\n${firstLine(usage)}`);
  return Object.fromEntries(row.takes.flatMap((one) => (given[one.flag] === undefined ? []
    : [[one.field, valueOf(one, given[one.flag], said, usage)]])));
};

export const runResource = async (name, argv) => {
  const group = TRACKER_GROUPS.find((one) => one.name === name);
  const verb = `coolify ${name}`;
  if (argv.some((one) => HELP_WORDS.includes(one))) {
    console.log(group.usage);
    return;
  }
  const switches = [...SWITCHES, ...group.flags.filter((one) => one.switch).map((one) => `--${one.flag}`)];
  const { positionals, flagArgv } = partition(argv, switches, { verb, usage: group.usage });
  const [action, ...more] = positionals;
  if (action === undefined) fail(group.usage);
  if (!group.actions.includes(action)) fail(`${verb}: ${didYouMean("subcommand", action, group.actions)}\n${firstLine(group.usage)}`);
  if (more.length) fail(`${verb} ${action}: \`${more[0]}\` is extra; every value here is a flag's.\n${firstLine(group.usage)}`);
  const key = `forge_coolify.${name}_${action}`;
  const given = flags(flagArgv, `${verb} ${action}`, switches, { usage: group.usage });
  const args = argsOf(GROUP_ACTIONS[key], given, `${verb} ${action}`, group.usage);
  if (rowFor(key, args).writes && !given.yes && !given["dry-run"]) fail(consentRefusal(`${name} ${action}`, TRACKER_SCOPE));
  if (given["dry-run"]) {
    preview(key, args);
    return;
  }
  const answered = await callTool(key, args);
  const body = bodyOf(answered);
  console.log(rendered(body, given.table || (process.stdout.isTTY && !given.json), keysOf));
  if (Array.isArray(body) && !body.length) {
    console.error([`${verb} ${action}: the tracker route answered with nothing.`, ...trackerRouteLines()].join("\n"));
  }
};
