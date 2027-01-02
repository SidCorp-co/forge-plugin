/* The linked-sheet read core serves a project (forge ISS-1589, ISS-2397), spread into `routes.mjs` the
   way `search-routes.mjs`'s are: a POST that reads, so it declares no write, answered as core sent it. */

export const sheetRoutes = ({ one }) => ({
  "forge_sheet.read": {
    project: true,
    requests: (args, project) => one(`/projects/${project}/integrations/google/sheet-reads`, "POST", args.data),
    sends: ["data"],
  },
});
