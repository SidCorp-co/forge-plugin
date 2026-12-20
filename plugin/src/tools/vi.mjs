/* The tracker is Vietnamese and `vi-natural` writes all of it; a source given here is English.
   `review` cannot be the gate — it has no fixed point. docs/cli/vietnamese.md. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { fail, translateTo } from "../resolve/settings.mjs";
import { TRANSLATE_UNCHANGED } from "./vi-exit.mjs";
import { protectMachine, restoreMachine } from "../flow/machine.mjs";
import { PLUGIN_ROOT } from "./plugin-copy.mjs";
import { typed } from "../hooks/shell-spans.mjs";

export const BUNDLED = join(PLUGIN_ROOT, "bin", "vi-natural");
/* Every prose field an agent can write, and a release note is an object whose other two halves are
   an enum and the payload, so what is named is the half rather than the field. docs/cli/vietnamese.md. */
const PROSE_FIELDS = ["title", "description", "body", "plan", "acceptanceCriteria", "releaseNotes.userFacing"];
/* `doc` exits with this after writing the file, each block it could not carry whole kept in English (ISS-143). */
const BLOCKS_LEFT = 2;
const REGISTER = ["--register", "san-pham", "--no-glossary"];

/* Every refusal here ends with the command that writes the text: a run needs the verb producing the
   Vietnamese, not the login line `vi-natural` prints. `shown` carries the caller's own file names,
   the pair handed to `doc` being gone by the time the line is read. docs/cli/vietnamese.md. */
export const commandLine = (shown) => [BUNDLED, ...shown, ...REGISTER].map(typed).join(" ");

const refuseWith = (shown, said) =>
  fail(`${said}\n\nThis is the command that writes it. Run it, then post what it leaves:\n  ${commandLine(shown)}`);

class GatewayDown extends Error {
  constructor(shown, said) {
    super(said);
    this.shown = shown;
  }
}

const OUTAGE = /\b50[0-4]\b|all_unavailable|unavailable|ECONN|ENOTFOUND|ETIMEDOUT|timed out/iu;

const failed = (run, shown) => {
  const said = "vi-natural could not write the Vietnamese, so nothing was posted:\n" +
    (run.error?.message ?? (run.stderr || run.stdout || "").trim().slice(0, 600));
  if (OUTAGE.test(said)) throw new GatewayDown(shown, said);
  refuseWith(shown, said);
};

const viNatural = (argv, shown = argv, done = [0]) => {
  const run = spawnSync(BUNDLED, [...argv, ...REGISTER], { encoding: "utf8" });
  if (run.error || !done.includes(run.status)) failed(run, shown);
  return run;
};

/* Both refusals below leave through `fail`, whose `process.exit` runs no `finally`, so the room and the user's prose in it outlived every refused run; the removal is registered where an exit still reaches it, and `remove` frees it inside an embedded run, where `fail` throws and the process carries on (ISS-1427). */
const roomFor = (prefix) => {
  const at = mkdtempSync(join(tmpdir(), prefix));
  const sweep = () => rmSync(at, { recursive: true, force: true });
  process.once("exit", sweep);
  return { at, remove: () => {
    process.off("exit", sweep);
    sweep();
  } };
};

/* `doc` keeps fences, spans and link targets, so a body may carry shas and paths safely. A block it left in English is posted in English and named on stderr: the refusal it replaced sent the run to a hand-run `doc` that translated the typed headings (ISS-143). */
const translatedBody = (text) => {
  const room = roomFor("forge-vi-");
  try {
    const source = join(room.at, "body.md");
    const target = join(room.at, "body.vi.md");
    writeFileSync(source, text);
    const shown = ["doc", "-o", "<vietnamese>.md", "<english>.md"];
    const run = viNatural(["doc", "-o", target, source], shown, [0, BLOCKS_LEFT]);
    if (run.status === BLOCKS_LEFT) {
      if (!existsSync(target) || /: 0 block\(s\) translated/u.test(run.stdout ?? "")) failed(run, shown);
      console.error(`${(run.stdout ?? "").trim()}\n${(run.stderr ?? "").trim()}\n`);
    }
    return readFileSync(target, "utf8");
  } finally {
    room.remove();
  }
};

/* A title with nothing in it to translate comes back as it was sent, under the code that says so: an answer and not a failure.
   Refusing the post on it would stop writes this layer has always let through, and what one left in English costs is ISS-579's. */
const translatedTitle = (text) => {
  const argv = ["translate", "--kind", "doc", text];
  const written = viNatural(argv, argv, [0, TRANSLATE_UNCHANGED]).stdout.trim();
  if (!written) refuseWith(argv, "vi-natural returned an empty title. Nothing was posted.");
  return written;
};

const leafAt = (payload, path) => path.reduce((held, key) => held?.[key], payload);

/* Copied down the path, never written into: the boundary compares what came back against this copy. */
const withLeaf = (payload, [key, ...rest], value) =>
  ({ ...payload, [key]: rest.length ? withLeaf(payload[key], rest, value) : value });

export const translated = (payload, { onDown = null } = {}) => {
  try {
    return translatedFields(payload);
  } catch (outage) {
    if (!(outage instanceof GatewayDown)) throw outage;
    if (!onDown) return refuseWith(outage.shown, outage.message);
    return onDown(payload, outage);
  }
};

const translatedFields = (payload) => {
  const language = translateTo();
  if (!payload || !language) return payload;
  if (language !== "vi") {
    fail(
      `The prose language is \`${language}\` and vi is the only one this CLI writes.\n` +
        "Nothing was posted. Set translate to vi or off in the project's own settings, which\n" +
        "`forge doctor` names beside the language it resolved.",
    );
  }
  let done = { ...payload };
  for (const field of PROSE_FIELDS) {
    const path = field.split(".");
    const held = leafAt(done, path);
    if (typeof held !== "string" || !held.trim()) continue;
    const marks = {};
    const source = protectMachine(path.at(-1), held, marks);
    const rewritten = path.at(-1) === "title" ? translatedTitle(source) : translatedBody(source);
    const written = restoreMachine(rewritten, marks);
    done = withLeaf(done, path, written);
    /* AC-04-9-1..3: a title is short enough to check at a glance and stays posted-only; a field
       the rewrite left byte for byte alone gets no source block to compare against itself; every
       other rewritten field prints what was sent beside what was kept, so the one person who can
       tell a dropped contrast from a faithful rewrite sees both in the same round as the write. */
    console.error(
      path.at(-1) !== "title" && written !== held
        ? `--- ${field} as sent ---\n${held}\n\n--- ${field} as posted ---\n${written}\n`
        : `--- ${field} as posted ---\n${written}\n`,
    );
  }
  return done;
};
