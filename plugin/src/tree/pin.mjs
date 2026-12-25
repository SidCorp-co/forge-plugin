import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export const VENDORED_TREE = fileURLToPath(new URL("./vendor/argument-tree.mjs", import.meta.url));

export const CORE_PACKAGE = "packages/argument-tree";

const HEAD_LINES = 4;
const SOURCE = /^\/\/ source ([0-9a-f]{40})$/u;
const BUILT = /^\/\/ built esbuild (\S+), zod (\S+)$/u;
const DIGEST = /^\/\/ sha256 ([0-9a-f]{64})$/u;

const digestOf = (body) => createHash("sha256").update(body).digest("hex");

export const headed = ({ source, esbuild, zod }, body) => [
  `// forge-core ${CORE_PACKAGE}, built and never edited: \`node tools/vendor-tree.mjs -h\`.`,
  `// source ${source}`,
  `// built esbuild ${esbuild}, zod ${zod}`,
  `// sha256 ${digestOf(body)}`,
  body,
].join("\n");

export const pinOf = (text) => {
  const lines = text.split("\n");
  const source = SOURCE.exec(lines[1] ?? "")?.[1];
  const built = BUILT.exec(lines[2] ?? "");
  const digest = DIGEST.exec(lines[3] ?? "")?.[1];
  if (!source || !built || !digest) return null;
  const body = lines.slice(HEAD_LINES).join("\n");
  return { source, esbuild: built[1], zod: built[2], digest, body, edited: digestOf(body) !== digest };
};
