import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

import { enumScope, fromProject, ownProjectFilePath } from "../resolve/settings.mjs";
import { valuesOf } from "../resolve/project/enum-keys.mjs";

export const SINK_KEY = "treeSink";

const CHOOSE = valuesOf(SINK_KEY).map((one) => `\`forge doctor --set ${SINK_KEY}=${one}\``).join(" or ");

const localStorePath = () => {
  const own = ownProjectFilePath();
  return own === null ? null : join(dirname(own), "tree.sqlite");
};

const sinkRefusal = (scope) => {
  const held = scope.unknown === undefined
    ? `sets no ${SINK_KEY} in ${scope.from ?? fromProject()}`
    : `sets ${SINK_KEY} to \`${scope.unknown}\` in ${scope.from ?? fromProject()}, which is neither ${valuesOf(SINK_KEY).join(" nor ")}`;
  return `forge tree: this project ${held}, so no sink holds its tree and nothing is routed to Forge or to a `
    + `local store unasked. Nothing was written. Choose one: ${CHOOSE}.`;
};

const opened = {
  local: async () => {
    const path = localStorePath();
    mkdirSync(dirname(path), { recursive: true });
    const { createLocalSink } = await import("./vendor/argument-tree.mjs");
    const sink = createLocalSink({ path });
    return { name: "local", where: path, port: sink, host: sink, close: () => sink.close() };
  },
  forge: async () => {
    const [{ forgePort }, { restBase }] = await Promise.all([import("./forge-port.mjs"), import("../tracker/rest.mjs")]);
    return { name: "forge", where: restBase(), port: forgePort(), host: null, close: () => {} };
  },
};

export const sinkOf = (scope = enumScope(SINK_KEY)) => {
  const open = scope.unknown === undefined && scope.value !== null ? opened[scope.value] : null;
  return open ? { open, name: scope.value, from: scope.from } : { refused: sinkRefusal(scope) };
};
