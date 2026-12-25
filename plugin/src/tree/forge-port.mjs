import { fail } from "../resolve/settings.mjs";
import { tried } from "../tracker/rest.mjs";

// cm:why core's tree doors answer a refusal as `error.refusals`, each `{ code, path, detail }`, so those are the refusals the toolset hands back; an answer with none is the transport's own failure, said as it came
const outcomeOf = (answer, take = (value) => value) => {
  if (answer?.refused === undefined) return { ok: true, value: take(answer) };
  if (Array.isArray(answer.refusals) && answer.refusals.length) return { ok: false, refusals: answer.refusals };
  return fail(answer.refused);
};

const sent = async (key, args, take) => outcomeOf(await tried(key, args), take);

// cm:edge contract -> plugin/src/tree/vendor/argument-tree.mjs — core's TreePort: the list doors of the Forge receiver answer `{ nodes }`, `{ asks }` and `{ decisions }`, and the port answers the list itself
export const forgePort = () => ({
  place: (call, data) => sent("forge_tree.place", { room: call.conversation, data }),
  reserveAsk: (call, data) => sent("forge_tree.ask", { room: call.conversation, data }),
  markAskSent: (call, askId, data) => sent("forge_tree.sent", { room: call.conversation, askId, data }),
  settleAsk: (call, askId, data) => sent("forge_tree.settle", { room: call.conversation, askId, data }),
  recordDecision: (call, data) => sent("forge_tree.decision", { room: call.conversation, data }),
  markArchive: (call, node, data) => sent("forge_tree.archive", { room: call.conversation, node, data }),
  readNodes: (call, { states, archived, across }) =>
    sent("forge_tree.nodes", { room: call.conversation, state: states, archived, across }, (body) => body.nodes),
  readOpenAsks: (call) => sent("forge_tree.asks", { room: call.conversation }, (body) => body.asks),
  readDecisions: (call) => sent("forge_tree.decisions", { room: call.conversation }, (body) => body.decisions),
  readUnplaced: (call) => sent("forge_tree.unplaced", { room: call.conversation }),
  readBranch: (call, by, { archived } = {}) => sent("forge_tree.branch", { room: call.conversation, ...by, archived }),
  readPrecedents: (call, query) => sent("forge_tree.precedents", { room: call.conversation, ...query }),
});
