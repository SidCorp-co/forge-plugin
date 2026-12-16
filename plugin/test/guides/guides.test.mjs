/* The table is a rule with a checker, so every assertion is watched failing on a table that breaks
   it: a row the tracker no longer serves, a replacement naming nothing, a list that leaked a slug
   the verb holds. The verb's half runs against a fake tracker, where the call it does not make is
   as much of the behaviour as the line it prints. */
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { fakeTracker, ranAsync, tempHome } from "../fixtures.mjs";

process.env.XDG_CONFIG_HOME = tempHome("guides").path;
const {
  CORE_METHODS,
  GUIDE_TABLE,
  REVIEWED,
  coreFirstFor,
  dispositionOf,
  heldSlugs,
  localGuide,
  localListing,
  localSlugs,
  reviewGuideTable,
  supersededSlugs,
  trackerHeader,
  visibleGuides,
  warningAnswered,
  withholds,
} = await import("../../src/guides/guides.mjs");
const { VERB_NAMES } = await import("../../src/resolve/visibility.mjs");
const { suggest } = await import("../../src/suggest.mjs");

const PLUGIN = new URL("../../", import.meta.url).pathname;
/* Inside the plugin and not inside the checkout: an installed copy is `plugin/` and nothing else, so
   a route naming a path only this tree holds is a route only this machine can follow (ISS-78). */
const review = (extra = {}) =>
  reviewGuideTable({
    served: REVIEWED,
    listed: visibleGuides(REVIEWED),
    verbs: new Set(VERB_NAMES),
    resolves: (ref) => existsSync(join(PLUGIN, ref)),
    ...extra,
  });

/* The registry the verb asks instead of comparing a slug against one constant of its own. Both
   directions: a local slug answers with something callable, and a slug the tracker serves answers
   `null` — a registry claiming a tracker guide would serve a stale copy of a page off disk. */
test("a local guide is answered from this copy, and nothing else is", async () => {
  const answer = localGuide("contract");
  assert.equal(typeof answer, "function", "the contract is answered from disk");
  const lines = answer({ part: "in_progress:plan" }).lines;
  assert.match(lines[0], /^### `in_progress:plan`/u, "and its part comes back as one body");
  assert.match(lines.at(-1), /^Flow \S+, which this project runs/u, "under the flow it was served for");
  for (const slug of [...REVIEWED.filter((one) => !CORE_METHODS.includes(one)), "", "contracts", undefined]) {
    assert.equal(localGuide(slug), null, `${slug} is the tracker's, and this copy holds no page of it`);
  }
  for (const slug of CORE_METHODS) {
    assert.equal(typeof localGuide(slug), "function", `${slug}'s sections are this copy's`);
    assert.equal(coreFirstFor(slug), true, `and its whole page is core's, asked for first: ${slug}`);
  }
  assert.equal(coreFirstFor("contract"), false, "the contract has no page at core to ask for");
  assert.equal(coreFirstFor("master"), false, "nor has the master's method");
  const { skillGuideSlugs } = await import("../../src/guides/skill-guides.mjs");
  assert.deepEqual(localSlugs(), ["contract", ...skillGuideSlugs()], "the contract, then every skill this copy serves");
  assert.ok(skillGuideSlugs().includes("issue-flow"), "the issue-flow method is served from this copy");
  assert.equal(localListing().length, localSlugs().length, "a local guide the listing would not print is hidden");
});

test("every disposition is one the verb acts on", () => {
  for (const row of GUIDE_TABLE) {
    assert.ok(["superseded", "partly", "stands"].includes(row.disposition), `${row.slug}: ${row.disposition}`);
    assert.ok(row.why.length > 20, `${row.slug} says nothing about why`);
    assert.ok(Array.isArray(row.by), `${row.slug} names no replacement list`);
  }
  assert.equal(supersededSlugs().size, 1, "one of the sixteen, which is what the 2026-11-07 reading found");
  assert.equal(heldSlugs().size, GUIDE_TABLE.filter((row) => withholds(row)).length, "the rows that withhold");
});

/* The read and the withholding are one row and two answers, which is the whole reason the third word
   exists: a page the contract replaces no rule of must not be hidden by the act of recording that it
   was read, and a page it does replace one of must not be served under a row that says it is fine.
   Both directions are watched, because a predicate that answered one way always would pass the first. */
test("a row this plugin stands behind withholds nothing, and says nothing was replaced", () => {
  const cleared = { slug: "x", disposition: "stands", why: "x".repeat(30), replaced: [], by: [] };
  assert.equal(withholds(cleared), false, "a cleared page is not hidden by its own read");
  assert.match(trackerHeader(cleared)[0], /stands behind it/u, "and reads as one the plugin stands behind");
  for (const row of GUIDE_TABLE.filter((one) => one.disposition === "stands")) {
    assert.deepEqual(row.replaced, [], `${row.slug} stands behind a page it also replaces a rule of`);
    assert.equal(visibleGuides(REVIEWED).includes(row.slug), true, `${row.slug} is listed`);
  }
  for (const row of GUIDE_TABLE.filter((one) => one.disposition !== "stands")) {
    assert.equal(withholds(row), true, `${row.slug} is served under a stale rule`);
  }
  assert.equal(withholds(null), false, "and a slug with no row at all is nobody's to withhold");
});

test("a row the tracker no longer serves is a finding", () => {
  assert.deepEqual(review().retired, [], "and today every row is served");
  const gone = [{ slug: "pipeline-and-issue-lifecycle-v2", disposition: "superseded", why: "x".repeat(30), replaced: [], by: [] }];
  assert.deepEqual(review({ table: gone }).retired, ["pipeline-and-issue-lifecycle-v2"]);
});

test("a served guide the table never reviewed is named, and judged by nobody", () => {
  assert.deepEqual(review().unreviewed, [], "the recorded list is the list that was read");
  assert.deepEqual(review({ served: [...REVIEWED, "release-trains"] }).unreviewed, ["release-trains"]);
});

test("every replacement resolves to a verb this CLI has or a path the installed copy carries", () => {
  assert.deepEqual(review().unresolved, []);
  const wrong = [{ slug: "agent-setup", disposition: "superseded", why: "x".repeat(30), replaced: [], by: ["forge remember", "docs/issue-flow-contract.md"] }];
  assert.deepEqual(
    review({ table: wrong }).unresolved.map((one) => one.ref),
    ["forge remember", "docs/issue-flow-contract.md"],
    "which is where every row of this table pointed until ISS-78: a file the checkout has and no install does",
  );
});

/* An absent resolver reports every path unresolved rather than passing them: a checker whose input
   nobody wired looks exactly like a table with nothing wrong. */
test("nothing resolves by default", () => {
  assert.equal(reviewGuideTable({ served: REVIEWED }).unresolved.length > 0, true);
});

/* Every row, not the superseded ones: a page half of which is the runner's is not one an agent can
   follow whole either, and ISS-85 hides it on the same reasoning. */
test("a list still carrying a slug the table holds is a finding", () => {
  assert.deepEqual(review().leaked, [], "the projection is what the verb prints");
  assert.deepEqual(review({ listed: REVIEWED }).leaked.length, 3, "and the raw list is what it must not");
  assert.equal(visibleGuides(REVIEWED).length, REVIEWED.length - 3);
  assert.equal(visibleGuides(REVIEWED).includes("records-and-comments"), false, "the partly rows too");
  assert.equal(visibleGuides(REVIEWED).includes("pipeline-and-issue-lifecycle"), true,
    "while the lifecycle page core brought in line is served");
  assert.equal(visibleGuides(REVIEWED).includes("module-taxonomy-migration"), false,
    "and the page whose Pass 2 writes with no lease");
});

/* The transport withholds that warning on every write, so the page that replaced its rules is the
   one page that owes the reader what it therefore stops saying (ISS-2079). */
test("--tracker says of a page the tracker warns off that this copy withholds the warning", () => {
  const header = trackerHeader(dispositionOf("records-and-comments")).join("\n");
  assert.match(header, /withholds it there/u, `the warning's fate is said where its rules are: ${header}`);
  const quiet = trackerHeader(dispositionOf("pipeline-and-issue-lifecycle")).join("\n");
  assert.equal(/withholds it there/u.test(quiet), false,
    "and a row the tracker attaches to no write says nothing of the kind");
});

const WARNING = "a `forge-record` fence is not comment content — no store here holds a "
  + "`correction` record whole — put the assertions it makes about the issue at "
  + "`POST /api/issues/:id/attributes` under a registered key, and keep the sentence in the "
  + "comment. The store each kind belongs in: guide `records-and-comments`";

/* A `confirmation` is told no store holds it and a `verdict` is told which route its store is: what
   this table can answer is the frame both arrive in, never the sentence between (ISS-2079). */
const VERDICT = "a `forge-record` fence is not comment content — a `verdict` record goes to "
  + "`POST /api/issue-step-contexts`, and the comment keeps your summary line. The store each kind "
  + "belongs in: guide `records-and-comments`";

test("a warning is answered where the page's frame opens and closes the line, and not otherwise", () => {
  assert.equal(warningAnswered(WARNING), "records-and-comments", "the sentence this issue measured");
  assert.equal(warningAnswered(VERDICT), "records-and-comments",
    "and one for a kind whose store that page names, which is a different sentence in the same frame");
  assert.equal(warningAnswered(WARNING.replace("records-and-comments", "some-other-guide")), null,
    "the same sentence citing a page this table has not placed is said");
  assert.equal(warningAnswered("an attachment for a log belongs at the attachments route. "
    + "The store each kind belongs in: guide `records-and-comments`"), null,
    "and a warning off that page opening anywhere else is a rule of it that stands");
  assert.equal(warningAnswered(`${WARNING} Send the row again once the field is set.`), null,
    "a line carrying a second statement after the citation is said, the answered part included");
  assert.equal(warningAnswered(`The question was not minted. ${WARNING}`), null,
    "and so is one carrying it before the opener");
  assert.equal(warningAnswered(`${WARNING}. ${VERDICT}`), "records-and-comments",
    "two answered warnings in one line are two answered warnings, and neither is news");
  assert.equal(warningAnswered(null), null, "a warning that is not a sentence answers to nothing");
});

test("--tracker's header says whose text follows and every rule the contract replaces", () => {
  const header = trackerHeader(dispositionOf("writing-an-issue"));
  assert.match(header[0], /the tracker's own guide/u);
  assert.equal(header.length, 2, "the opening and one entry per replaced rule");
  assert.match(header.join("\n"), /six blocks chosen from three shapes/u, "named in the guide's own terms");
  assert.match(trackerHeader(null)[0], /no disposition/u, "and a guide with no row says so");
});

/* The first line is where the standing is said, and it is the one line that tells a page the plugin
   stands behind from one it holds back. The verb that prints this header is covered where a held
   page's body follows it (`--tracker prints the body` below); the standing a cleared page would read
   runs on a synthetic row, there being no live stands guide to ask the verb for. */
test("--tracker's first line tells a page the plugin stands behind from one it holds back", () => {
  const cleared = { slug: "x", disposition: "stands", why: "x".repeat(30), replaced: [], by: [] };
  assert.match(trackerHeader(cleared)[0], /stands behind it/u, "a cleared page reads as stood behind");
  assert.match(trackerHeader(dispositionOf("writing-an-issue"))[0], /^This is the tracker's own guide\. The contract replaces/u,
    "and a held page reads as the tracker's, held back");
  assert.match(trackerHeader(dispositionOf("pipeline-and-issue-lifecycle"))[0], /stands behind it/u,
    "and the lifecycle page core brought in line reads as stood behind");
});


const GUIDES = REVIEWED.map((slug) => ({ slug, summary: `what ${slug} is about` }));
const BODY = "## Heading\n\nThe tracker's own sentence, served whole.";
const state = {
  issues: [],
  answer: {
    forge_guide: (args) => {
      if (args.action === "list") return { guides: GUIDES };
      if (args.slug === "qa") return { refused: "the tracker fell over for this case" };
      if (args.slug === "dispatch") return { http: 404 };
      if (args.slug === "issue-flow" && state.issueFlow === "missing") return { http: 404 };
      if (args.slug === "issue-flow" && state.issueFlow === "down") return { refused: "the tracker is down" };
      if (!REVIEWED.includes(args.slug)) return { refused: `No guide named ${args.slug}` };
      return { guide: { body: BODY } };
    },
  },
};
const tracker = await fakeTracker(state);
test.after(() => tracker.close());

const FORGE = new URL("../../bin/forge", import.meta.url).pathname;
const asked = async (...argv) => {
  state.calls = [];
  const run = await ranAsync(FORGE, ["guide", ...argv], tracker.env);
  return { ...run, guideCalls: (state.calls ?? []).filter((one) => one.name === "forge_guide") };
};

test("the listing carries the four the plugin stands behind, under the contract that outranks them", async () => {
  const run = await asked();
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.startsWith("contract\n"), true, `the contract is listed first:\n${run.stdout}`);
  assert.match(run.stdout.split("\n")[1], /this plugin's own, not the tracker's/u);
  for (const slug of heldSlugs()) {
    assert.equal(run.stdout.includes(slug), false, `${slug} is still named`);
  }
  assert.match(run.stdout, /attachments-and-uploads/u);
  /* The count line was the third trace ISS-85 took out: a guide that is not there costs nothing,
     and one an agent is told exists and is stale costs it a read and a weighing of two sources. */
  const last = GUIDES.find((one) => one.slug === visibleGuides(REVIEWED).at(-1));
  assert.equal(run.stdout.trim().endsWith(last.summary), true, `nothing follows the last:\n${run.stdout}`);
  assert.doesNotMatch(run.stdout, /not listed|withheld|supersede/u);
});

/* Exactly as an unknown slug, which is the rule: an answer that says the slug exists elsewhere is
   what makes an agent go and read it. Both dispositions, since both hide the same way now. */
for (const slug of ["writing-an-issue", "records-and-comments", "module-taxonomy-migration"]) {
  test(`a held slug is refused as the tracker's unknown, without asking for it: ${slug}`, async () => {
    const run = await asked(slug);
    const unknown = await asked("no-such-guide-here");
    assert.equal(run.status, 1, run.stdout);
    const opening = (said, typed) => said.replace(typed, "<slug>").split(". ")[0];
    assert.equal(opening(run.stderr, slug), opening(unknown.stderr, "no-such-guide-here"), run.stderr);
    const offered = run.stderr.split("Did you mean:")[1] ?? "";
    for (const held of heldSlugs()) assert.equal(offered.includes(held), false, `${held} is offered: ${run.stderr}`);
    assert.equal(run.stdout, "", "and nothing on stdout");
    assert.doesNotMatch(run.stderr, /supersede|kept as the tracker's|--tracker/u, "no trace of the row");
    assert.deepEqual(run.guideCalls.filter((one) => one.args.action === "get"), [], "no get for a body it hides");
  });
}

/* The page's procedure stands and one write of it does not: the header names that write, and the
   route this CLI sends the same label set on under a lease, and no other rule of the page. Pass 1
   is not among them, because nothing here promotes a plain label to a module. */
test("--tracker on the module migration names Pass 2's lease-less write and the route that takes a lease", () => {
  const header = trackerHeader(dispositionOf("module-taxonomy-migration"));
  assert.match(header[0], /The contract replaces 1 of its rules, and instead run `forge issue`:$/u, header[0]);
  assert.equal(header.length, 2, "the opening and the one replaced rule");
  assert.match(header[1], /it says Pass 2 attributes an issue by sending `PATCH \/api\/issues\/:id` its whole `labels` set, a write that takes no lease/u);
  assert.match(header[1], /instead `forge issue <ref> --set module=<name> --why <w>`/u);
  assert.match(header[1], /refused while another run's live lease holds the issue/u);
  assert.match(header[1], /keeps every\s+other label the issue carries/u);
  assert.doesNotMatch(header.slice(1).join("\n"), /Pass [01]|promot|idempoten|conflict/iu, "no other rule of the page");
});

test("--tracker prints the body, under the header that says what it replaces", async () => {
  const run = await asked("writing-an-issue", "--tracker");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /the tracker's own guide/u);
  assert.ok(run.stdout.includes(BODY), run.stdout);
  assert.equal(run.guideCalls.length, 1, "one get, and no list behind it");
});

test("a guide with no row prints what the tracker returned under a first line saying whose it is", async () => {
  const run = await asked("deploy-safety");
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stdout.trim(), `${trackerHeader(null)[0]}\n\n${BODY}`, run.stdout);
});

test("a page core brought in line is served under the line saying this plugin stands behind it", async () => {
  const run = await asked("pipeline-and-issue-lifecycle");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^This is the tracker's own guide and this plugin stands behind it/u, run.stdout);
  assert.ok(run.stdout.includes(BODY), run.stdout);
});

/* A suggestion is output too, so a typo of a held slug must not name it — the `partly` rows are the
   case that passed before ISS-85 hid them. The guard is what keeps each string a near miss the
   suppression was actually asked about: a typo that has stopped ranking against anything held would
   run the loop over an answer the verb never had to withhold, and pass. */
test("a near miss is offered from the guides that stand", async () => {
  for (const typo of ["writing-an-issu", "records-and-comment", "module-taxonomy-migratio"]) {
    assert.ok(suggest(typo, REVIEWED).some((slug) => heldSlugs().has(slug)), `${typo} misses nothing held`);
    const run = await asked(typo);
    assert.equal(run.status, 1);
    for (const slug of heldSlugs()) {
      assert.equal(run.stderr.includes(slug), false, `${typo} was answered with ${slug}: ${run.stderr}`);
    }
  }
});

/* The verb prints it first in the listing and answers it off disk, so a refusal that read only the
   tracker's list offered every slug but the one the caller was most likely reaching for. */
test("the slug this verb answers off disk is among the candidates", async () => {
  const run = await asked("contrct");
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Did you mean: contract/u);
});

/* The route is the short set where the verb has one to name and the usage line otherwise, which is
   `didYouMean`'s rule and not this verb's. Either way the refusal leaves somewhere to go, and
   `--tracker` is in neither: a flag the help text withholds is withheld from a refusal too. */
test("a flag the verb does not take is refused rather than kept", async () => {
  const run = await asked("deploy-safety", "--verbose", "yes");
  assert.equal(run.status, 1);
  assert.match(run.stderr, /No guide flag named --verbose\./u);
  assert.match(run.stderr, /The set is --for\.|Usage: forge guide/u, "the refusal names a way on");
  assert.doesNotMatch(run.stderr, /--tracker/u, "and the flag no help text names is named in none");
});

/* The whole point of moving it: a copy with no tracker reachable still reads the rule. The fake one
   here is reachable, so the assertion is on the calls it never received. */
test("the contract is answered off disk, by part, and costs no call at all", async () => {
  const contents = await asked("contract");
  assert.equal(contents.status, 0, contents.stderr);
  assert.match(contents.stdout, /^The issue-flow contract — this plugin's own, contract \d+/u);
  assert.deepEqual(contents.guideCalls, [], "no call for the listing");
  const part = await asked("contract", "awaiting_release");
  assert.equal(part.status, 0, part.stderr);
  assert.match(part.stdout, /^### `awaiting_release`/u);
  assert.deepEqual(part.guideCalls, [], "and none for a part");
  const refused = await asked("contract", "--tracker");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--tracker does not apply to contract/u);
  assert.doesNotMatch(refused.stderr, /a guide's own text/u, "a refusal says nothing the flag does");
  assert.deepEqual(refused.guideCalls, []);
});

test("a second positional and a bare --tracker are refused, never dropped", async () => {
  const extra = await asked("deploy-safety", "elsewhere");
  assert.equal(extra.status, 1);
  assert.match(extra.stderr, /one slug/u);
  const two = await asked("contract", "awaiting_release", "elsewhere");
  assert.equal(two.status, 1);
  assert.match(two.stderr, /contract takes one part/u, "and the contract's own second positional too");
  const bare = await asked("--tracker");
  assert.equal(bare.status, 1);
  assert.match(bare.stderr, /--tracker names no guide/u);
  assert.deepEqual(bare.guideCalls, [], "and it does not fall back to the listing");
});

/* The method moved to core, so the whole page is core's and this copy's text is its sections: a core
   deploy reaches every session on its next read, and a tracker that does not answer still leaves
   the sections readable, said to be a fallback (ISS-69). */
test("a skill whose method is core's prints core's page under a line naming it, and its sections at the foot", async () => {
  const run = await asked("issue-flow");
  assert.equal(run.status, 0, run.stderr);
  const [first, blank, ...rest] = run.stdout.split("\n");
  assert.match(first, /^This is core's served guide `issue-flow`, read from the tracker now; the sections listed at its foot are this plugin's CLI mechanics/u);
  assert.equal(blank, "");
  assert.ok(rest.join("\n").startsWith(BODY), run.stdout);
  assert.match(run.stdout, /References, each `forge guide issue-flow <reference>`:\n {2}landing /u, "the sections stay listed");
  assert.deepEqual(run.guideCalls.map((one) => one.args), [{ action: "get", slug: "issue-flow" }], "one get, and no list");
});

test("a section of such a skill is this copy's own and costs no call", async () => {
  const run = await asked("issue-flow", "verbs");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^# The verb for each act of core's method/u);
  assert.deepEqual(run.guideCalls, [], "nothing asked of the tracker for a section it does not serve");
  const tracked = await asked("issue-flow", "verbs", "--tracker");
  assert.equal(tracked.status, 1);
  assert.match(tracked.stderr, /`verbs` is a section of issue-flow this plugin holds, and the tracker serves none/u);
});

test("a tracker that does not answer leaves the bundled sections, said to ship no copy of the method", async () => {
  const run = await asked("qa");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout.split("\n")[0],
    /^The qa method is the tracker's guide, and the tracker did not answer \(.*the tracker fell over for this case\); this plugin ships no copy of it, only the sections below\./u);
  assert.match(run.stdout, /References, each `forge guide qa <reference>`:\n {2}judging /u);
  const strict = await asked("qa", "--tracker");
  assert.equal(strict.status, 1, "--tracker asks for core's page and takes no fallback");
  assert.match(strict.stderr, /core's guide `qa` did not answer/u);
});

test("issue-flow never sends the reader to SKILL.md or promises a bundled method, on a 404 or an unreachable tracker", async () => {
  try {
    state.issueFlow = "missing";
    const missing = await asked("issue-flow");
    assert.equal(missing.status, 0, missing.stderr);
    assert.match(missing.stdout, /the tracker's guide.*serves no guide of that name/su);
    assert.doesNotMatch(missing.stdout, /SKILL\.md|copy bundled/u, missing.stdout);
    assert.match(missing.stdout, /References, each `forge guide issue-flow <reference>`:/u);
    state.issueFlow = "down";
    const down = await asked("issue-flow");
    assert.equal(down.status, 0, down.stderr);
    assert.match(down.stdout, /did not answer \(.*the tracker is down\).*ships no copy of it/su);
    assert.doesNotMatch(down.stdout, /SKILL\.md|copy bundled/u, down.stdout);
  } finally {
    state.issueFlow = undefined;
  }
});

test("a skill core serves no page of is answered from this copy with no fallback line", async () => {
  const run = await asked("dispatch");
  assert.equal(run.status, 0, run.stderr);
  assert.doesNotMatch(run.stdout, /fallback|core's served guide/u, run.stdout);
  assert.match(run.stdout, /References, each `forge guide dispatch <reference>`:/u);
});

test("a skill whose method is this copy's own is never asked of the tracker", async () => {
  const run = await asked("master");
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^# Master: /u);
  assert.deepEqual(run.guideCalls, [], "the master's method has no page at core");
  const tracked = await asked("master", "--tracker");
  assert.equal(tracked.status, 1);
  assert.match(tracked.stderr, /--tracker does not apply to master, which is this plugin's own/u);
});

test("the listing names core's summary on the skill whose method is core's, and lists it once", async () => {
  const run = await asked();
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /\nissue-flow\n {2}core's: what issue-flow is about\n {2}`forge guide issue-flow` prints core's page/u);
  assert.equal(run.stdout.split("\n").filter((one) => one === "issue-flow").length, 1, run.stdout);
});
