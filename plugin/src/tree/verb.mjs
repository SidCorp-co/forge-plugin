import { randomUUID } from "node:crypto";

import { fail } from "../resolve/settings.mjs";
import { flags, partition, wantsHelp } from "../resolve/flags.mjs";
import { bodyFrom } from "../resolve/payload.mjs";
import { helpOf, usageOf } from "../resolve/visibility.mjs";
import { didYouMean } from "../suggest.mjs";
import { SINK_KEY, sinkOf } from "./sink.mjs";

const core = () => import("./vendor/argument-tree.mjs");

const BODY = "<payload.json|@file|->";
const BODILESS = ["asks", "decisions", "unplaced"];
const NAMED = { sent: "ask", settle: "ask", archive: "node" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const doorUsage = (door) => `Usage: forge tree ${door} --room <id>${NAMED[door] ? ` --${NAMED[door]} <id>` : ""}`
  + `${BODILESS.includes(door) ? "" : ` [${BODY}]`}`;

const HOST = {
  room: {
    usage: "Usage: forge tree room --shape <group|direct> --adapter <name> --scope <uuid,...> [--id <uuid>] [--siblings <room id,...>]",
    needs: ["shape", "adapter", "scope"],
    admit: (asked) => ({ id: asked.id ?? randomUUID(), shape: asked.shape, adapter: asked.adapter,
      scope: listOf(asked.scope), ...(asked.siblings ? { siblings: listOf(asked.siblings) } : {}) }),
    into: "addRoom",
  },
  person: {
    usage: "Usage: forge tree person --room <id> --participant <id> [--user <uuid>] [--key <external key>] [--label <name>]",
    needs: ["room", "participant"],
    admit: (asked) => ({ conversation: asked.room, participantId: asked.participant, userId: asked.user ?? null,
      externalKey: asked.key ?? null, label: asked.label ?? null }),
    into: "addPerson",
  },
  message: {
    usage: `Usage: forge tree message <file|@file|-> --room <id> --seq <n> --role <user|assistant> [--id <uuid>] [--author-user <uuid>] [--author-key <key>] [--author-label <name>]`,
    needs: ["room", "seq", "role"],
    admit: (asked, content) => ({ id: asked.id ?? randomUUID(), conversation: asked.room, seq: seqOf(asked.seq),
      role: roleOf(asked.role), content, authorUserId: asked["author-user"] ?? null,
      authorKey: asked["author-key"] ?? null, authorLabel: asked["author-label"] ?? null }),
    into: "addMessage",
  },
};

const SUBJECTS = (doors) => [...doors, ...Object.keys(HOST), "sink"];

const listOf = (given) => given.split(",").map((one) => one.trim()).filter(Boolean);

const seqOf = (given) => {
  const seq = Number(given);
  return Number.isInteger(seq) && seq > 0 ? seq : fail(`forge tree message: --seq is the message's place in its room, a whole number from 1, not \`${given}\`. Nothing was admitted.`);
};

const roleOf = (given) => (["user", "assistant"].includes(given) ? given
  : fail(`forge tree message: --role is user or assistant, not \`${given}\`. Nothing was admitted.`));

const shown = (value) => console.log(JSON.stringify(value, null, 2));

const opened = async (sink) => {
  if (sink.refused) fail(sink.refused);
  return sink.open();
};

const payloadOf = async (given, door) => {
  if (given === undefined) return undefined;
  const text = await bodyFrom(given);
  try {
    return JSON.parse(text);
  } catch (error) {
    return fail(`forge tree ${door}: the payload is no JSON (${error.message}). Nothing was sent.`);
  }
};

const refusedSaid = (door, sink, refusals) => [
  `forge tree ${door}: the ${sink.name} sink refused it, in core's words. Nothing was written.`,
  ...refusals.map((one) => `  ${one.code} at ${one.path || "/"}: ${one.detail}`),
].join("\n");

const ranDoor = async (door, positionals, flagArgv, sink) => {
  const usage = doorUsage(door);
  const asked = flags(flagArgv, "tree", [], { usage });
  const owed = ["room", ...(NAMED[door] ? [NAMED[door]] : [])].find((name) => asked[name] === undefined);
  if (owed) fail(`forge tree ${door}: --${owed} is owed, naming the ${owed} this door is about. ${usage}`);
  if (positionals.length > (BODILESS.includes(door) ? 0 : 1)) fail(`forge tree ${door}: one payload at most, and \`${positionals.join(" ")}\` is more. ${usage}`);
  const payload = await payloadOf(positionals[0], door);
  const held = await opened(sink);
  const { createToolset } = await core();
  let outcome;
  try {
    outcome = await createToolset(held.port)
      .call({ conversation: asked.room, actor: "forge tree" }, { door, payload, askId: asked.ask, node: asked.node });
  } finally {
    held.close();
  }
  return outcome.ok ? shown(outcome.value) : fail(refusedSaid(door, held, outcome.refusals));
};

const uuidOwed = (subject, asked) => {
  if (asked.id !== undefined && !UUID.test(asked.id)) {
    fail(`forge tree ${subject}: --id is a uuid, as every door names a ${subject} by one, not \`${asked.id}\`. Nothing was admitted.`);
  }
};

const admitted = async (subject, positionals, flagArgv, sink) => {
  const row = HOST[subject];
  const asked = flags(flagArgv, "tree", [], { usage: row.usage });
  const owed = row.needs.find((name) => asked[name] === undefined);
  if (owed) fail(`forge tree ${subject}: --${owed} is owed. ${row.usage}`);
  uuidOwed(subject, asked);
  const bodied = subject === "message";
  if (positionals.length !== (bodied ? 1 : 0)) fail(`forge tree ${subject}: ${bodied ? "one body, the message's text" : "no positional"}, not \`${positionals.join(" ") || "none"}\`. ${row.usage}`);
  if (sink.refused) fail(sink.refused);
  if (sink.name !== "local") {
    fail(`forge tree ${subject}: the ${sink.name} sink's rooms, people and messages are Forge's own conversation tables, `
      + "which its chat adapter fills, so nothing is admitted from here. Nothing was sent.");
  }
  const record = row.admit(asked, bodied ? (await bodyFrom(positionals[0])).replace(/\n+$/u, "") : undefined);
  const held = await sink.open();
  try {
    held.host[row.into](record);
  } finally {
    held.close();
  }
  return shown(record);
};

const sinkSaid = async (sink) => {
  const held = await opened(sink);
  held.close();
  console.log(`${held.name} — ${held.where}  ← ${SINK_KEY} in ${sink.from}`);
};

const helpSaid = async (subject) => {
  const { TREE_TOOL_DOORS } = await core();
  if (subject && TREE_TOOL_DOORS.includes(subject)) return console.log(doorUsage(subject));
  if (subject && HOST[subject]) return console.log(HOST[subject].usage);
  return console.log([helpOf("tree"), "",
    `The doors are core's own (forge-core REQ-144), loaded from it: ${TREE_TOOL_DOORS.join(", ")}.`,
    "Each takes the room and, where it has one, the body core's door takes; `forge tree <door> -h` prints its line.",
    "room, person and message admit what a door reads to the local store; on Forge its chat adapter fills them.",
    "The meaning of a message is the caller's reading, made with the receiver's guide (`forge guide channel-tree`): nothing here classifies one.",
    `Which sink answers is ${SINK_KEY} in this project's file, \`forge doctor\` prints it, and none set refuses every door.`,
  ].join("\n"));
};

export const tree = async (argv) => {
  const [subject, ...rest] = argv;
  if (wantsHelp(argv)) return helpSaid(null);
  if (wantsHelp(rest)) return helpSaid(subject);
  const { positionals, flagArgv } = partition(rest, [], { verb: "tree", usage: usageOf("tree") });
  const sink = sinkOf();
  if (subject === "sink" && !positionals.length && !flagArgv.length) return sinkSaid(sink);
  if (HOST[subject]) return admitted(subject, positionals, flagArgv, sink);
  const { TREE_TOOL_DOORS } = await core();
  if (TREE_TOOL_DOORS.includes(subject)) return ranDoor(subject, positionals, flagArgv, sink);
  return fail(subject === undefined || subject === "sink" ? usageOf("tree")
    : didYouMean("door", subject, SUBJECTS(TREE_TOOL_DOORS), "`forge tree -h` lists them."));
};

tree.answersHelp = true;
