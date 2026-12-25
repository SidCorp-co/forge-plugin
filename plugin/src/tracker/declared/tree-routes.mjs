// cm:edge contract -> forge-core @forge/contracts/conversation-tree, CONVERSATION_TREE_ROUTES — one row per door of a room's tree, at core's path and in core's query words; each answers raw, as the receiver does
const at = (room, rest) => `/conversations/${encodeURIComponent(room)}/tree/${rest}`;

const queried = (pairs) => {
  const held = new URLSearchParams();
  for (const [name, value] of pairs) if (value !== undefined && value !== null) held.append(name, String(value));
  const text = held.toString();
  return text ? `?${text}` : "";
};

const posted = (one, rest, named = []) => ({
  writes: true,
  requests: (args) => one(at(args.room, rest(args)), "POST", args.data),
  sends: ["room", ...named, "data"],
});

const onAsk = (step) => (args) => `asks/${encodeURIComponent(args.askId)}/${step}`;

export const treeRoutes = ({ one }) => ({
  "forge_tree.place": posted(one, () => "place"),
  "forge_tree.ask": posted(one, () => "asks"),
  "forge_tree.sent": posted(one, onAsk("sent"), ["askId"]),
  "forge_tree.settle": posted(one, onAsk("settle"), ["askId"]),
  "forge_tree.decision": posted(one, () => "decisions"),
  "forge_tree.archive": posted(one, (args) => `nodes/${encodeURIComponent(args.node)}/archive`, ["node"]),
  "forge_tree.nodes": {
    requests: (args) => one(at(args.room, `nodes${queried([...(args.state ?? []).map((state) => ["state", state]),
      ["archived", args.archived], ["across", args.across]])}`)),
    sends: ["room", "state", "archived", "across"],
  },
  "forge_tree.branch": {
    requests: (args) => one(at(args.room, `branch${queried([["message", args.message], ["node", args.node], ["archived", args.archived]])}`)),
    sends: ["room", "message", "node", "archived"],
  },
  "forge_tree.precedents": {
    requests: (args) => one(at(args.room, `precedents${queried([["kind", args.kind], ["subject", args.subject],
      ["person", args.person], ["project", args.project]])}`)),
    sends: ["room", "kind", "subject", "person", "project"],
  },
  "forge_tree.asks": { requests: (args) => one(at(args.room, "asks")), sends: ["room"] },
  "forge_tree.decisions": { requests: (args) => one(at(args.room, "decisions")), sends: ["room"] },
  "forge_tree.unplaced": { requests: (args) => one(at(args.room, "unplaced")), sends: ["room"] },
});
