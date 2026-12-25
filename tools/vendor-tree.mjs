#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { CORE_PACKAGE, VENDORED_TREE, headed, pinOf } from "../plugin/src/tree/pin.mjs";

const USAGE = `Usage: node tools/vendor-tree.mjs --core <forge-core checkout> [--ref <ref>] [--check]

Builds forge-core's ${CORE_PACKAGE} (REQ-144) into the one file \`forge tree\` loads,
plugin/src/tree/vendor/argument-tree.mjs: the package, the @forge/contracts modules it imports and
zod, bundled by esbuild out of the checkout's own node_modules. The source is read off git at
--ref (default origin/dev), never off the working tree, and the build is refused where the
checkout's esbuild or zod is not the version core's lockfile holds at that commit.

--check builds nothing into the plugin. It rebuilds the commit the file is pinned to and fails
where the bytes differ, runs core's own contract suite (runContract, as core runs it on its local sink)
against the vendored file with core's vitest, and fails where --ref builds to other bytes, which
is core having moved: vendor again without --check.

Nothing here writes to the forge-core checkout.`;

const fail = (said) => {
  process.stderr.write(`vendor-tree: ${said}\n`);
  process.exit(1);
};

const parsed = (argv) => {
  const asked = { ref: "origin/dev", check: false };
  for (let at = 0; at < argv.length; at += 1) {
    const word = argv[at];
    if (word === "--check") asked.check = true;
    else if ((word === "--core" || word === "--ref") && argv[at + 1] && !argv[at + 1].startsWith("--")) {
      asked[word.slice(2)] = argv[at + 1];
      at += 1;
    } else fail(`\`${word}\` is no argument this tool reads.\n${USAGE}`);
  }
  if (!asked.core) fail(`--core names the forge-core checkout to build from.\n${USAGE}`);
  return asked;
};

const git = (core, args, input = undefined) => {
  const ran = spawnSync("git", ["-C", core, ...args], { cwd: core, maxBuffer: 1 << 30, input });
  if (ran.status !== 0) fail(`git ${args.join(" ")} in ${core}: ${String(ran.stderr).trim()}`);
  return ran.stdout;
};

const commitOf = (core, ref) => String(git(core, ["rev-parse", "--verify", `${ref}^{commit}`])).trim();

const LOCKED = (name) => new RegExp(`^ {2}${name}@([^:(\\s]+):`, "mu");

const lockedAt = (core, sha) => {
  const lock = String(git(core, ["show", `${sha}:pnpm-lock.yaml`]));
  const of = (name) => LOCKED(name).exec(lock)?.[1] ?? fail(`pnpm-lock.yaml at ${sha} locks no ${name}.`);
  return { esbuild: of("esbuild"), zod: of("zod") };
};

const toolchainOf = (core) => {
  const required = createRequire(join(core, "package.json"));
  const esbuild = required("esbuild");
  const zodRoot = dirname(required.resolve("zod"));
  const zod = JSON.parse(readFileSync(join(zodRoot, "package.json"), "utf8")).version;
  return { esbuild, versions: { esbuild: esbuild.version, zod }, license: readFileSync(join(zodRoot, "LICENSE"), "utf8") };
};

const chainFor = (core, sha) => {
  const chain = toolchainOf(core);
  const locked = lockedAt(core, sha);
  for (const name of ["esbuild", "zod"]) {
    if (chain.versions[name] !== locked[name]) {
      fail(`${core}/node_modules holds ${name} ${chain.versions[name]}, and core's lockfile at ${sha} holds `
        + `${locked[name]}: a build here would not be the one that commit makes. Install that lockfile first.`);
    }
  }
  return chain;
};

const exportedAt = (core, sha, into) => {
  const archive = git(core, ["archive", "--format=tar", sha, CORE_PACKAGE, "packages/contracts/src"]);
  const ran = spawnSync("tar", ["-x", "-C", into], { input: archive, maxBuffer: 1 << 30 });
  if (ran.status !== 0) fail(`tar could not unpack forge-core at ${sha}: ${String(ran.stderr).trim()}`);
  return join(into, "packages");
};

const contractsAt = (packages) => ({
  name: "forge-contracts",
  setup: (build) => build.onResolve({ filter: /^@forge\/contracts\// }, (args) => ({
    path: join(packages, "contracts", "src", `${args.path.slice("@forge/contracts/".length)}.ts`),
  })),
});

const builtAt = async (core, sha, chain) => {
  const room = mkdtempSync(join(tmpdir(), "vendor-tree-"));
  try {
    const packages = exportedAt(core, sha, room);
    const out = await chain.esbuild.build({
      entryPoints: [join(packages, "argument-tree", "src", "index.ts")],
      bundle: true, format: "esm", platform: "node", target: "node22", minify: true, write: false,
      legalComments: "none", nodePaths: [join(core, "node_modules")], plugins: [contractsAt(packages)],
    });
    const license = chain.license.trim().replaceAll("*/", "* /");
    return `${out.outputFiles[0].text}/* zod ${chain.versions.zod}, bundled above:\n${license}\n*/\n`;
  } finally {
    rmSync(room, { recursive: true, force: true });
  }
};

const VITEST_CONFIG = (core, vendored, tests) => `import { defineConfig } from ${JSON.stringify(join(core, "node_modules", "vitest", "dist", "config.js"))};
export default defineConfig({
  resolve: { alias: [
    { find: /^\\.\\.\\/src\\/index\\.js$/, replacement: ${JSON.stringify(vendored)} },
    { find: /^vitest$/, replacement: ${JSON.stringify(join(core, "node_modules", "vitest", "dist", "index.js"))} },
  ] },
  test: { include: [${JSON.stringify(join(tests, "local-sink.test.ts"))}], environment: "node" },
  server: { fs: { allow: ["/"] } },
});
`;

const contractHolds = (core, sha) => {
  const room = mkdtempSync(join(tmpdir(), "vendor-tree-contract-"));
  try {
    const tests = join(exportedAt(core, sha, room), "argument-tree", "tests");
    const config = join(room, "vitest.config.mjs");
    writeFileSync(config, VITEST_CONFIG(core, VENDORED_TREE, tests));
    const ran = spawnSync(join(core, "node_modules", ".bin", "vitest"), ["run", "--config", config, "--root", room],
      { encoding: "utf8", maxBuffer: 1 << 28 });
    return { held: ran.status === 0, said: `${ran.stdout}${ran.stderr}`.trim() };
  } finally {
    rmSync(room, { recursive: true, force: true });
  }
};

const vendor = async ({ core, ref }) => {
  const sha = commitOf(core, ref);
  const chain = chainFor(core, sha);
  writeFileSync(VENDORED_TREE, headed({ source: sha, ...chain.versions }, await builtAt(core, sha, chain)));
  process.stdout.write(`Vendored ${CORE_PACKAGE} at ${sha} (${ref}) into ${VENDORED_TREE}.\n`);
};

const pinned = () => {
  const pin = pinOf(readFileSync(VENDORED_TREE, "utf8"));
  if (!pin) fail(`${VENDORED_TREE} carries no build header: vendor it again.`);
  if (pin.edited) fail(`${VENDORED_TREE} was edited after its build: vendor it again rather than editing it.`);
  return pin;
};

const check = async ({ core, ref }) => {
  const pin = pinned();
  const chain = chainFor(core, pin.source);
  if (await builtAt(core, pin.source, chain) !== pin.body) {
    fail(`DRIFT: ${VENDORED_TREE} is not what forge-core ${pin.source} builds. Vendor it again.`);
  }
  const contract = contractHolds(core, pin.source);
  if (!contract.held) fail(`core's contract suite refused the vendored file:\n${contract.said}`);
  process.stdout.write(`The vendored file is forge-core ${pin.source}'s build, and core's contract suite holds on it:\n`
    + `${contract.said.split("\n").filter((line) => /Test Files|Tests /u.test(line)).join("\n")}\n`);
  const now = commitOf(core, ref);
  if (now === pin.source) return;
  if (await builtAt(core, now, chainFor(core, now)) !== pin.body) {
    fail(`forge-core moved: ${ref} is ${now}, which builds other bytes than the pin ${pin.source}. `
      + `Vendor it again: node tools/vendor-tree.mjs --core ${core} --ref ${ref}`);
  }
  process.stdout.write(`${ref} is ${now}, past the pin, and builds the same bytes.\n`);
};

const argv = process.argv.slice(2);
if (argv.includes("-h") || argv.includes("--help")) {
  process.stdout.write(`${USAGE}\n`);
  process.exit(0);
}
const asked = parsed(argv);
await (asked.check ? check(asked) : vendor(asked));
