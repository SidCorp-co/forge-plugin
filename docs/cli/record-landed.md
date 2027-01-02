# `record landed`

**A landing built by hand was four calls, and they failed apart.** A change that reached the base
branch outside `forge claim --landed` — merged in a web UI, pushed by a person, landed by a master in
direct mode — owed the tracker everything a landing writes, from the lease to its hand-back. Runs made them as four
or five separate calls, and in the Agenfold sessions of 2026-10-30/31 they failed apart: a mark sent
with no lease (`NO_HOLDER`), a move sent before the mark, a lease written twice (`NO_OP`). Each
failure left the issue half-recorded, and the run that met it could not tell from the refusal which
half stood.

**One verb makes them in the order core's direct mode names.** `forge record landed <ISS> --sha
<40-hex>` follows core's `DIRECT_ORDER` for a master's direct mode, one step after another, each read before the next
is sent:

1. the lease: taken where nothing holds the issue, renewed where this run holds it, refused where
   another run does — then a `draft` is opened and an issue at `open`, `approved` or `reopen` taken
   to `in_progress`, the status the mark is written at. The lease is
   written before a draft is opened, so the open issue is never one a dispatcher could take; taking
   a draft's empty lease is the verb's own, the call recording a landing being the word that no run
   is on it, which `forge claim --unheld` asks of a person anywhere else;
2. the merge mark, written only after `git fetch` of the remote base branch shows that branch
   carries the sha — a commit only this disk holds is no landing — with `--criteria 1,2` on it;
3. the comment: `--comment-file`, or one line naming the sha, the base and the commit's subject,
   `--reason` following the sha;
4. the lease handed back, the last write.

**A refusal stops the verb by name and says what stands.** Each step's refusal ends the call
naming the step, core's own words, and every step already done; nothing after it is sent and the
lease stays with the run. A refusal before the first write leads with `nothing written`; a status
the verb has no road from (`needs_info`, `on_hold`, `closed`, `dropped`) is one, and names
`forge advance <ISS> --owed`. A step already standing is said and not made again — a mark at this sha — so the same call made again resumes where the last one
stopped rather than failing on what it already wrote. The one exception is `--criteria` beside a mark
already standing at the sha: core adds the claims of a re-mark at the same commit (forge ISS-2403),
so the mark is sent again with them rather than the criteria being dropped under a line that says the
landing was recorded (ISS-192).

**The sha is whole and the base is read, not trusted.** A short sha is refused before any request
(`COMMIT_NOT_WHOLE`, as core's mark refuses it), and the base branch is the project's `baseBranch`,
fetched into its remote-tracking ref before the ancestry is asked. `--dry-run` reads the issue and
prints every call the run would make, in order, and sends none. It reads the lease and the status
the way the call does, so where the call would stop it is refused the same way: it may say less
than the call does, and never promises a step the call refuses.

**What it is not.** It does not move the issue to `awaiting_release` and it does not close it. The
mark is the one landing verb; `awaiting_release` is entered by a release alone, which also closes the
issue, and `docs/cli/advance-the-ladder.md` says why no verb here sends that move.
