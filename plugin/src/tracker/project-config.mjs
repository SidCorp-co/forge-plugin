/* What the project says about where a change goes and what it can be walked against, from the
   tracker and never re-declared in a checkout. Unread keeps today's behaviour, since no decision
   is not a decision to ship without a person. The tracker's own column names are reached by
   property access and printed nowhere — src/checks/tracker-names.mjs. docs/cli/doctor.md. */
import { once } from "../resolve/config.mjs";
import { RELEASE_MODES, landingScope, releaseScope, slugIfAny } from "../resolve/settings.mjs";
import { NOT_STATED } from "../goals.mjs";
import { scoped } from "./rest.mjs";
import { leaves, REDACT_ROUTE } from "./credentials/guard.mjs";

export { credentialHits, credentialLeak, leakRefusal, redactedCopy, storedCopies, storedCopyLine,
  unreadRefusal } from "./credentials/guard.mjs";

const CONFIG_SOURCE = "the tracker's project config";
const DEPLOY_SOURCE = "the tracker's project detail";

/* The three release models the tracker declares, and the only place this CLI names them: `none` is
   no release step at all, `promote` moves code from the staging branch to the live branch by the
   strategy, and `publish` moves no ref and acts on a live deploy binding. A fourth word is read as
   no declaration, not as a fourth behaviour — a waiver inferred from a word nothing here understands
   is the one reading that lets a release out with nobody's hand on it. */
const MODELS = ["none", "promote", "publish"];
const [NO_RELEASE, PROMOTE] = MODELS;

const [AUTO] = RELEASE_MODES;
const RELEASE_KEY = "release";

/* A word the key does not take falls back with the rest, as every key of that file does
   (docs/two-levels.md), and is named here because this row is the only place that would otherwise
   report a value somebody wrote as an absence. */
const unsetSaid = (release) => (release.unknown === undefined
  ? `this project's own \`${RELEASE_KEY}\` key being unset`
  : `this project's own \`${RELEASE_KEY}\` key holding \`${release.unknown}\`, which is no value of `
    + `it — it takes ${RELEASE_MODES.join(", ")}`);

/* Which level answered the one switch about production, and in the words the report prints after its
   arrow. The project's own `release` key is read first and `pipelineConfig.autoProdDeploy` behind it
   — not as a second source but as the level the switch moved off (ISS-2190). A project that never set
   the key reads as it did before that move, which is why the flag is a fallback and not a twin, and
   `manual` is what neither level having spoken resolves to. */
const switchOf = (config, release) => (release.value
  ? { autoProd: release.value === AUTO, autoProdFrom: release.from }
  : { autoProd: config?.pipelineConfig?.autoProdDeploy === true,
    autoProdFrom: `${CONFIG_SOURCE}, ${unsetSaid(release)}` });

/* The live branch is the promoting model's field and no other's: the tracker serves it non-null only
   there and forbids reading it elsewhere, so it is null here wherever the model has none rather than
   whatever the row happened to carry. The strategy goes the same way, being how a promotion moves
   code and nothing where there is no promotion. `said` is what the project declared, kept so a
   refusal can name a value this CLI did not recognise instead of calling it absent. A caller that
   hands no reading gets the one an unset key gives, never the calling process's own file: that file
   belongs to whichever checkout the process stands in, which is not the project `config` came from. */
const UNDECLARED = { value: null, from: null };

export const releaseFrom = (config, release = UNDECLARED, qa = null) => ({
  staging: config?.baseBranch ?? null,
  model: MODELS.includes(config?.releaseModel) ? config.releaseModel : null,
  said: config?.releaseModel ?? null,
  live: config?.releaseModel === PROMOTE ? config?.liveBranch ?? null : null,
  strategy: config?.releaseModel === PROMOTE ? config?.releaseStrategy ?? null : null,
  ...switchOf(config, release),
  qa,
  from: CONFIG_SOURCE,
});

/* The qa word off the policy document core serves it on now (GET /:id/policy), not the project row
   where `pipelineConfig.qa` once sat (ISS-21); null where the read did not answer, and judgementOf
   normalises it against QA_MODES. */
const qaDeclared = (answer) => answer?.document?.qa ?? null;

/* A policy is read when it declares a model this CLI knows and, where that model promotes, names the
   branch it promotes to. Nothing else is asked for: two of the three models declare no such branch,
   so a predicate that wanted one would refuse the projects whose policy is complete. */
const readable = (policy) => Boolean(policy?.model)
  && (policy.model !== PROMOTE || Boolean(policy.live));

const UNREAD_CONFIG = "the project config could not be read";

export const unreadFrom = (why) => ({ unread: why, from: CONFIG_SOURCE });

export const policyUnread = (policy) => policy?.unread ?? null;

const firstLine = (said) => String(said).split("\n")[0];

export const fenceWay = (why) => /PAT_PROJECT_OUTSIDE_FENCE/u.test(String(why))
  ? " — this credential is fenced away from the project; read it with the project's own checkout credential: "
    + "FORGE_PROJECT_SLUG=<project slug> FORGE_BORROW_FROM=<that checkout's config.json> and the same command"
  : "";

/* Each says what the branch is and where the name came from, in one clause, because a caller prints
   it inside a sentence about that branch and a reader of a refusal has to know from it whether to
   declare a branch or to fetch a ref. */
const DECLARED_BASE = "the branch this project declares a change lands on, read off the tracker's "
  + "project config";
const RECORDED_DEFAULT = "the branch this checkout recorded as the remote's own default, this "
  + "project having declared none";

/** Which branch a landing is read against, and where that name came from. Three shapes, because two
 *  of them are not one: a project read to declare no branch a change lands on is an absence and
 *  falls back to git's record of the remote's default as this reading always did, while a project
 *  whose configuration did not read is a question nobody answered and refuses — the write that
 *  reading licenses is terminal, so a fallback there could end a landing against the branch a
 *  release promotes to rather than the one a change lands on, which is ISS-1802's defect the other
 *  way round. `from` is carried rather than derived at the caller because two sources for one
 *  reading are a precedence, and one a reader cannot see is one nobody can undo. */
export const landsOn = (policy) => {
  const why = policyUnread(policy);
  if (why) {
    return { branch: null, from: null, route: "forge doctor",
      unsettled: `${UNREAD_CONFIG}, so nothing here says which branch a change lands on, and the `
        + "branch this checkout recorded as the remote's own default is the branch a release "
        + `promotes to on a project that promotes: ${firstLine(why)}` };
  }
  if (!policy) {
    return { branch: null, from: null, route: null,
      unsettled: "this checkout names no project, so nothing here says which branch a change lands on" };
  }
  return policy.staging
    ? { branch: policy.staging, from: DECLARED_BASE, unsettled: null, route: null }
    : { branch: null, from: RECORDED_DEFAULT, unsettled: null, route: null };
};

// cm:guard core's policy qa enum is self|independent (GET /projects/:id/policy); a word not in this list reads as not-independent — keep in step with forge-core's policy schema (ISS-21)
export const QA_MODES = ["independent", "self"];

/* Derived, never asked for again: a model that moves no ref at the release and deploys production on
   its own means a push IS the deploy, so the candidate is judged before it. Promotion lands first
   and moves the code afterwards, so the merge sits ahead of the judging there. docs/cli/doctor.md. */
const routeFrom = (policy) => {
  if (!readable(policy)) return null;
  return policy.model !== PROMOTE && policy.autoProd ? "before-merge" : "after-merge";
};

export const landingRoute = (policy, override) => {
  if (override?.value) return { value: override.value, from: override.from };
  const derived = routeFrom(policy);
  return { value: derived ?? NOT_STATED, from: policy?.from ?? CONFIG_SOURCE };
};

export const judgementOf = (policy) =>
  (QA_MODES.includes(policy?.qa) ? policy.qa : NOT_STATED);

const [INDEPENDENT] = QA_MODES;

/** Whether the judgement between in_progress:test and in_progress:release is an independent run's, asked here and
 *  nowhere else: a reader comparing the mode by hand is a second spelling to drift. */
export const asksIndependent = (policy) => judgementOf(policy) === INDEPENDENT;

/* Whether a person is shown the change before it goes out. A promotion is itself that showing, and a
   model declaring no release step leaves no moment before one at which anybody could be shown
   anything — so both answer no, and only a publication nobody automated waits. */
export const waitsForPerson = (policy) => {
  if (!readable(policy)) return true;
  if (policy.model === NO_RELEASE || policy.model === PROMOTE) return false;
  return !policy.autoProd;
};

/* Which of the three unread shapes a policy is in and what would end each, said once: the closing
   rung's refusal, the report's owed line and the report's own row all print this, and a second
   wording of one of them is the whole of ISS-1918. */
const unreadable = (policy) => {
  if (policy.said && !policy.model) {
    return {
      owed: `this project declares the release model \`${policy.said}\`, which this CLI does not `
        + "know, so nothing here says what a release is or whose act it would be",
      clears: `a project declaring one of ${MODELS.join(", ")} is what settles this`,
    };
  }
  if (!policy.model) {
    return {
      owed: "this project declares no release model, so nothing here says what a release is or "
        + "whose act it would be",
      clears: `a project declaring one of ${MODELS.join(", ")} is what settles this`,
    };
  }
  /* The third shape, and the only one a model this CLI knows can be in. */
  return {
    owed: "the live branch is unset under a model that promotes to it, so nothing says where a "
      + "release lands",
    clears: "a project naming the branch it promotes to, where production deploys on its own, owes a "
      + "person nothing at this rung",
  };
};

const SETTINGS_SCREEN = "; this CLI writes neither the model nor the branch, which are declared on "
  + "the tracker's own project settings screen";

const promotion = (policy) => (policy.staging
  ? `the promotion from ${policy.staging} to ${policy.live}`
  : `the promotion to ${policy.live}`);

/** Whose act a held closing rung waits for: a person's, or the release batch that promotes the change
 *  and closes the issue on the tracker's own path. Every reader of the answer branches on this and
 *  never on the sentence. */
export const BY_PERSON = "person";
export const BY_BATCH = "batch";

/* What is still owed before an issue at the closing rung may close, whose act it is and what would take the rung out of it, in one walk rather than two: a refusal wording the gap differently from the report it was sent to read is the whole of ISS-1918, and two walks are where that starts. Null where nothing is owed. Not `waitsForPerson` above, which asks whether one is shown the change before it goes out and answers no for any pair of distinct branches: reading it here would close an issue whose promotion nobody had made. Silence is a person's, never an automatic release (ISS-1147). */
export const releaseOwedOf = (policy) => {
  const why = policyUnread(policy);
  if (why) {
    return {
      by: BY_PERSON,
      owed: `${UNREAD_CONFIG}, so nothing here says a release happened: ${firstLine(why)}`,
      clears: "the read answering is what settles this, and no change to the project would",
    };
  }
  if (!policy) {
    return {
      by: BY_PERSON,
      owed: "this checkout names no project, so nothing here says a release happened",
      clears: "a checkout naming its project is what settles this",
    };
  }
  if (!readable(policy)) {
    const held = unreadable(policy);
    return { by: BY_PERSON, owed: held.owed, clears: `${held.clears}${SETTINGS_SCREEN}` };
  }
  /* The one model that owes nobody anything here: it declares there is no release step, so a change
     that has landed and been verified is out, and the rung it would rest at is over (G-11). */
  if (policy.model === NO_RELEASE) return null;
  /* An automatic production deploy under promotion deploys the live branch and moves nothing onto
     it: the move is the release batch's, and the tracker cuts one only from issues still resting at
     the rung, so a run closing here takes the issue out of the release that would have shipped it
     (ISS-2409). Nobody is owed an act; the release itself still is. */
  if (policy.model === PROMOTE && policy.autoProd) {
    return {
      by: BY_BATCH,
      owed: `${promotion(policy)}${policy.strategy ? `, by ${policy.strategy},` : ""} is the release `
        + `batch's: production deploys ${policy.live} on its own and moves nothing onto it, and the `
        + "tracker cuts a batch only for an issue still resting at this rung",
      clears: "the batch that promotes the change closes the issue itself, naming that release; a "
        + "promotion made outside a batch closes it once it is recorded",
    };
  }
  /* A publication the project makes without being asked was the release. */
  if (policy.autoProd) return null;
  return {
    by: BY_PERSON,
    owed: policy.model === PROMOTE
      ? `${promotion(policy)}${policy.strategy ? `, by ${policy.strategy},` : ""} is a person's`
      : "the release is an act on this project's live deploy binding, and nothing here says it has "
        + "been made",
    clears: "a production that deploys on its own is what would take a person out of this rung",
  };
};

/** Whether the batch release closes issues, off a policy this CLI read; an unread, personal or absent release is a project that has not said. */
export const releaseCloses = (policy) => readable(policy) && releaseOwedOf(policy)?.by === BY_BATCH;

/* The declaration behind a policy that owes nobody, which the walk above has no branch for: it stops
   at null, and a reader handed only that cannot tell a policy this CLI read from one it never
   consulted. Built from the very details the doctor's rows print, so a reader holding the two
   readings of one project sets them side by side; the switch's row joins the model's only where the
   switch is what decided (ISS-1656). */
const nobodyOwed = (policy) => ["nobody owes this release an act. release model  "
  + modelDetail(policy), ...(policy.model === NO_RELEASE ? [] : [`production deploy  ${deployDetail(policy)}`])]
  .join("; ");

/** What the policy answers whether or not it leaves anybody an act, in one sentence: the gap and its
 *  way out where somebody is owed, the declaration that ends the rung where nobody is. */
export const releaseAnswer = (policy) => {
  const held = releaseOwedOf(policy);
  return held ? `${held.owed} — ${held.clears}` : nobodyOwed(policy);
};

export const releaseLine = (policy) => {
  if (!readable(policy)) return null;
  if (policy.model === PROMOTE) {
    return ["promotion", `to ${policy.live}, ${policy.autoProd ? "automatic" : "a person's, owed"}`];
  }
  if (policy.model === NO_RELEASE) return ["review", "none, by project config"];
  return policy.autoProd ? ["review", "none, by project config"] : null;
};

/* What a policy this CLI cannot read leaves a person, in the one clause every row reporting such a
   policy prints. Built from the two answers the flow spends on it — the look's park and the close's
   entry check — so no row scopes the wait narrower than what refuses: rows naming the park alone
   while the close was refused too is ISS-1827. */
const personWaits = (policy) => [
  waitsForPerson(policy) && "a user-facing change parks for a person's look before awaiting_release",
  releaseOwedOf(policy)?.by === BY_PERSON && "every change's close is a person's",
].filter(Boolean).join(", and ") || "nothing waits for a person";

export const releaseConflict = (policy) => {
  if (!policy?.autoProd || readable(policy)) return null;
  return `production deploys are automatic and ${unreadable(policy).owed}: ${personWaits(policy)} `
    + "until that is declared";
};

/* Three states, one value each: a policy read, `null` where no project is named, and this where the
   read did not happen, said here too since a boolean reader has nowhere to put it (ISS-1663). `at`
   is handed to `releaseScope`, whose own line says what a reading aimed elsewhere needs it for.
   Memoised per pair of the two things the answer is read off: the project the tracker half is asked
   under, which `useProject` can move mid-process, and the checkout the switch is read out of. Keyed
   on either alone, a second reading gets the first one's other half back (ISS-2730). */
const policies = new Map();

const readPolicy = async (at) => {
  const [answer, policy] = await Promise.all([
    scoped("forge_config", { action: "get" }, true),
    scoped("forge_config", { action: "pipeline" }, true),
  ]);
  if (answer?.config) return releaseFrom(answer.config, releaseScope(at), qaDeclared(policy));
  const why = answer?.refused ?? "the tracker answered for this project with no config on it";
  console.error(`release policy: ${UNREAD_CONFIG}, so every reading of it this command makes is of a `
    + `project that has declared nothing — which this one may not be: ${firstLine(why)}${fenceWay(why)}`);
  return unreadFrom(why);
};

export const releasePolicy = (at = null) => {
  const slug = slugIfAny();
  if (!slug) return Promise.resolve(null);
  const key = JSON.stringify([slug, at]);
  if (!policies.has(key)) policies.set(key, readPolicy(at));
  return policies.get(key);
};

const HOST = /^https?:\/\//u;


const labelOf = (at) => {
  /* An index distinguishes nothing, and `url` alone says nothing the heading does not. */
  const path = at
    .filter((one) => !/^\d+$/u.test(one))
    .map((one) => one.replace(/([a-z0-9])([A-Z])/gu, "$1 $2").toLowerCase());
  return (path.length > 1 ? path.filter((one) => one !== "url") : path).join(" · ");
};

/* User-info carries a password and a query a signed token, so a host is printed trimmed to what
   gets an agent there — citable, which is what keeps the refusal on the whole value escapable. */
const shownHost = (value) => {
  try {
    const url = new URL(value);
    const rides = url.username || url.password || url.search || url.hash;
    return rides ? `${url.origin}${url.pathname}` : value;
  } catch {
    return null;
  }
};

/* The one key the guard lets through, and by name because it names a non-secret: a key nobody
   recognised stays guarded, and an address under this one is guarded whatever its scheme. A display name
   is the project's word for the role a login signs in as — docs/cli/the-credential-guard.md. */
const DISPLAY_NAME = new Set(["label"]);
/* Wider than `HOST`, which picks what may print: an address of any scheme, in any case, anywhere in
   the value, since user-info rides on all of them and a label can hold one after some prose. */
const ADDRESS = /[a-z][a-z0-9+.-]*:\/\//iu;

/** A host is told by the shape of its value, never by a list of keys: the field set grows, and a
 *  rule printing everything not named as a secret prints tomorrow's by default. So a string beside
 *  a host is not its label however much it reads like one — `testCredentials` holding a login URL
 *  is the tracker's shape, and the password beside it would print unasked. Everything that is not a
 *  host is withheld, prose included: the bindings carry no key a note could be read from. */
export const deployFrom = (deploy) => {
  const urls = [];
  const rest = [];
  for (const one of leaves(deploy)) {
    const shown = HOST.test(one.value) ? shownHost(one.value) : null;
    if (shown) urls.push({ label: labelOf(one.at), url: shown });
    const guarded = ADDRESS.test(one.value) || !DISPLAY_NAME.has(one.at.at(-1));
    if (shown !== one.value) rest.push({ ...one, guarded });
  }
  return {
    urls,
    withheld: rest.map((one) => ({ label: labelOf(one.at), value: one.value, guarded: one.guarded })),
    from: DEPLOY_SOURCE,
  };
};

export const deployed = (deploy) => Boolean(deploy && (deploy.urls.length || deploy.withheld.length));

/* Two keys of the bindings are not the staging deploy, and they go by name: the live binding is the
   production one, whose hosts printed under a staging heading would be a false reading, and the
   limits are a blob the tracker gives a write door of its own, holding neither a host nor a
   credential. Dropped rather than the rest being picked, so a key the tracker grows next is withheld
   by the rule above rather than dropped out of the guard that reads it. */
const NOT_STAGING = new Set(["live", "limits"]);
const PREVIEW = "preview";

/** The staging half of a project's deploy bindings, under this CLI's own word for it — the label a
 *  host or a withheld value is printed under is built from these keys, and the tracker's word for
 *  the half is not one a reader of this CLI has ever been shown. The test credentials sit beside
 *  both halves rather than inside either, so they arrive here as the bindings hold them. */
export const stagingOf = (bindings) => (bindings
  ? Object.fromEntries(Object.entries(bindings)
    .filter(([key]) => !NOT_STAGING.has(key))
    .map(([key, held]) => [key === PREVIEW ? "staging" : key, held]))
  : bindings);

const NO_RECORD = "the project detail answered with no project record";

const NO_BINDINGS = "the project record carried no deploy bindings at all, where a project that "
  + "configured none carries them empty";

const unread = (refused) => ({ ...deployFrom(undefined), refused });

/** The deploy one project row holds. The tracker answers `null` for a project that configured no
 *  bindings, so a row without the key is a reading that did not happen, and it takes the refused
 *  shape rather than the empty one: read as empty, it printed `none` and disarmed the guard for a
 *  project holding ten logins (ISS-2050). */
export const bindingsOf = (project) => (project.environments === undefined
  ? unread(NO_BINDINGS)
  : deployFrom(stagingOf(project.environments)));

const DOCUMENT_SOURCE = "the project document";

const NO_ENVIRONMENTS = "the project document named no deploy targets, where a document declaring "
  + "none names them empty";

/* The keys of a declared environment that hold a host: the rest are a tier, a branch, a binding's id
   and a testing profile's name, none of them a credential, and each would be withheld and matched
   against every payload as one if it were kept. */
const hostsOf = (one) => ({
  ...(one?.url ? { url: one.url } : {}),
  ...(one?.services ? { services: one.services } : {}),
  ...(one?.verification?.runtime ? { verification: one.verification.runtime.map((probe) => ({ url: probe?.url })) } : {}),
});

/** The staging deploy a project document declares (`GET /projects/:id/config`), where the tracker
 *  keeps a project's environments rather than on its row: every environment but production, by the
 *  name the project gave it, holding its hosts. The document carries no credential — a login's value
 *  is served only through a testing profile — so nothing is withheld; a document the project never
 *  declared is a project with no deploy, and one declaring no environments is a reading that did not
 *  happen. */
export const documentDeploy = (held) => {
  if (held?.refused) return unread(held.refused);
  if (held?.declared === false || held?.document === null) return deployFrom(undefined);
  const environments = held?.document?.environments;
  if (!environments || typeof environments !== "object") return unread(NO_ENVIRONMENTS);
  return { ...deployFrom(Object.fromEntries(Object.entries(environments)
    .filter(([, one]) => one?.tier !== "production")
    .map(([name, one]) => [name, hostsOf(one)]))), from: DOCUMENT_SOURCE };
};

/** Null is a checkout naming no project, which holds none of a project's credentials to carry; a reading that did not answer is the deploy's own empty shape carrying `refused`, so every walker below still meets arrays and only the credential guard acts on the field (ISS-487). A row carrying its bindings is read off the row; one carrying none is a tracker that keeps them in the project document, which is read instead. */
export const stagingDeploy = once(async () => {
  if (!slugIfAny()) return null;
  const answer = await scoped("forge_projects.get", {}, true);
  if (!answer?.project) return unread(answer?.refused ?? NO_RECORD);
  if (answer.project.environments !== undefined) return bindingsOf(answer.project);
  return documentDeploy(await scoped("forge_config", { action: "document" }, true));
});

const NO_PROFILES = "the testing-profiles read answered with no profiles list";

/** The `forge_config.testing_profiles` answer in this CLI's words, {id, route} per profile. A read
 *  that did not answer carries `refused`; a project declaring none carries an empty list. */
const profilesOf = (answer) => {
  if (answer?.refused) return { refused: answer.refused };
  const list = answer?.profiles;
  if (!Array.isArray(list)) return { refused: NO_PROFILES };
  return { list: list.map((one) => ({ id: one.profileId, route: one.valueDoor?.route ?? null })) };
};

/** Read apart from the deploy: a project declares a testing profile with no staging deploy of its
 *  own, and a judge reading the credentials row's `none` skipped a login it could have read at the
 *  profile's door (FB-45). Null is a checkout naming no project. */
export const testingProfiles = once(async () => {
  if (!slugIfAny()) return null;
  return profilesOf(await scoped("forge_config.testing_profiles", {}, true));
});

const NOTHING_DEPLOYS = "and nothing here says the host deploys on push: `awaiting_release` asks the "
  + "verification to name the deployment that built the commit this change landed at";

const NO_DEPLOY = "none configured";

const UNREAD_DEPLOY = `${DEPLOY_SOURCE} did not answer, so nothing here says what this project holds`;

const UNSET = "unset on the project";

/** Each label of what is withheld once, with how many values carry it where more than one does: ten
 *  logins are three labels rather than thirty, and the count is what a judging run decides on. */
export const heldLabels = (held) => {
  const counts = new Map();
  for (const one of held) counts.set(one.label, (counts.get(one.label) ?? 0) + 1);
  return [...counts].map(([label, count]) => (count > 1 ? `${label} ×${count}` : label)).join(", ");
};

/** One reading of `withheld`: the branches cannot disagree, and *none* is said rather than inferred from an absent line (ISS-477). */
const credentialRows = (held, asked) => {
  const out = [{ level: "ok", label: "test credentials", detail: held.length
    ? `${asked ? "below, printed once" : `${held.length} value(s) held, forge doctor --credentials`}  ← ${DEPLOY_SOURCE}`
    : "none" }];
  if (asked) {
    return [...out, ...held.map((one) => ({ level: "ok", label: one.label, detail: one.value })),
      { level: "ok", label: "copied onto an issue", detail: "a copy an issue's stored sessionContext "
        + `carries is taken off with ${REDACT_ROUTE("<ref>")}` }];
  }
  if (held.length) out.push({ level: "ok", label: "held, not printed", detail: heldLabels(held) });
  return out;
};

/* What the blank costs, per branch, because the two cost different things: the promoting model's
   branch is where the release lands and its absence is what parks the rung, while the branch a
   change lands on is what a merged mark's note reads and nothing about a release turns on it. One
   sentence for both said the park waited on the staging branch, which under a model-read policy it
   never does (consult 43e3ad F1). */
const branchRow = (label, held, from, costs) => (held
  ? { level: "ok", label, detail: `${held}  ← ${from}` }
  : { level: "note", label, detail: `${UNSET} — ${costs}` });

const NO_STAGING = "nothing says which branch a change lands on, so a merged mark has none to read "
  + "and asks for it on the write";

const NO_LIVE = (policy) => `a release has no branch to land on, so ${personWaits(policy)} until it `
  + "is set";

/* What each model means, in this CLI's words rather than the tracker's, so a report says what the
   value costs the reader instead of handing them a word to look up. */
const MEANS = {
  none: "there is no release step, so a change that has landed and been verified is out",
  promote: "the release moves code from the staging branch to the live branch",
  publish: "the release is an act on a live deploy binding, and no branch moves",
};

const modelDetail = (policy) => `${policy.model} — ${MEANS[policy.model]}  ← ${policy.from}`;

const deployDetail = (policy) => `${policy.autoProd ? "automatic" : "a person's"} — a user-facing `
  + `change ${waitsForPerson(policy) ? "waits for" : "ships without"} a person's look  ← `
  + policy.autoProdFrom;

const modelRow = (policy) => (policy.model
  ? { level: "ok", label: "release model", detail: modelDetail(policy) }
  : { level: "note", label: "release model", detail: `${policy.said
    ? `\`${policy.said}\`, which is no model this CLI knows`
    : UNSET} — ${personWaits(policy)} until one of ${MODELS.join(", ")} is declared  ← `
    + policy.from });

/* Under the promoting model alone: how the code moves is a field of the move, and there is no move
   under the other two. */
const strategyRow = (policy) => (policy.strategy
  ? { level: "ok", label: "release strategy", detail: `${policy.strategy}  ← ${policy.from}` }
  : { level: "note", label: "release strategy", detail: `${UNSET} — nothing says how the promotion `
    + `moves the code, and the actor making it decides  ← ${policy.from}` });

const policyRows = (policy, landing, drained) => {
  const why = policyUnread(policy);
  if (why) {
    return [{ level: "miss", label: "release policy",
      detail: `${UNREAD_CONFIG}, so nothing below it was read rather than declared: ${firstLine(why)}` }];
  }
  if (!policy) {
    return [{ level: "note", label: "release policy",
      detail: "this checkout names no project, so there is no release policy to read — "
        + personWaits(policy) }];
  }
  const route = landingRoute(policy, landing);
  const out = [
    modelRow(policy),
    branchRow("staging branch", policy.staging, policy.from, NO_STAGING),
    ...(policy.model === PROMOTE
      ? [branchRow("live branch", policy.live, policy.from, NO_LIVE(policy)), strategyRow(policy)]
      : []),
    /* The switch's own level and not the policy's: the model beside it is the tracker's whatever
       happens, and this one row moves between the two (ISS-2190). */
    { level: "ok", label: "production deploy", detail: deployDetail(policy) },
    { level: "ok", label: "where the merge sits", detail: `${route.value}  ← ${route.from}` },
    { level: "ok", label: "independent judgement", detail: `${judgementOf(policy)} between in_progress:test`
      + ` and in_progress:release  ← ${policy.from}` },
    ...drained,
  ];
  if (policy.autoProd) out.push({ level: "ok", label: "", detail: NOTHING_DEPLOYS });
  const said = releaseConflict(policy);
  return said ? [...out, { level: "miss", label: "release policy", detail: said }] : out;
};

/** The hosts, one row each, in the shape the report and the project's record both print. */
export const deployRows = (deploy) =>
  deploy.urls.map((one) => ({ level: "ok", label: one.label, detail: one.url }));

const LOGIN_AT = "a judging run signs in with forge-runner judge-login <profile> <actor>, which hands back "
  + "a session and writes no secret value, and the login leaves core at no other door than";

/** One row per declared testing profile, naming the door its login is read at. No rows where none is
 *  declared; a read that did not answer is a note of its own, as the credentials row is. */
const profileRows = (profiles) => {
  if (!profiles) return [];
  if (profiles.refused) return [{ level: "note", label: "testing profiles", detail: `not read — ${firstLine(profiles.refused)}` }];
  return profiles.list.map((one) => ({ level: "ok", label: "testing profile",
    detail: one.route ? `${one.id} — ${LOGIN_AT}: ${one.route}` : one.id }));
};

/** The project's answer in this CLI's words, one row each with where it was read, in the shape the
 *  one verb reporting every level of configuration prints its own keys in. `drained` comes built by
 *  `drainRows` in rank/drain.mjs, which words the drain for `forge next` too and imports this module,
 *  so the rows are placed here and never worded here. */
export const projectRows = ({ policy, deploy, credentials, drained = [], profiles = null, landing = landingScope() }) => {
  const out = policyRows(policy, landing, drained);
  const login = profileRows(profiles);
  if (deploy?.refused) {
    /* Said on a row of its own rather than left to the deploy note: a judging run reads this row to
       decide whether a login exists, and silence there read as none (ISS-2050). */
    return [...out, { level: "note", label: "staging deploy", detail: UNREAD_DEPLOY },
      { level: "note", label: "test credentials", detail: `not read — ${firstLine(deploy.refused)}` }, ...login];
  }
  if (!deploy) return [...out, { level: "ok", label: "staging deploy", detail: NO_DEPLOY }, ...login];
  const held = deploy.withheld;
  const asked = Boolean(credentials && held.length);
  const ending = credentialRows(held, asked);
  if (!deployed(deploy)) {
    return [...out, { level: "note", label: "staging deploy", detail: policy?.staging
      ? "none on record while the staging branch is named, so the verification the rung owes cites"
        + " the branch and no running host. A host is added on the tracker's own project settings"
        + " screen: this CLI declares no route that writes one"
      : NO_DEPLOY }, ...ending, ...login];
  }
  out.push({ level: "ok", label: "staging deploy", detail: `${deploy.urls.length} host(s)  ← ${deploy.from}` });
  return [...out, ...deployRows(deploy), ...ending, ...login];
};
