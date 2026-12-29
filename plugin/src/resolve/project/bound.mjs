import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

import { configDir } from "../config.mjs";

// cm:why forge-runner keeps its bindings under FORGE_RUNNER_CONFIG_DIR, else XDG_CONFIG_HOME/forge-runner (forge-runner sync.rs); a pane reads the same file its daemon wrote (ISS-176)
const runnerBindingsPath = () =>
  join(process.env.FORGE_RUNNER_CONFIG_DIR || configDir("forge-runner"), "config.toml");

const HEADER = /^\s*\[\s*bindings\.(?:"((?:[^"\\]|\\.)*)"|([A-Za-z0-9_-]+))\s*\]\s*(?:#.*)?$/u;
const OTHER_HEADER = /^\s*\[/u;
const REPO_PATH = /^\s*repo_path\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*(?:#.*)?$/u;

const unescaped = (basic) => basic.replace(/\\(["\\])/gu, "$1");

export const bindingsIn = (text) => {
  const found = [];
  let slug = null;
  for (const line of text.split("\n")) {
    const header = HEADER.exec(line);
    if (header) {
      slug = header[1] === undefined ? header[2] : unescaped(header[1]);
      continue;
    }
    if (OTHER_HEADER.test(line)) {
      slug = null;
      continue;
    }
    const path = slug === null ? null : REPO_PATH.exec(line);
    if (path) found.push({ slug, repoPath: path[1] === undefined ? path[2] : unescaped(path[1]) });
  }
  return found;
};

const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
};

export const boundProject = (roots) => {
  const path = runnerBindingsPath();
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return null;
  }
  const wanted = new Set(roots.filter(Boolean).map((one) => real(one) ?? one));
  const hit = bindingsIn(text).find((one) => wanted.has(real(one.repoPath) ?? one.repoPath));
  return hit ? { slug: hit.slug, from: `${path} [bindings.${hit.slug}]` } : { slug: null, from: path };
};
