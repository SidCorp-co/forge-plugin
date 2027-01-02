# SRS §9 — FR-07 — The gate harness

Rev: 1 · Actors: developer, agent · Enforces: BR-01, BR-07, BR-08, BR-13 · Source: docs/HOOKS.md

← [Index](./README.md) · [§8 FR-06 The second opinion](./fr-06-second-opinion.md) · Next: [§10 FR-08 Irreversible commands](./fr-08-irreversible-commands.md)

## Purpose

*Why does this requirement exist?*

Every gate in this product shares four problems: what counts as a write, how a refusal is worded,
what it costs to run, and how it is turned off. Solving each of them once is the difference between
a set of gates and an arrangement — a second account of what a write is would diverge the first
time one of them was corrected.

The cost was measured: registering each gate separately paid a language runtime's startup per gate
per tool call, with several of them reading the same transcript apart.

## Actors

*Who acts here?*

- **The developer**, who switches a gate off and reads why one fired.
- **The agent**, which is refused, and which opens the gate's own document to find the way out.

## Use cases

*What is shared, and what does a refusal owe its reader?*

### UC-07-1 — One process per event

Rev: 1 · Actors: agent · Enforces: BR-08

The host is given one registration per event, and the gates named on it run in one process against
one event, sharing the reads they all need. Before a call the first refusal is the answer and the
rest are not asked; after one, every gate's answer travels together.

- **AC-07-1-1** · Rev: 1 · Proof: plugin/test/hooks/gate.test.mjs "before a call, the first gate to refuse is the answer and the rest are not asked"
  WHEN a call is about to be made THEN the first gate to refuse SHALL be the answer, and the gates
  after it SHALL not be asked.
- **AC-07-1-2** · Rev: 1 · Proof: plugin/test/hooks/gate.test.mjs "after a call, every gate's block and context travel together"
  WHEN a call has been made THEN every gate's answer SHALL be collected and sent together.
- **AC-07-1-3** · Rev: 1 · Proof: plugin/test/hooks/gate.test.mjs "a gate that crashes is skipped and logged, and the line goes on"
  IF one gate crashes THEN the runner SHALL skip it, log it, and ask the rest.
- **AC-07-1-4** · Rev: 1 · Proof: plugin/test/hooks/gate.test.mjs "the deadline runs from the process start, and the last gate reads what is left"
  WHILE the line runs the deadline SHALL be counted from the process start, so the last gate reads
  what is left of it rather than a fresh budget.
- **AC-07-1-5** · Rev: 1 · Proof: plugin/test/hooks/gate.test.mjs "a gate switched off on the line is skipped, and one that is not still answers"
  WHERE the same gate is asked on its own it SHALL answer with the same text as it does in the line.

### UC-07-2 — What counts as a write

Rev: 3 · Actors: agent · Enforces: BR-08, BR-09

Most edits arrive through a shell, so a gate watching the host's edit routes sees a fraction of
them. One account answers for every gate that asks: after a call the disk answers, and before a
call the command's text does, judged where a command starts.

The reach of that account is exactly its mechanism, and the clause says so rather than promising
more. After a call a candidate is a token in the command naming a real file whose mtime is at or
after the moment that call was asked for, so a route that spells its target is covered, one that
computes the name is not, and a tree stamped whole before the call is nobody's work. A candidate the
command's own text claims a write for is settled there. Any other is set aside only where the
repository is asked and answers that it holds nothing about that file, neither a change against the
last commit nor one staged for it — so a call that moved the tree and then read what it moved is
separated from one that handed a path to a route whose text carries no write shape and really
changed it, while a candidate the repository could not be asked about is kept, doubt costing a write
claimed twice rather than one claimed by nobody. What that costs is a route of the second kind
putting a file back to exactly the bytes the repository already holds, which nothing after the fact
separates from never having touched it. Claimed by nothing: a write that lands after its own call
has been judged, and a route that preserves a timestamp it did not set. A file written by another
call of the same request is claimed by whichever call names it, since the calls of one request share
the moment they were asked for.

- **AC-07-2-1** · Rev: 2 · Proof: plugin/test/hooks/writes.test.mjs "a tracked file the same call really changed is a write, whichever route wrote it"
  WHEN a call has left a file whose name the command spells differing from what the repository holds
  THEN the gates SHALL see that file, whichever route changed it.
- **AC-07-2-2** · Rev: 1 · Proof: plugin/test/gates/bash-guard.test.mjs "a literal inside a program is data, and the line that ran it is not"
  IF a write verb appears where a command starts THEN it SHALL count as a write, and one inside a
  data body SHALL not.
- **AC-07-2-3** · Rev: 1 · Proof: plugin/test/gates/bash-guard.test.mjs "a kill by name behind timeout, nice, setsid, ionice or stdbuf is refused in the words a bare one is"
  WHEN a wrapper or a prefix stands before a verb THEN the gates SHALL read the verb it runs.
- **AC-07-2-4** · Rev: 1 · Proof: none yet — ISS-2123
  IF a call wrote a file under a name the command never spells THEN the gates SHALL either see that
  file or SHALL say that they could not.
- **AC-07-2-5** · Rev: 1 · Proof: plugin/test/hooks/writes.test.mjs "a file the checkout stamped before the call began is nobody's write"
  WHERE a checkout stamped every file in it moments before a call, a call that only reads one of
  those files SHALL count as no write.
- **AC-07-2-6** · Rev: 1 · Proof: plugin/test/hooks/writes.test.mjs "a checkout in the same call stamped the files, and the verb after it only named them"
  WHERE a call left a file's timestamp fresh, the command's own text claims no write to it, and the
  repository is asked and answers that it holds nothing about that file, the gates SHALL count no
  write.

### UC-07-3 — A refusal, and the document behind it

Rev: 1 · Actors: agent · Enforces: BR-01

What a refusal must carry is BR-01's, and what it may cost is C-08's; the wording itself lives in
the gate that produces it, because a message assembled anywhere else drifts from what the code
actually refused, and `docs/HOOKS.md` records the four failures that shaped it. What this
requirement adds is that both the refusal and the document behind it have a *checkable* shape, so a
document that argues where it should instruct fails a test rather than a reader's patience.

- **AC-07-3-1** · Rev: 1 · Proof: plugin/test/hooks/hook-how.test.mjs "each document opens with its claim, argues briefly, and points nowhere unreachable"
  WHEN a gate's document is written THEN it SHALL open with the gate's name and its claim, SHALL
  carry its reason as the second paragraph within the cap, SHALL say what is not judged on a line of
  its own, and SHALL stay under the size cap.
- **AC-07-3-2** · Rev: 1 · Proof: plugin/test/hooks/hook-how.test.mjs "each document opens with its claim, argues briefly, and points nowhere unreachable"
  WHEN a gate's document is written THEN it SHALL name no absolute path and SHALL explain no code,
  since only the plugin's own directory travels into an installed copy.
- **AC-07-3-3** · Rev: 1 · Proof: plugin/test/checks/docs/doc-claims.test.mjs "every command a document tells a reader to run is one the CLI has"
  IF a document tells a reader to run a command THEN that command SHALL be one the CLI has.
- **AC-07-3-4** · Rev: 2 · Proof: plugin/test/gates/learning/learning-gate-routes.test.mjs "every teaching this gate writes leads with its route"
  WHEN a gate refuses or teaches a call THEN the first sentence of what it says SHALL name the action
  that clears it, and the shape it met and the reason SHALL follow that sentence.
- **AC-07-3-5** · Rev: 1 · Proof: plugin/test/hooks/hook-how.test.mjs "a gate's page is printed with the line saying its refusal is the route"
  WHEN a gate's document is printed THEN the gate's refusal SHALL be said to be the route to take
  rather than a verdict on the call.

### UC-07-4 — Every gate can be switched off, one at a time

Rev: 1 · Actors: developer · Enforces: BR-07, BR-08

The host has no per-gate switch (C-06), so this is the product's own: one key in the account's
configuration, written by one command, read by the gate process rather than by the registration, so
a switch takes effect without a restart. Why there is one key and not a second beside it is BR-08,
and `docs/HOOKS.md` carries the state that settled it.

- **AC-07-4-1** · Rev: 1 · Proof: plugin/test/hooks/hook-switch.test.mjs "a hook named in hooksOff does not fire, and one not named does"
  WHEN a gate is named in the switch THEN it SHALL not fire, and a gate not named SHALL fire.
- **AC-07-4-2** · Rev: 1 · Proof: plugin/test/hooks/hook-switch.test.mjs "a config that will not parse runs every gate"
  IF the configuration will not parse THEN every gate SHALL run, so a broken switch costs a gate
  firing rather than a gate silently gone.
- **AC-07-4-3** · Rev: 1 · Proof: plugin/test/hooks/hook-switch.test.mjs "every hook honours the switch, not only the ones that read an event"
  WHERE a gate exists it SHALL honour the switch, including a gate that reads no event.
- **AC-07-4-4** · Rev: 1 · Proof: plugin/test/hooks/hook-switch.test.mjs "a name that matches no hook is refused with the near miss"
  IF the name given matches no gate THEN the CLI SHALL refuse and SHALL name the nearest match.

### UC-07-5 — Every refusal is written down

Rev: 1 · Actors: developer · Enforces: BR-13

Refusing too much is this product's characteristic failure, and nothing else finds it: `docs/HOOKS.md`
carries what the years without a log cost. The duty here is that refusing is itself what writes the
line, so no gate can opt in or forget, and that a credential inside a logged line is masked before
it reaches the file.

- **AC-07-5-1** · Rev: 1 · Proof: plugin/test/hooks/hook-log.test.mjs "a refusal from a live hook lands in the log, redacted"
  WHEN a gate refuses THEN the refusal SHALL be written to the log by the act of refusing.
- **AC-07-5-2** · Rev: 1 · Proof: plugin/test/hooks/scrub.test.mjs "a credential named as one is masked whatever its value looks like"
  WHEN a value in a logged line is a credential, or is named as one, THEN it SHALL be masked before
  it is written.
- **AC-07-5-3** · Rev: 1 · Proof: plugin/test/hooks/hook-log.test.mjs "a missing log reads as no entries, not as a throw"
  IF the log does not exist THEN reading it SHALL answer with no entries rather than fail.

### UC-07-6 — A session running a stale copy is told

Rev: 1 · Actors: developer · Enforces: BR-01

The plugin runs from a copy the installer made, and the installer compares versions only (C-01), so
an edit that did not bump the manifest never reaches a session's registration. A session running a
copy the install has moved past is told to restart, and one running the installed copy is told
nothing. What it restarts *for* is the registration, the entries that registration names and the
skills the session loaded; the gate code behind an entry is chosen per call and is already that
session's.

- **AC-07-6-1** · Rev: 1 · Proof: plugin/test/tools/plugin-copy.test.mjs "a session running a copy the install has moved past is told to restart"
  IF the running copy is older than the installed one THEN the CLI SHALL say so and SHALL name the
  restart as the way out.
- **AC-07-6-2** · Rev: 1 · Proof: plugin/test/tools/plugin-copy.test.mjs "an install record this cannot read is silence, not a warning"
  IF the install record cannot be read THEN the CLI SHALL stay silent rather than warn.
- **AC-07-6-3** · Rev: 1 · Proof: plugin/test/checks/shipped-version.test.mjs "every manifest ships the version its package is at"
  WHEN the plugin is packaged THEN every manifest SHALL carry the version its package is at.

### UC-07-7 — What a gate remembers is reaped by the gate that wrote it

Rev: 1 · Actors: agent · Enforces: BR-07

A gate that asks once has nowhere in the file it guards to keep the answer, so the asking is
remembered beside it — one small file per session, per subject, per kind. Nothing removed them and
they reached 29,626 files, taking a machine's temporary filesystem to 97% of its inodes at 58% of
its bytes; the next suite to start died before its first test, on a shared-memory failure whose
message named space. The machine is not this product's, so what the gates leave on it is bounded by
the writer clearing what nobody can still be reading.

- **AC-07-7-1** · Rev: 1 · Proof: plugin/test/hooks/stamps.test.mjs "every stamp lands in one room named for the plugin, which the first write makes"
  WHEN a gate remembers what it asked THEN the record SHALL land in one directory named for this
  product, which the harness makes for itself.
- **AC-07-7-2** · Rev: 1 · Proof: plugin/test/hooks/stamps.test.mjs "one write sweeps every kind past the bound and leaves the ones inside it"
  WHEN one of them is written THEN every record in that directory past the harness's bound SHALL be
  removed, whatever gate wrote it.
- **AC-07-7-3** · Rev: 1 · Proof: plugin/test/hooks/stamps.test.mjs "one write sweeps every kind past the bound and leaves the ones inside it"
  IF a record is inside that bound THEN it SHALL survive the write, since a session running now may
  still read it.

### UC-07-8 — A gate that landed is the gate that fires

Rev: 1 · Actors: developer, agent · Enforces: BR-01

A registration is read once and names its entries by path, which for a long while froze the code
behind those paths too: over three days 44 landings told every open session to restart and 3 of them
moved what a session had registered. So the entries carry the hop and nothing else, and the gate code
comes from the copy the CLI itself would run.

- **AC-07-8-1** · Rev: 1 · Proof: plugin/test/hooks/gate-entry.test.mjs "the entry a session froze runs the copy installed since, not the one beside it"
  WHEN a registered entry is called THEN the gate code it runs SHALL come from the copy chosen at
  that call, not from the copy the entry sits in.
- **AC-07-8-2** · Rev: 1 · Proof: plugin/test/hooks/gate-entry.test.mjs "a chosen copy that will not load leaves the gates running, and says which copy answered"
  IF the chosen copy cannot be loaded THEN the entry SHALL run the gates beside it and SHALL name
  both copies, rather than leave the call unguarded.
- **AC-07-8-3** · Rev: 1 · Proof: plugin/test/hooks/gate-entry.test.mjs "what the registered entries import is exactly what the frozen set declares"
  WHEN the files a restart is owed for are reported THEN the set SHALL be the registration, the
  entries it names and what those import, and nothing else under the hooks tree.

### UC-07-9 — A copy behind the newest released one is told, and an unknown is not agreement

Rev: 1 · Actors: developer, agent · Enforces: BR-01, BR-13

Which copies are installed is a fact about one machine, so a box whose only copy is days old agrees
with itself and reads green. That silence is what this use case removes: the newest released version
is asked of the place a release lands rather than of the box, because a box that has not been
updated is exactly the box that cannot tell. A release therefore leaves the version it published
readable from anywhere the repository is reachable, and the report compares against that. Nothing
here installs, updates or pins anything: a machine deliberately held on an older copy is a state
this states and does not refuse.

- **AC-07-9-1** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "a copy behind the newest released one is named with the newer version and the count"
  WHEN the report runs AND the running copy is older than the newest released version THEN the
  report SHALL name both versions, SHALL count only the releases it can see published, and SHALL
  name what has to happen for the newer copy to be the one loaded next.
- **AC-07-9-2** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "a remote that answers with no version tag is said by name, never as agreement"
  IF the newest released version cannot be read THEN the report SHALL say which step could not
  answer and SHALL NOT describe the running copy as current.
- **AC-07-9-3** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "no marketplace registration for this plugin is said by name, never as agreement"
  IF no registration names a directory this plugin is installed from THEN the report SHALL say so
  and SHALL leave the comparison unmade rather than answer it from the running copy alone.
- **AC-07-9-4** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "a copy that is the newest released one is one green row naming where that was read"
  WHERE the running copy is the newest released version, the report SHALL say so and SHALL name
  where that version was read.
- **AC-07-9-5** · Rev: 1 · Proof: tools/test/run/release/run-released-version.test.mjs "the release leaves the version it shipped readable on the remote without a fetch"
  WHEN a release is published THEN it SHALL leave the version it published on the remote in a form
  a second machine reads without fetching the repository.
- **AC-07-9-6** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "the report asks the remote and writes nothing to the tree it asked through"
  WHILE the report is asking for the newest released version, it SHALL leave the checkout it asks
  through exactly as it found it.
- **AC-07-9-7** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "an ask that never answers is bounded, and comes back as an unknown rather than a wait"
  WHILE the report is asking for the newest released version, the ask SHALL be bounded in time,
  SHALL never wait on a person for a credential, and SHALL cost the report no more than one note
  when it does not answer.
- **AC-07-9-8** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "a source that is itself behind is named as the thing to move first"
  IF the directory the plugin is installed from is itself older than the newest released version
  THEN the report SHALL name that directory as what has to move before installing anything would
  reach the newer copy.
- **AC-07-9-9** · Rev: 1 · Proof: tools/test/run/release/run-released-version.test.mjs "a release that cannot publish its version stops and names the resume that publishes it"
  IF a release cannot publish the version it shipped THEN it SHALL stop and SHALL name the step to
  resume from, rather than complete with that version unpublished.
- **AC-07-9-10** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "a block longer than the bound does not spend the remote's budget"
  WHILE the report is waiting for the newest released version, the bound SHALL be measured from
  where the report begins waiting for the answer, because the ask is issued before the checks it
  overlaps and a report that holds its own loop through them would otherwise charge that time to
  the remote and call an answer that arrived a silence.
- **AC-07-9-11** · Rev: 1 · Proof: plugin/test/tools/services/doctor/release.test.mjs "the ask is already running before the row is read, not begun by reading it"
  WHEN the row for the newest released version is read THEN the ask SHALL already have been running
  while the checks before it ran, because an ask begun by the reading costs the report its whole
  round trip rather than only what it is slower than those checks by.

## Business rules enforced

*Which rules of the BRD does this requirement carry out?*

| Rule | How this requirement carries it |
|---|---|
| BR-01 | the shape of every refusal and the shape of the document behind it are both checked |
| BR-07 | the switch and the scope are the account's and the project's, never assumed; and what the gates leave on a machine of someone else's is bounded |
| BR-08 | one account of what a write is, one place a gate is switched off |
| BR-13 | every refusal is logged by the act of refusing, so a false positive is findable |
