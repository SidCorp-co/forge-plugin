/* One declared table: the route each tool action takes, and which shaper in answers/projections.mjs
   its answer goes through. Pure — it builds requests and reads bodies and makes none, which is what
   lets the captured pairs under plugin/test/fixtures/rest judge it. docs/cli/one-transport.md. */

import { mimeFor } from "../wire/upload-mimes.mjs";
import { COLLECTIONS, DECLARES, FILTERS, declaredFor } from "./declared/declares.mjs";
import { coolifyRoutes } from "./declared/coolify-routes.mjs";
import { searchRoutes } from "./declared/search-routes.mjs";
import { treeRoutes } from "./declared/tree-routes.mjs";
import { ISSUE_STATUSES, LEGACY_STATUSES, statusOfPlace } from "./declared/issue-machine.mjs";
import { refuse } from "../refusal.mjs";
import { PROJECT_ROW, attachmentOf, attributedOf, browseOf, citingOf, commentOf, configOf, eventsOf,
  filled, issueOf, labelOf, paged, pick, projectOf, rowsIn, threadOf, writtenRow } from "./answers/projections.mjs";

const PAGE = ({ page }) => page;

/** Read through here, never off the row: a default only the transport sees is one no capture can. */
export const answersOf = (row) => row?.answers ?? PAGE;

export { DECLARES, declaredFor };

const WIRE_FILTERS = Object.keys(FILTERS).filter((name) => FILTERS[name] === "wire");

const query = (pairs) => {
  const held = new URLSearchParams();
  for (const [key, value] of Object.entries(pairs)) {
    if (value !== undefined && value !== null && value !== "") held.set(key, String(value));
  }
  const text = held.toString();
  return text ? `?${text}` : "";
};

/* The order the tool answered in, and a verb printing a page prints what it put there. */
const ORDER = "updatedAt:desc";

/* A filter on the wire is in the tracker's words; the walk narrows back to the place (`issues.mjs`). */
const onWire = (name, value) => (name === "status" && value ? statusOfPlace(value) : value);

/* The one door every status move goes out through, so a name core does not hold never reaches it: a
   legacy status is refused ISSUE_STATUS_LEGACY there, and a place inside `in_progress` is the status
   and then a step, which the caller writes as two. Refused here naming the status core holds. A
   request built with no status at all — the shape a reader of the table derives a path from — names
   no move, and core refuses a transition sent without one by itself. */
const toStatusOf = (status) => {
  if (status === undefined || ISSUE_STATUSES.includes(status)) return status;
  const took = LEGACY_STATUSES[status] ?? (ISSUE_STATUSES.includes(statusOfPlace(status)) ? status : null);
  return refuse(`\`${status}\` is no status core holds, so no move to it was sent: core refuses a legacy name `
    + `ISSUE_STATUS_LEGACY and holds ${ISSUE_STATUSES.join(", ")}.${took ? ` The place that took it over is `
      + `\`${took}\`, which is \`${statusOfPlace(took)}\` and then its work step.` : ""}`);
};

const listQuery = (args) => query({
  q: args.filters?.search,
  limit: args.limit,
  offset: args.offset,
  sort: ORDER,
  ...Object.fromEntries(WIRE_FILTERS.map((name) => [name, onWire(name, args.filters?.[name])])),
});

/* The search route with each row's module attributions — the list route refuses `withModules` — and
   a set of statuses repeated rather than joined, which is how the route takes one. */
const attributedQuery = (args) => {
  const held = new URLSearchParams({ withModules: "true", sort: ORDER });
  for (const status of new Set((args.statuses ?? []).map(statusOfPlace))) held.append("status", status);
  for (const status of args.statusNot ?? []) {
    if (statusOfPlace(status) === status) held.append("statusNot", status);
  }
  return `?${held.toString()}${query({ module: args.module, limit: args.limit, offset: args.offset }).replace("?", "&")}`;
};

/* Two routes, one query: the search route narrows on the same columns, and a search that dropped
   them printed closed rows as a whole answer to `--status open` (codex F2). */
const issueList = (args, project) => {
  const where = args.filters?.search ? "issues/search" : "issues";
  return { page: { path: `/projects/${project}/${where}${listQuery(args)}` } };
};

const one = (path, method = "GET", body) => ({ page: filled({ path, method, body }) });

/* Which separate requests ride with the row, never a projection of it: the row comes back whole, so a
   list naming neither asks for the row alone and a name outside these two narrows nothing (ISS-588). */
export const ISSUE_PARTS = ["relations", "attachments"];

export const partsAmong = (names) => (names ?? []).filter((name) => ISSUE_PARTS.includes(name));

const asked = (args, name) => !args.fields || args.fields.includes(name);

/* Every row: which requests it makes, what its answer is, and whether it may be sent twice. A row
   with more than one request names them, and the caller makes them together. */
export const ROUTES = {
  "forge_issues.list": {
    project: true,
    requests: issueList,
    answers: ({ page }) => paged(page, "issues", rowsIn(page, "items").map(browseOf)),
    sends: ["limit", "offset", "filters"],
  },
  /* One wire route, two actions: a projection chosen at the call is one no capture can pin. */
  "forge_issues.citing": {
    project: true,
    requests: issueList,
    answers: ({ page }) => paged(page, "issues", rowsIn(page, "items").map(citingOf)),
    sends: ["limit", "offset", "filters"],
  },
  "forge_issues.at": {
    project: true,
    requests: (args, project) => ({
      page: { path: `/projects/${project}/issues${query({ limit: 1, offset: args.offset, sort: "createdAt:asc" })}` },
    }),
    answers: ({ page }) => ({
      row: rowsIn(page, "items").map(browseOf)[0] ?? null,
      total: Number(page?.total ?? 0),
    }),
    sends: ["offset"],
  },
  /* The key's own document, read off the tracker's exact `key` filter: no assumption that a key's
     number is the row's age-rank, which a batch creates keys out of (ISS-16). */
  "forge_issues.by_key": {
    project: true,
    requests: (args, project) => ({
      page: { path: `/projects/${project}/issues${query({ key: args.key, limit: 1 })}` },
    }),
    answers: ({ page }) => ({ row: rowsIn(page, "items").map(browseOf)[0] ?? null }),
    sends: ["key"],
  },
  "forge_issues.get": {
    requests: (args) => filled({
      issue: { path: `/issues/${args.documentId}` },
      dependencies: asked(args, "relations") ? { path: `/issues/${args.documentId}/dependencies` } : undefined,
      attachments: asked(args, "attachments") ? { path: `/issues/${args.documentId}/attachments` } : undefined,
    }),
    answers: issueOf,
    sends: ["documentId", "fields"],
    honours: { fields: ISSUE_PARTS },
  },
  "forge_issues.create": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/issues`, "POST", args.data),
    answers: writtenRow,
    sends: ["data"],
  },
  /* `expect` rides beside `data` and never inside it: it is a precondition on the write and not a field of the issue, and one folded into the body would be read back as a field by everything that lists what an update wrote. */
  "forge_issues.update": {
    writes: true,
    requests: (args) => one(`/issues/${args.documentId}`, "PATCH",
      args.expect ? { ...args.data, expect: args.expect } : args.data),
    answers: writtenRow,
    sends: ["documentId", "data", "expect"],
  },
  /* One issue's standing, `@forge/contracts/issue-machine:issueMovesFrom` among its keys. Raw, as
     the tracker answers it: the one key read is `moves`. */
  "forge_issues.moves": {
    project: true,
    requests: (args, project) => ({
      page: { path: `/projects/${project}/issues/standing/${encodeURIComponent(args.key ?? "")}` },
    }),
    sends: ["key"],
  },
  /* The build a verdict on the issue counts on, `{ sha, source, version, basis }`, read raw by the judge brief (ISS-103). */
  "forge_issues.judged_build": {
    requests: (args) => ({ page: { path: `/issues/${args.documentId}/judged-build` } }),
    sends: ["documentId"],
  },
  /* Read raw for `flow/earned/core-verdicts.mjs`, which says why. */
  "forge_issues.criteria": {
    requests: (args) => ({ page: { path: `/issues/${args.documentId}/criteria` } }),
    sends: ["documentId"],
  },
  /* The issue's design and core's standing check on it: `{ design, check: { passed, code, gaps:
     [{ part }], detail }, moduleScope }`, read by `flow/earned/core-design.mjs`, which says why. */
  "forge_issues.design": {
    requests: (args) => ({ page: { path: `/issues/${args.documentId}/design` } }),
    sends: ["documentId"],
  },
  /* What `forge record design` writes to replace the whole design (its revision bumps core-side),
     `@forge/contracts/issue-design:recordDesignRequestSchema` its shape; `flow/record/design/kind.mjs`
     holds the kind and its refusals. */
  "forge_issues.record_design": {
    writes: true,
    requests: (args) => one(`/issues/${args.documentId}/design`, "PUT", args.data),
    sends: ["documentId", "data"],
  },
  "forge_issues.transition": {
    writes: true,
    requests: (args) => one(`/issues/${args.documentId}/transition`, "POST",
      { toStatus: toStatusOf(args.data?.status), ...filled({ ...args.data, status: undefined }) }),
    answers: writtenRow,
    sends: ["documentId", "data"],
  },
  /* The door `tools/feedback.mjs` files through (REQ-47). Raw: the reply's item key is read. */
  "forge_feedback.submit": {
    writes: true,
    account: true,
    requests: (args) => one("/forge/feedback", "POST", args.data),
    sends: ["data"],
  },
  // cm:why a project's own Feedback lane (`POST /projects/<id>/feedback`), beside the Forge-home door above: `forge product-feedback` files a finding about the product, which is not an issue
  "forge_project_feedback.submit": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/feedback`, "POST", args.data),
    sends: ["data"],
  },
  "forge_issues.mark_merged": {
    writes: true,
    requests: (args) => one(`/issues/${args.data?.issueId}/merge`, "POST",
      filled({ target: args.data?.target, mergedAt: args.data?.mergedAt, note: args.data?.note,
        commit: args.data?.commit, landing: args.data?.landing, criteria: args.data?.criteria })),
    sends: ["data"],
  },
  "forge_issues.review": {
    writes: true,
    requests: (args) => one(`/issues/${args.documentId}/review`, "POST", args.data),
    sends: ["documentId", "data"],
  },
  /* The verdict door `forge record verdict --probe` writes through; why is `flow/record/verdict/door.mjs`'s
     (ISS-7). Raw: `duplicate` and `notCounted` are read off the body, as `review` reads none. */
  "forge_issues.verdicts": { writes: true, requests: (args) => one(`/issues/${args.documentId}/verdicts`, "POST", args.data), sends: ["documentId", "data"] },
  "forge_issues.unmark": {
    writes: true,
    requests: (args) => one(`/issues/${args.data?.issueId}/merge`, "DELETE", filled({ reason: args.data?.reason, note: args.data?.note })),
    sends: ["data"],
  },
  /* The edge store, on the issue's own route: `documentId` is the issue that DEPENDS and
     `data.dependsOnId` the one it depends on, so the edge lands as `(from = dependsOnId, to =
     documentId)` and reads back on `documentId` as `blockedBy`. */
  "forge_issues.link": {
    writes: true,
    requests: (args) => one(`/issues/${args.documentId}/dependencies`, "POST", args.data),
    sends: ["documentId", "data"],
  },
  "forge_issues.unlink_edge": {
    writes: true,
    requests: (args) => one(`/issues/${args.documentId}/dependencies/${args.edgeId}`, "DELETE"),
    sends: ["documentId", "edgeId"],
  },
  /* The status history, a project's and one issue's, newest first: `before` is the cursor the answer's
     `nextBefore` hands back, and an update event's payload carries the whole field it wrote, so an
     event travels as the names a reader of a transition wants and nothing more. */
  "forge_issues.activity": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/activity${query({ type: "issue", limit: args.limit, before: args.before })}`),
    answers: eventsOf,
    sends: ["limit", "before"],
  },
  "forge_issues.issue_activity": {
    requests: (args) => one(`/issues/${args.documentId}/activity${query({ limit: args.limit, before: args.before })}`),
    answers: eventsOf,
    sends: ["documentId", "limit", "before"],
  },
  "forge_issues.attributed": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/issues/search${attributedQuery(args)}`),
    answers: ({ page }) => paged(page, "issues", rowsIn(page, "items").map(attributedOf)),
    sends: ["limit", "offset", "statuses", "statusNot", "module"],
  },
  /* The project's labels, a module being one kind; the delete is refused while an issue carries it. */
  "forge_labels.list": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/labels`),
    answers: ({ page }) => ({ labels: rowsIn(page, "items").map(labelOf) }),
    sends: [],
  },
  "forge_labels.create": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/labels`, "POST", args.data),
    answers: ({ page }) => labelOf(page),
    sends: ["data"],
  },
  "forge_labels.update": {
    writes: true,
    requests: (args) => one(`/labels/${args.labelId}`, "PATCH", args.data),
    answers: ({ page }) => labelOf(page),
    sends: ["labelId", "data"],
  },
  "forge_labels.delete": {
    writes: true,
    requests: (args) => one(`/labels/${args.labelId}`, "DELETE"),
    sends: ["labelId"],
  },
  "forge_comments.list": {
    requests: (args) => one(`/issues/${args.filters?.issue}/comments${query({ cursor: args.filters?.cursor })}`),
    answers: ({ page }) => threadOf(page),
    sends: ["filters"],
  },
  "forge_comments.create": {
    writes: true,
    requests: (args) => one(`/issues/${args.data?.issue}/comments`, "POST",
      filled({ body: args.data?.body, parentId: args.data?.parentId, intent: args.data?.intent })),
    answers: ({ page }) => commentOf(page),
    sends: ["data"],
  },
  /* Core's own question row, answered as it came: `forge record question` reads its id, its status
     and its options' labels, and nothing else (docs/cli/record-question.md). */
  "forge_questions.list": {
    requests: (args) => one(`/questions${query({ issueId: args.issueId })}`),
    sends: ["issueId"],
  },
  "forge_questions.ask": {
    writes: true,
    requests: (args) => one("/questions", "POST", args.data),
    sends: ["data"],
  },
  "forge_knowledge.get": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/knowledge/${args.slug}`),
    sends: ["slug"],
  },
  "forge_knowledge.list": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/knowledge${query({ kind: args.kindFilter, injection: args.injectionFilter })}`),
    sends: ["kindFilter", "injectionFilter"],
  },
  "forge_knowledge.upsert": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/knowledge/${args.slug}`, "PUT",
      filled({ ...args, action: undefined, slug: undefined, projectId: undefined })),
    sends: ["slug", "title", "body", "kind", "injection", "confidence", "authoredBy", "metadata",
      "source", "scope", "recheckWhen"],
  },
  "forge_knowledge.delete": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/knowledge/${args.slug}`, "DELETE"),
    sends: ["slug"],
  },
  ...coolifyRoutes({ one, query }),
  ...searchRoutes({ one }),
  ...treeRoutes({ one }),
  /* The tracker's own release routes, raw: each answers with the shape its own REST surface already
     declares (ISS-764 in that repository) rather than one this CLI reprojects, which is the same
     reading `forge_coolify.*` takes of the platform's own words. `attempts` stays out, being the
     release agent's own ledger protocol; `method` is in, because core's deploy door refuses a run's
     deploy until the run has recorded one (RELEASE_NOTHING_RECORDED); `finish` is in, because an agent that performed a
     release has to be able to say so (ISS-1992). `record` is the route for a release performed
     outside a batch, and the only one here that closes issues: the tracker closes them on its own
     sanctioned path, so this CLI sends no status move of its own. */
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
  "forge_config.get": {
    project: true,
    requests: (args, project) => one(`/projects/${project}`),
    answers: ({ page }) => configOf(page),
    sends: [],
  },
  /* `qa` lives on the policy document now, `/pipeline-config` having left core with the rest of
     `pipelineConfig` (ISS-21). The read is `{ declared, revision, document }`; the write replaces the
     whole document, so its caller reads the current one, merges its one key and sends it back with the
     `baseRevision` core refuses a stale write against (project-settings.mjs `bodyFor`). */
  "forge_config.pipeline": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/policy`),
    sends: [],
  },
  "forge_config.set_pipeline": {
    project: true,
    writes: true,
    requests: (args, project) => one(`/projects/${project}/policy`, "PUT", args.data),
    sends: ["data"],
  },
  /* How tightly the tracker gates this project's agents (REQ-76): `profile` is strict, standard or
     yolo, with each gate's resolved mode beside it. */
  "forge_config.gates": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/gates`),
    sends: [],
  },
  /* The project document, `{ declared, revision, document }`: `document.delivery.fast` absent is
     fast delivery on (REQ-79 BC-1). */
  "forge_config.document": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/config`),
    sends: [],
  },
  /* The project's declared testing profiles, `{ profiles: [{ profileId, …, valueDoor: { route } }] }`:
     each profile's `valueDoor.route` is the one door a login's value is read at, which doctor names so
     a judge does not read the credentials row's `none` and skip (FB-45). */
  "forge_config.testing_profiles": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/testing-profiles`),
    sends: [],
  },
  "forge_guide.list": {
    requests: () => one(`/guides`),
    sends: [],
  },
  "forge_guide.get": {
    requests: (args) => one(`/guides/${args.slug}`),
    sends: ["slug"],
  },
  /* The archived are excluded unless asked for, which is the tracker's default and not this CLI's:
     a project the caller wants to unarchive is one the plain list cannot name. */
  "forge_projects.list": {
    requests: (args) => one(`/projects${query({ archived: args.archived })}`),
    answers: ({ page }) => ({ projects: rowsIn(page, "items").map((row) => pick(row, PROJECT_ROW)) }),
    sends: ["archived"],
  },
  "forge_projects.get": {
    project: true,
    requests: (args, project) => one(`/projects/${project}`),
    answers: ({ page }) => ({ project: projectOf(page) }),
    sends: [],
  },
  /* `projectRef` and not `documentId`: a reference key is resolved as an issue key on a raw call, and
     a project id resolved as an issue answers about the wrong record. Nothing declares the tracker's
     own DELETE. `account` says the subject is the record, not the scope, so no prose language reaches it. */
  "forge_projects.create": {
    writes: true,
    account: true,
    requests: (args) => one(`/projects`, "POST", args.data),
    answers: ({ page }) => ({ project: projectOf(page) }),
    sends: ["data"],
  },
  "forge_projects.read": {
    requests: (args) => one(`/projects/${args.projectRef}`),
    answers: ({ page }) => ({ project: projectOf(page) }),
    sends: ["projectRef"],
  },
  "forge_projects.update": {
    writes: true,
    account: true,
    requests: (args) => one(`/projects/${args.projectRef}`, "PATCH", args.data),
    answers: ({ page }) => ({ project: projectOf(page) }),
    sends: ["projectRef", "data"],
  },
  "forge_projects.archive": {
    writes: true,
    account: true,
    requests: (args) => one(`/projects/${args.projectRef}/archive`, "POST"),
    answers: ({ page }) => ({ project: projectOf(page) }),
    sends: ["projectRef"],
  },
  "forge_projects.unarchive": {
    writes: true,
    account: true,
    requests: (args) => one(`/projects/${args.projectRef}/unarchive`, "POST"),
    answers: ({ page }) => ({ project: projectOf(page) }),
    sends: ["projectRef"],
  },
  "forge_project_pm.snapshot": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/pm/snapshot`),
    sends: [],
  },
  "forge_project_pm.graph": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/pm/graph${query({ rootIssueId: args.issueId, depth: args.depth })}`),
    sends: ["issueId", "depth"],
  },
  "forge_project_pm.runner_load": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/pm/runner-load`),
    answers: ({ page }) => ({ runners: rowsIn(page, "runners") }),
    sends: [],
  },
  "forge_uploads.request": {
    writes: true,
    /* Given a target, the route it takes; given none, which is `served()` printing the row, every
       route it may take. The bytes ride beside `data`, the credential seat reading `data` alone. */
    requests: (args) => {
      const part = (target) => ({
        path: `/${COLLECTIONS[target]}/${args.data?.targetId}/attachments`,
        method: "POST",
        form: { file: { name: args.data?.name, mime: mimeFor(args.data?.name, args.bytes), bytes: args.bytes } },
      });
      const aimed = args.data?.target;
      return aimed
        ? { page: part(aimed) }
        : Object.fromEntries(Object.keys(COLLECTIONS).map((one) => [one, part(one)]));
    },
    answers: ({ page }) => attachmentOf(page),
    sends: ["data", "bytes"],
  },
  /* The answer is the document's bytes and no record, so the transport hands them back unparsed. */
  "forge_uploads.download": {
    requests: (args) => ({ page: { path: `/attachments/${args.data?.id}/download` } }),
    bytes: true,
    sends: ["data"],
  },
  /* The plugin archive Forge designates, read by `forge doctor` where the copy has no git origin to ask (ISS-101). */
  "forge_install.plugin": {
    requests: () => ({ page: { path: "/install/plugin.tar.gz" } }),
    bytes: true,
  },
  /* An account route: a token fenced to projects is refused it 403 PAT_ACCOUNT_ROUTE, which still says the token authenticates (ISS-101). */
  "forge_auth.me": {
    requests: () => ({ page: { path: "/auth/me" } }),
  },
};

/* Wherever a route wants an issue uuid, a raw call may carry `ISS-45` and the caller resolves it. */
export const REFERENCE_KEYS = new Set([
  "documentId", "dependsOnId", "blocksId", "issue", "issueId", "fromIssueId", "toIssueId",
]);

/* A tool that carries its action in an argument, against one that spells it in its own name: the
   table's key is `<tool>.<action>` either way, and this says which half of it is the tool. */
const ACTION_ARG = new Set(["forge_issues", "forge_comments", "forge_knowledge", "forge_config",
  "forge_guide", "forge_project_pm", "forge_uploads", "forge_labels"]);

const toolOf = (key) => {
  const head = key.slice(0, key.lastIndexOf("."));
  return ACTION_ARG.has(head) ? head : key;
};

/* The path a row would build, read off the builder itself with the identifiers standing in for
   themselves: a template written out beside it would be a second copy of the same string. */
const SAMPLE = {
  documentId: ":documentId",
  projectRef: ":projectRef",
  edgeId: ":edgeId",
  labelId: ":labelId",
  slug: ":slug",
  key: ":key",
  offset: ":offset",
  filters: { issue: ":issue" },
  data: { issueId: ":issueId", issue: ":issue", targetId: ":targetId", name: ":name", id: ":id" },
};

export const served = () => Object.entries(ROUTES).map(([key, row]) => {
  const of = (request) => `${request.method ?? "GET"} ${decodeURIComponent(request.path)}`;
  const requests = Object.values(row.requests(SAMPLE, ":project")).map(of);
  return { key, tool: toolOf(key), requests, sends: row.sends ?? [] };
});

/* A tool naming its action in its own name carries none in its arguments — docs/cli/beside.md — and
   that reading is the table's key here rather than a retry decision. */
const DOTTED = /\.([a-z_]+)$/u;

export const keyOf = (name, args) => {
  if (ROUTES[name]) return name;
  const action = args?.action ?? DOTTED.exec(name ?? "")?.[1];
  return action ? `${name}.${action}` : name;
};

/** The pair such a key stands for, so a check keyed on the tool is given the tool (codex F1). */
export const asToolCall = (name, args) => {
  const held = String(name ?? "");
  const action = DOTTED.exec(held)?.[1];
  const tool = toolOf(held);
  return action && tool !== held ? { name: tool, args: { ...args, action } } : { name, args };
};

export const rowFor = (name, args) => ROUTES[keyOf(name, args)] ?? null;
