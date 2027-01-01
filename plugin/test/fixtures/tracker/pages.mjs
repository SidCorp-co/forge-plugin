/* The pages a fake route answers a walk with, re-exported by `fixtures.mjs`. */
/** The route pages by offset, so a fixture page is a size rather than a window: the rows come back
 *  whole and `fits` is how many of them one request serves, binding below whatever a caller asked. */
export const pageOf = (rows, fits) => (args) => {
  const wanted = String(args.filters?.search ?? "").toLowerCase();
  const found = rows.filter((one) => !wanted || JSON.stringify(one).toLowerCase().includes(wanted));
  const matched = args.filters?.key
    ? found.filter((one) => (one.issueId ?? one.displayId) === args.filters.key) : found;
  return { issues: matched, returned: matched.length, hasMore: false, fits };
};

/** A route that counts more rows than it will serve: the walk pages to the end of what it hands
 *  over and `hasMore` is still true, which is the one reading that comes back short. */
export const shortPage = (rows, beyond) => () =>
  ({ issues: rows, returned: rows.length, hasMore: false, beyond });

/** The caller's own `limit` bound the page, which the route honours exactly: one cap, not two. */
export const boundByLimit = (rows) => () =>
  ({ issues: rows, returned: rows.length, hasMore: false });
