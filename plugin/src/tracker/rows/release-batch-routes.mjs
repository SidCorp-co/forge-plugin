/* The tracker's own release routes, raw: each answers with the shape its own REST surface already
   declares (ISS-764 in that repository) rather than one this CLI reprojects, which is the same
   reading `forge_coolify.*` takes of the platform's own words. `attempts` stays out, being the
   release agent's own ledger protocol; `method` is in, because core's deploy door refuses a run's
   deploy until the run has recorded one (RELEASE_NOTHING_RECORDED); `finish` is in, because an agent that performed a
   release has to be able to say so (ISS-1992). `record` is the route for a release performed
   outside a batch, and the only one here that closes issues: the tracker closes them on its own
   sanctioned path, so this CLI sends no status move of its own. Handed `one`, as coolify's rows are. */
import { filled } from "../answers/projections.mjs";

export const releaseBatchRoutes = ({ one }) => ({
  "forge_release_batch.readiness": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/release-readiness`),
    sends: [],
  },
  "forge_release_batch.roster": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/release-batches/roster`),
    sends: [],
  },
  "forge_release_batch.create": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/release-batches`, "POST",
      filled({ issueIds: args.data?.issueIds, version: args.data?.version, bump: args.data?.bump, name: args.data?.name,
        summary: args.data?.summary, changeRequests: args.data?.changeRequests, promotion: args.data?.promotion })),
    sends: ["data"],
  },
  "forge_release_batch.finish": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/release-batches/${args.runId}/finish`, "POST",
      filled({ commit: args.data?.commit, sites: args.data?.sites, note: args.data?.note })),
    sends: ["runId", "data"],
  },
  "forge_release_batch.record": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/release-records`, "POST",
      filled({ issueIds: args.data?.issueIds, commit: args.data?.commit, account: args.data?.account,
        providerRef: args.data?.providerRef, sites: args.data?.sites })),
    sends: ["data"],
  },
  "forge_release_batch.recorded": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/release-records/${args.runId}`),
    sends: ["runId"],
  },
  "forge_release_batch.active": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/release-batches/active`),
    sends: [],
  },
  "forge_release_batch.state": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/release-batches/${args.runId}/state`),
    sends: ["runId"],
  },
  "forge_release_batch.method": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/release-batches/${args.runId}/method`, "POST",
      filled({ skill: args.data?.skill, loaded: args.data?.loaded, detail: args.data?.detail })),
    sends: ["runId", "data"],
  },
  "forge_release_batch.abort": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/release-batches/${args.runId}/abort`, "POST",
      filled({ reason: args.data?.reason })),
    sends: ["runId", "data"],
  },
});
