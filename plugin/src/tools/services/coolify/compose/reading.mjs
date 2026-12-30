import { checkoutCompose } from "./checkout.mjs";
import { renderTable } from "../shape.mjs";

export const NOT_SERVED = "not served";
export const DECLARED = "declared";
export const DISABLED = "disabled";
export const NONE = "none in the compose";

// cm:why Coolify 4's API answers a compose application's status as one `<state>:<health>` and has no route for a service's own container; only the compose says what each service declares (ISS-176)
const SERVED_NOTE = "Coolify's API serves this application's status as a whole; no route it serves "
  + "answers a compose service's own state or health";

// cm:why docker_compose_raw is made visible only to a token that may read the resource's secrets (Coolify ApplicationsController removeSensitiveData)
const RAW_HIDDEN = "the API did not serve docker_compose_raw to this token, which Coolify shows only to "
  + "a token that may read secrets";

const meaningful = (line) => line.trim() !== "" && !line.trim().startsWith("#");

const indentOf = (line) => line.length - line.trimStart().length;

const KEY = /^\s*("[^"]+"|'[^']+'|[^\s:#][^:#]*?)\s*:(?:\s+(.*?))?\s*$/u;

const keyOf = (line) => {
  const found = KEY.exec(line.replace(/\s+#.*$/u, ""));
  if (!found) return null;
  return { name: found[1].replace(/^["']|["']$/gu, ""), rest: found[2] ?? "" };
};

const DISABLING = /^\s*(?:disable:\s*true|test:\s*\[?\s*["']?NONE["']?\s*\]?)\s*$/u;

const healthcheckIn = (body) => {
  const depth = body.length ? indentOf(body[0]) : 0;
  const at = body.findIndex((line) => indentOf(line) === depth && keyOf(line)?.name === "healthcheck");
  if (at < 0) {
    const inherits = body.some((line) => indentOf(line) === depth && ["<<", "extends"].includes(keyOf(line)?.name));
    return inherits ? "not read: the service takes keys from `<<` or `extends`, which this reading does not follow" : NONE;
  }
  const own = body.slice(at + 1);
  const end = own.findIndex((line) => indentOf(line) <= depth);
  const inside = end < 0 ? own : own.slice(0, end);
  return inside.some((line) => DISABLING.test(line)) || /^\s*\{\s*disable:\s*true\s*\}/u.test(keyOf(body[at]).rest)
    ? DISABLED : DECLARED;
};

const serviceBlocks = (lines) => {
  const depth = indentOf(lines[0]);
  const blocks = [];
  for (const line of lines) {
    if (indentOf(line) === depth) blocks.push({ head: line, body: [] });
    else blocks.at(-1).body.push(line);
  }
  return blocks;
};

export const composeServices = (text) => {
  const lines = String(text ?? "").split("\n").filter(meaningful);
  const start = lines.findIndex((line) => indentOf(line) === 0 && keyOf(line)?.name === "services");
  if (start < 0) return { unread: "it has no top-level `services:` key" };
  const end = lines.slice(start + 1).findIndex((line) => indentOf(line) === 0);
  const block = lines.slice(start + 1, end < 0 ? undefined : start + 1 + end);
  if (!block.length) return { unread: "its `services:` key holds no block of services" };
  const services = serviceBlocks(block).map(({ head, body }) => {
    const key = keyOf(head);
    if (!key) return { name: head.trim(), healthcheck: "not read: the line is not a `name:` key" };
    if (key.rest) return { name: key.name, healthcheck: "not read: the service is written inline" };
    return { name: key.name, healthcheck: healthcheckIn(body) };
  });
  return { services };
};

const composeText = (answer) => {
  if (typeof answer.docker_compose_raw === "string" && answer.docker_compose_raw.trim()) {
    return { text: answer.docker_compose_raw, source: "docker_compose_raw, as the API served it" };
  }
  const local = checkoutCompose(answer);
  return local.text ? { ...local, source: `${local.source}, as ${RAW_HIDDEN}` } : { missing: `${RAW_HIDDEN}, and ${local.missing}` };
};

const declaresNone = (healthcheck) => healthcheck === NONE || healthcheck === DISABLED;

const healthOf = (healthcheck) => (declaresNone(healthcheck) ? "no healthcheck declared" : NOT_SERVED);

const unknownBecause = (status, services) => {
  if (!String(status ?? "").endsWith(":unknown")) return null;
  if (!services) return "not read: the compose that would name the services without a healthcheck was not read";
  const bare = services.filter((one) => declaresNone(one.healthcheck)).map((one) => one.name);
  return bare.length
    ? `${bare.join(", ")} ${bare.length === 1 ? "declares" : "declare"} no healthcheck in the compose, so Coolify `
      + "has no health to read for it; an image's own HEALTHCHECK is not visible here"
    : "every service read declares a healthcheck, so the compose does not say why";
};

export const composeReading = (answer) => {
  if (!answer || typeof answer !== "object" || answer.build_pack !== "dockercompose") return null;
  const found = composeText(answer);
  const read = found.text ? composeServices(found.text) : null;
  const services = read?.services ?? null;
  const reading = {
    source: found.source ?? null,
    served: SERVED_NOTE,
    services: services
      ? services.map((one) => ({ service: one.name, state: NOT_SERVED, health: healthOf(one.healthcheck), healthcheck: one.healthcheck }))
      : NOT_SERVED,
  };
  if (!services) reading.why = found.missing ?? `${found.source} did not read as a compose: ${read.unread}`;
  const because = unknownBecause(answer.status, services);
  return because ? { ...reading, status_unknown_because: because } : reading;
};

export const composeLines = (reading) => {
  const lines = ["", `compose services  ← ${reading.source ?? NOT_SERVED}`, `  ${reading.served}`];
  if (Array.isArray(reading.services)) {
    lines.push(renderTable(reading.services, ["service", "state", "health", "healthcheck"]));
  } else {
    lines.push(`  services: ${NOT_SERVED} — ${reading.why}`);
  }
  if (reading.status_unknown_because) lines.push(`status unknown because: ${reading.status_unknown_because}`);
  return lines.join("\n");
};
