# `advance` — the ladder is core's

**Twenty-five moves were refused for a name the tracker had retired.** In the Agenfold sessions of
2026-10-30/31 the flow still walked `confirmed`, `developed` and `testing`, rungs core answers
`ISSUE_STATUS_LEGACY`, and the runs gave up on `forge advance` for hand-written REST. So the ladder
is core's issue machine and nothing beside it:

`open → in_progress:plan → approved → in_progress:build → in_progress:test → in_progress:release → awaiting_release` (the last move a release's)

A place inside `in_progress` is that status at a work step. It is written as the status and then the
step, and a row read back is named by its place again, so the entry checks read what the move wrote.
Every move up the ladder that changes the status is an edge core holds, which a case pins against a
copy of the contract.

**A move is read against what core serves before it is sent.** The issue's standing names the moves
core serves from where it stands (`moves`), and a move up the ladder that is not among them is refused
here, naming the ones that are. A standing that cannot be read leaves the move to core's own
transition, which refuses it by name either way: the read is the earlier answer, never the only one.
A park and a set carry their own payload and are judged whole by core.

**A run's lane ends at `in_progress:release`, and the rung above it is a release's.** Core refuses
every move to `awaiting_release` but a release's (`AWAITING_RELEASE_BY_RELEASE_ONLY`, forge REQ-137
BC-2): the merge mark is the one landing verb, and the release that carries the landed issue moves it
and closes it. So this verb sends that move from nowhere — a plain advance at the rung, `--to
awaiting_release`, `--set awaiting_release`, a record write completing the rung and the landing's walk
are each told so before a credential is spent, and the form that once named the move is gone. `--owed`
at the rung still reads what the release and the close will read, the note first, since core refuses
the release's own move without it. A park's return to `awaiting_release` is core's `lifted` edge and
stays a move this verb makes.

**The close from `awaiting_release` is the release's, or the holder's.** A close claims every criterion
was met in scope (forge ISS-1062), so a fail or a skip still standing is refused before anything is
sent unless `--unmet` moves it out, and where each one goes is core's to judge
(`CLOSE_CRITERION_UNPLACED`). Liveness is not the close's: the release record says it. The word
`close` typed as a command is a form, `--to closed` included, so typed below the rung it moves nothing.
Where the release batch closes the issue, a plain advance at the rung is refused, because the verb a run
types after its last record is the one shape that closes it by accident (ISS-158); `--to closed --why`
names the close and its reason. The same holds under any release policy where no release carries the issue: a plain advance never closes it, and `--to closed --why` is the close that rides no release (ISS-163).

**A move can be tried with nothing written.** `--dry-run` runs every check the move runs — the entry
check, the target, the release's close, the lease the write would renew or take, and the moves core
serves from where the issue stands — and prints the calls it would send instead of sending them
(forge REQ-137 BC-3). It is the lane's move alone: a park and a drop are rehearsed by `--owed`, which
already writes nothing, and `--set` and `--reopen` are no step of the lane.

**A retired name is never sent.** The transport refuses a status core does not hold before the
request, naming the place that took it over; `--set` and `--to` refuse one the same way. A park record
written before the ladder was core's names the place it left by its old rung, the same place under
another name, and is read as that place.

**Which criteria carry a verdict is core's count as well as the thread's.** A verdict written through
core's verdict route (`POST /api/issues/:id/verdicts`) posts no comment, so the owed list also reads
core's criteria (`GET /api/issues/:id/criteria`, each criterion's `latest`, the read whose weighing
core's gate decides by): a criterion either source judged owes none. A criterion core routes to the
review (`judge: review`, a code property) is no verdict's to discharge, and core refuses one on it
(`VERDICT_JUDGED_BY_REVIEW`): the list names it as the review's, owed by a run declared `--role
reviewer` through core's review, `forge record review --head`. Where that read is refused, the list is the thread's and says so
beneath it.
