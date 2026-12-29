import { spawnSync } from "node:child_process";
import { posix } from "node:path";

import { checkoutRoot } from "../../../../resolve/settings.mjs";
import { remoteFor } from "../../../../git/remote.mjs";

const git = (tree, argv) => {
  const run = spawnSync("git", argv, { cwd: tree, encoding: "utf8" });
  return run.status === 0 ? run.stdout : null;
};

const repositoryKey = (url) => String(url ?? "").trim()
  .replace(/^[a-z][\w+.-]*:\/\//iu, "")
  .replace(/^[^@/]+@/u, "")
  .replace(/^([^/:]+):(?!\d+\/)/u, "$1/")
  .replace(/\.git\/?$/u, "")
  .replace(/\/+$/u, "")
  .toLowerCase();

// cm:why a checkout may reach its repository through a relay whose path ends in the host and path Coolify names, so the remote is matched by that tail
export const sameRepository = (remote, named) => {
  const mine = repositoryKey(remote);
  const theirs = repositoryKey(named);
  return Boolean(theirs) && (mine === theirs || mine.endsWith(`/${theirs}`));
};

const composePath = (answer) =>
  posix.join(answer.base_directory || "/", answer.docker_compose_location || "/docker-compose.yaml").replace(/^\/+/u, "");

// cm:why the compose read from this checkout is the one committed on the branch Coolify builds, named with its ref and commit, never the working tree a run may have edited
export const checkoutCompose = (answer) => {
  const tree = checkoutRoot();
  if (!tree) return { missing: "this directory is in no checkout to read the compose from" };
  const branch = answer.git_branch;
  if (!branch) return { missing: "the application names no git_branch to read the compose on" };
  const remote = remoteFor(branch, { cwd: tree });
  const url = git(tree, ["config", "--get", `remote.${remote}.url`])?.trim();
  if (!url || !sameRepository(url, answer.git_repository)) {
    return { missing: `this checkout's ${remote} is not ${answer.git_repository ?? "the application's repository"}` };
  }
  const path = composePath(answer);
  for (const ref of [`refs/remotes/${remote}/${branch}`, `refs/heads/${branch}`]) {
    const sha = git(tree, ["rev-parse", "--verify", "-q", `${ref}^{commit}`])?.trim();
    const text = sha ? git(tree, ["show", `${sha}:${path}`]) : null;
    if (text !== null && text !== undefined) {
      return { text, source: `${path} at ${ref} ${sha.slice(0, 12)} in ${tree}, the branch the application builds` };
    }
  }
  return { missing: `this checkout holds no ${path} on ${branch}` };
};
