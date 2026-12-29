/* The three writes that put a release on the record: opening a batch, finishing one, and recording a
   release somebody already performed outside a batch. None of them moves a status itself: the
   tracker closes what a release carried on its own sanctioned path, and a status this CLI set would
   be the second route around that gate ISS-1992 rules out. docs/cli/release-batch.md. */
import { flags, pairOf, pullRepeated } from "../../resolve/flags.mjs";
import { fail } from "../../resolve/settings.mjs";
import { documentIdOf } from "../../tracker/issues.mjs";
import { write } from "../../tracker/rest.mjs";
import { IN_FLIGHT, finishLines, verifiedLine } from "./reads.mjs";
import { answeredOr, reasonSaid } from "./refused.mjs";

export const START_USAGE = "Usage: forge release-batch start <ISS-nn>... [--version V | --bump patch|minor] [--name N] "
  + "[--summary S] [--promotion <request>] [--change-request <n>]...";
export const FINISH_USAGE = 'Usage: forge release-batch finish <runId> [--commit <sha>] [--site <name>=<serves>]... [--note "<the run\'s account>"]';
export const RECORD_USAGE = 'Usage: forge release-batch record <ISS-nn>... --commit <sha> --account "<text>" '
  + "[--provider-ref <ref>] [--site <name>=<serves>]...";

/* The keys come first and the flags after, so a key is any word before the first flag. */
const keysThen = (argv) => {
  const at = argv.findIndex((word) => word.startsWith("--"));
  return at < 0 ? [argv, []] : [argv.slice(0, at), argv.slice(at)];
};

const owed = (verb, usage, what) =>
  fail(`release-batch ${verb}: ${what} is owed, and nothing was sent.\n${usage}`);

/* Each key read to its id once, in the order given, so what the tracker answers by id is printed by
   the key the caller typed. Two keys naming one issue are refused rather than folded into one, which
   would send a roster the caller did not type. */
const idsOf = async (verb, keys) => {
  const byId = new Map();
  for (const key of keys) {
    const id = (await documentIdOf(key)).toLowerCase();
    if (byId.has(id)) {
      fail(`release-batch ${verb}: ${key} and ${byId.get(id)} name the same issue, and nothing was sent. `
        + "Name each issue once.");
    }
    byId.set(id, key);
  }
  return byId;
};

/* A flag given with nothing in it is refused rather than read as absent: either reading would send
   something other than what was typed. */
const filledOr = (verb, usage, given, flag) => {
  const value = given[flag];
  if (value !== undefined && !value.trim()) owed(verb, usage, `a value for --${flag}`);
  return value;
};

const keyOf = (byId, id) => byId.get(String(id).toLowerCase()) ?? id;

const requestNumber = (flag, value) => {
  if (!/^[1-9]\d*$/u.test(value) || !Number.isSafeInteger(Number(value))) {
    owed("start", START_USAGE, `a whole request number for --${flag}, not \`${value}\`,`);
  }
  return Number(value);
};

// cm:why every field the cut body takes is a flag, so an owner-named version or a promotion cut needs no REST detour (ISS-73)
const cutFields = (given, requests) => {
  const fields = {};
  for (const flag of ["version", "bump", "name", "summary"]) {
    const value = filledOr("start", START_USAGE, given, flag);
    if (value !== undefined) fields[flag] = value;
  }
  const promotion = filledOr("start", START_USAGE, given, "promotion");
  if (promotion !== undefined) fields.promotion = { request: requestNumber("promotion", promotion) };
  if (requests.length) fields.changeRequests = requests.map((one) => requestNumber("change-request", one));
  return fields;
};

// cm:why a production of two or more sites is refused a finish or a record that does not name each one, with what its runtime read serves (FB-73)
const sitesOf = (verb, usage, given) => {
  const byName = new Map();
  const refusing = (said) => fail(`release-batch ${verb}: ${said} Nothing was sent.\n${usage}`);
  for (const one of given) {
    const { key: name, value: serves } = pairOf(one, "--site", { refusing });
    if (!serves.trim()) refusing(`--site ${name} names no version or commit it serves.`);
    if (byName.has(name)) refusing(`--site ${name} is given twice; name each site once.`);
    byName.set(name, serves);
  }
  return byName.size ? { sites: [...byName].map(([name, serves]) => ({ name, serves })) } : {};
};

export const start = async (argv) => {
  const [keys, rest] = keysThen(argv);
  /* Named rather than left to the parser's "no such flag": the tracker reads a batch over a failed
     release's issues as its re-cut and numbers it itself, and its create body takes no such key. */
  if (rest.some((one) => one === "--recut-of" || one.startsWith("--recut-of="))) {
    fail("release-batch start: --recut-of is no longer sent, and nothing was sent. The tracker derives a re-cut of a "
      + `failed release from the issues it carries: start the batch over those issues with no --recut-of.\n${START_USAGE}`);
  }
  const { values: requests, rest: flagArgv } = pullRepeated(rest, "--change-request", "release-batch start",
    { usage: START_USAGE });
  const given = flags(flagArgv, "release-batch start", [], { usage: START_USAGE });
  if (!keys.length) owed("start", START_USAGE, "at least one issue key");
  const fields = cutFields(given, requests);
  const byId = await idsOf("start", keys);
  const opened = answeredOr("start", await write("forge_release_batch.create",
    { data: { issueIds: [...byId.keys()], ...fields } }, undefined, true));
  console.log(`runId      ${opened.runId}`);
  console.log(`version    ${opened.version ?? "unread"}`);
  if (opened.versionChoice) console.log(`chose      ${opened.versionChoice.step}: ${opened.versionChoice.why}`);
  console.log(`roster     ${(opened.issueIds ?? []).map((id) => keyOf(byId, id)).join(", ") || "none"}`);
  if (opened.ownerDeadlineAt) console.log(`owner by   ${opened.ownerDeadlineAt}`);
  workedLines(opened);
  console.log(`Finish it once the deploy is serving: forge release-batch finish ${opened.runId} --commit <sha>`);
};

// cm:why a cut from inside the release working its roster queues no second job, and the answer names what works it (forge ISS-2352)
const workedLines = (opened) => {
  if (opened.alreadyWorking) console.log("already    this roster's release is already at work, so nothing was cut");
  const by = opened.workedBy;
  if (by?.kind === "run") console.log(`worked by  run ${by.runId}: no release job was queued; that run carries the batch`);
  if (by?.kind === "job") console.log(`worked by  release job ${by.jobId}, on this run`);
};

export const finish = async ([runId, ...rest]) => {
  if (!runId || runId.startsWith("--")) owed("finish", FINISH_USAGE, "the runId `forge release-batch start` printed");
  const { values: sites, rest: flagArgv } = pullRepeated(rest, "--site", "release-batch finish", { usage: FINISH_USAGE });
  const given = flags(flagArgv, "release-batch finish", [], { usage: FINISH_USAGE });
  const commit = filledOr("finish", FINISH_USAGE, given, "commit");
  // the run's account rides on its finish and shows on the release record (forge ISS-1334)
  const note = filledOr("finish", FINISH_USAGE, given, "note");
  const data = { ...(commit === undefined ? {} : { commit }), ...(note === undefined ? {} : { note }),
    ...sitesOf("finish", FINISH_USAGE, sites) };
  const answer = answeredOr("finish", await write("forge_release_batch.finish", { runId, data }, undefined, true));
  const id = answer.runId ?? runId;
  console.log(`runId      ${id}`);
  for (const line of finishLines(answer.finish)) console.log(line);
  finishOutcome(id, answer.finish ?? {}, commit);
};

/* The door answers before the job has done anything, so an attempt in flight is a success that names
   the read carrying the verdict; an attempt the tracker ended red, or a finish that left issues it
   could not close, is a failure the exit says rather than a line the caller has to notice. */
const finishOutcome = (id, done, commit) => {
  if (IN_FLIGHT.has(done.state)) {
    console.log("The tracker took this finish and a job is verifying the deploy and closing the roster; "
      + `nothing more needs to be sent. Read its verdict: forge release-batch status ${id}`);
    return;
  }
  if (done.state === "failed") {
    const refusal = done.refusal ?? {};
    fail(`release-batch finish: the tracker's attempt ended failed, so the batch did not finish.\n`
      + `  ${reasonSaid(refusal.code, refusal.reason)}\n`
      + "Sending finish again starts a new attempt, once that is cleared: "
      + `forge release-batch finish ${id}${commit === undefined ? "" : ` --commit ${commit}`}`);
  }
  const failed = done.state === "finished" ? done.failed ?? [] : [];
  if (failed.length) {
    fail(`release-batch finish: the tracker finished the batch and could not close ${failed.length} of its `
      + `issue(s):\n${failed.map((one) => `  ${one.id}: ${one.reason}`).join("\n")}\n`
      + "Each stands where the tracker left it; read one with forge issue <id>.");
  }
};

export const record = async (argv) => {
  const [keys, rest] = keysThen(argv);
  const { values: sites, rest: flagArgv } = pullRepeated(rest, "--site", "release-batch record", { usage: RECORD_USAGE });
  const given = flags(flagArgv, "release-batch record", [], { usage: RECORD_USAGE });
  if (!keys.length) owed("record", RECORD_USAGE, "at least one issue key");
  if (!given.commit?.trim()) owed("record", RECORD_USAGE, "--commit, the whole sha production is serving,");
  if (!given.account?.trim()) owed("record", RECORD_USAGE, "--account, how the release was performed and why not by a batch,");
  const providerRef = filledOr("record", RECORD_USAGE, given, "provider-ref");
  const byId = await idsOf("record", keys);
  const data = { issueIds: [...byId.keys()], commit: given.commit, account: given.account,
    ...(providerRef === undefined ? {} : { providerRef }), ...sitesOf("record", RECORD_USAGE, sites) };
  const done = answeredOr("record", await write("forge_release_batch.record", { data }, undefined, true));
  console.log(`runId      ${done.runId}`);
  console.log(`commit     ${done.commit}`);
  console.log(`verified   ${verifiedLine(done.verification, done.identity)}`);
  const closed = (done.closed ?? []).map((id) => keyOf(byId, id));
  console.log(`closed     ${closed.length} issue(s): ${closed.join(", ") || "none"}`);
  console.log(`Read it back: forge release-batch recorded ${done.runId}`);
  const failed = done.failed ?? [];
  if (failed.length) {
    fail(`release-batch record: the tracker recorded the release and could not close ${failed.length} of its `
      + `issue(s):\n${failed.map((one) => `  ${keyOf(byId, one.id)}: ${one.reason}`).join("\n")}`);
  }
};
