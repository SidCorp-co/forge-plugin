/* The tracker's own binding of the deployment platform to this project, as declared rows: the path
   names the project and nothing here names a Coolify instance or reads a file this checkout carries.
   Its own file to keep `routes.mjs` within one reading, and handed the two helpers it builds with
   rather than copying them, so there is still one `one` and one `query`. docs/cli/one-transport.md. */
import { filled } from "../answers/projections.mjs";

/* Five rows the MCP surface carries and three it does not. The deploy, cancel and the three reads are
   `forge_coolify.*` the tracker tool answers as actions, and three more are on no project-scoped route
   at all; core keeps no rollback (ISS-1638). The env trio core's ISS-827 added is CLI-only: `forge
   coolify env` sends it over this transport, and MCP delivery being REST (MCP_DELIVERY_IS_REST names
   the env route), it is not in `TRACKER_SERVED` and so not an MCP action. The rows that act declare
   `writes`, so a transient answer is not sent again under them. */
export const coolifyRoutes = ({ one, query }) => ({
  "forge_coolify.list": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/integrations/coolify`),
    sends: [],
  },
  "forge_coolify.targets": {
    project: true,
    requests: (args, project) =>
      one(`/projects/${project}/integrations/coolify/targets${query({ integrationId: args.integrationId })}`),
    sends: ["integrationId"],
  },
  "forge_coolify.status": {
    project: true,
    requests: (args, project) =>
      one(`/projects/${project}/integrations/coolify/status${query({ integrationId: args.integrationId })}`),
    sends: ["integrationId"],
  },
  /* The body is the route's own strict object: a key it does not declare refuses the whole call at
     its end, so `filled` is what keeps an argument nobody gave out of it. */
  "forge_coolify.deploy": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/integrations/coolify/deploy`, "POST",
      filled({ issueId: args.issueId, pipelineRunId: args.pipelineRunId, integrationId: args.integrationId })),
    sends: ["issueId", "pipelineRunId", "integrationId"],
  },
  "forge_coolify.cancel": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/integrations/coolify/cancel`, "POST",
      filled({ integrationId: args.integrationId, deploymentUuid: args.deploymentUuid })),
    sends: ["integrationId", "deploymentUuid"],
  },
  /* `key` rides the path and so is declared sent though no body carries it, and `value` is the one
     field core reads off a PUT that a DELETE does not (ISS-47). */
  "forge_coolify.env_list": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/integrations/coolify/env`
      + query({ integrationId: args.integrationId, resourceUuid: args.resourceUuid })),
    sends: ["integrationId", "resourceUuid"],
  },
  "forge_coolify.env_set": {
    project: true,
    writes: true,
    requests: (args, project) => one(
      `/projects/${project}/integrations/coolify/env/${encodeURIComponent(args.key)}`, "PUT",
      filled({ value: args.value, integrationId: args.integrationId, resourceUuid: args.resourceUuid,
        redeploy: args.redeploy })),
    sends: ["key", "value", "integrationId", "resourceUuid", "redeploy"],
  },
  "forge_coolify.env_delete": {
    project: true,
    writes: true,
    requests: (args, project) => one(
      `/projects/${project}/integrations/coolify/env/${encodeURIComponent(args.key)}`, "DELETE",
      filled({ integrationId: args.integrationId, resourceUuid: args.resourceUuid, redeploy: args.redeploy })),
    sends: ["key", "integrationId", "resourceUuid", "redeploy"],
  },
  ...resourceRoutes({ one, query }),
});

/* A number typed as a flag arrives a string, and core's strict bodies take a number. */
const num = (value) => (value === undefined ? undefined : Number(value));
const some = (held) => (Object.keys(filled(held)).length ? filled(held) : undefined);
const health = (args) => some({
  enabled: args.healthEnabled === undefined ? (args.healthPath === undefined ? undefined : true)
    : args.healthEnabled === "on",
  path: args.healthPath, port: num(args.healthPort), intervalSeconds: num(args.healthInterval),
});
const rolling = (args) => some({ drainSeconds: num(args.drainSeconds), stopGraceSeconds: num(args.stopGraceSeconds) });
const at = (project, tail) => `/projects/${project}/integrations/coolify/${tail}`;
const seg = (value) => encodeURIComponent(value ?? "");

/* Core's ISS-2427 doors past an existing target: an application made from a bound one, a bound
   application's health check and rolling replace, a bound database's backups and a restore into a
   scratch one. CLI-only groups like env, so not MCP actions; the rows that act declare `writes`. */
const resourceRoutes = ({ one, query }) => ({
  "forge_coolify.template_create": {
    project: true,
    writes: true,
    requests: (args, project) => one(at(project, "applications/templated"), "POST", filled({
      integrationId: args.integrationId, from: args.from, name: args.name, label: args.label,
      domains: args.domains?.split(",").map((one) => one.trim()).filter(Boolean), server: args.server,
      healthCheck: health(args), rolling: rolling(args),
    })),
    sends: ["integrationId", "from", "name", "label", "domains", "server", "healthPath", "healthPort",
      "drainSeconds"],
  },
  "forge_coolify.settings_get": {
    project: true,
    requests: (args, project) => one(at(project, "settings")
      + query({ integrationId: args.integrationId, resourceUuid: args.resourceUuid })),
    sends: ["integrationId", "resourceUuid"],
  },
  "forge_coolify.settings_set": {
    project: true,
    writes: true,
    requests: (args, project) => one(at(project, "settings"), "PATCH", filled({
      integrationId: args.integrationId, resourceUuid: args.resourceUuid, healthCheck: health(args),
      rolling: rolling(args),
    })),
    sends: ["integrationId", "resourceUuid", "healthEnabled", "healthPath", "healthPort", "healthInterval",
      "drainSeconds", "stopGraceSeconds"],
  },
  "forge_coolify.backup_list": {
    project: true,
    requests: (args, project) => one(at(project, "backups")
      + query({ integrationId: args.integrationId, database: args.database })),
    sends: ["integrationId", "database"],
  },
  "forge_coolify.backup_create": {
    project: true,
    writes: true,
    requests: (args, project) => one(at(project, "backups"), "POST", filled({
      integrationId: args.integrationId, database: args.database, frequency: args.frequency,
      runNow: args.runNow, keepLocally: some({ amount: num(args.keepAmount) }),
    })),
    sends: ["integrationId", "database", "frequency", "runNow", "keepAmount"],
  },
  "forge_coolify.backup_run": {
    project: true,
    writes: true,
    requests: (args, project) => one(at(project, `backups/${seg(args.backup)}/run`), "POST",
      filled({ integrationId: args.integrationId, database: args.database })),
    sends: ["integrationId", "database", "backup"],
  },
  "forge_coolify.backup_runs": {
    project: true,
    requests: (args, project) => one(at(project, `backups/${seg(args.backup)}/runs`)
      + query({ integrationId: args.integrationId, database: args.database })),
    sends: ["integrationId", "database", "backup"],
  },
  "forge_coolify.restore_start": {
    project: true,
    writes: true,
    requests: (args, project) => one(at(project, "restores"), "POST", filled({
      integrationId: args.integrationId, database: args.database, backup: args.backup, run: args.run,
      into: args.into, postgresDatabase: args.postgresDatabase, createDatabase: args.createDatabase,
    })),
    sends: ["integrationId", "database", "backup", "run", "into", "postgresDatabase", "createDatabase"],
  },
  "forge_coolify.restore_status": {
    project: true,
    requests: (args, project) => one(at(project, `restores/${seg(args.activityId)}`)
      + query({ integrationId: args.integrationId, into: args.into })),
    sends: ["integrationId", "into", "activityId"],
  },
});
