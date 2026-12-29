# Where every setting comes from, and what withholds a verb

Read this on the first call in a project, when a verb is missing, or before filing into a tracker
you have not filed into before. Nothing here changes between calls, which is why it is not in the
spine.

## Two scopes, and they are not the same scope

The **endpoint and token are the account's** — one Forge instance, one PAT — from
`~/.config/forge/config.json` and nowhere else. Not the environment, and not a `.mcp.json`: doctor
reports one of those naming a `forge` server, with the command that saves the same values.

The **slug is the project's**, from this machine's own record of the project this checkout belongs
to, holding `{ "slug": "<project>" }`; where that record names none, from the forge-runner binding
whose `repo_path` is this checkout, which a runner pane already has. `forge doctor` names the file
that answered beside every other source. Every worktree of one checkout resolves alike. A checkout
carrying a project file of its own is read for nothing, and `forge doctor` names what to do about it.

The slug is demanded **only by a call that needs a project id**, so `tools` and `schema` answer in
a directory that belongs to no project. The project id is looked up from the slug and is never
configured.

## `forge -h` may be missing verbs, and that is deliberate

An agent is offered what it can use and nothing else. A verb disappears for one of two reasons:

- **The capability behind it refuses**, which `forge doctor` probes and records. A record is
  keyed by project and dated, so a refusal that was true once is not read as true forever.
- **A human ran `forge doctor --hide <verb>`, or turned on a job with `forge doctor --job <name>`**,
  which withholds every verb outside that job at once. Either way the verb is unlisted and still
  runs; `forge doctor --show <verb>` puts one back and `forge doctor --job all` puts them all back.
  `forge doctor` names the jobs the project declares and which of them this machine is at.

Nothing is filtered until `doctor` has measured it, and every refusal carries the date it was
measured rather than claiming a permanent fact. `forge doctor` prints what resolves, from which
source, and which capabilities refuse — including the ones whose verbs the filter is hiding, so the
one verb that reports a refusal is never hidden by it.

## Prose language is the tracker's property

**By default the CLI posts what you hand it.** A tracker written in Vietnamese says so:

```json
{ "slug": "sid-growth", "translate": "vi" }
```

Then every `title`, `description` and `body` is rewritten by the bundled `vi-natural` before it is
posted and the CLI prints what went out — **write the source in English**, because a source that
stays English is the source to fix. If `vi-natural` fails or leaves a block untranslated, nothing
is posted at all. `translate` in the project file is what decides it, and the only thing that does.

Which is why SKILL.md sends you to `forge doctor` before a first filing: it prints the language and
its source, and the spine states what a wrong one costs.

The `vi-natural` skill in this same plugin covers writing Vietnamese directly, and its own
references cover the gateway, key and model that translation needs.
