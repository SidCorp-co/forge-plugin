# judge-writes — a judge writes its verdicts and its report, nothing else

Why: a judgement states what it found and changes nothing else; this is enforced.

It governs a qa judge session alone, read from its brief, and refuses a `forge` or `forge-runner`
call that changes a record other than a verdict (a non-`verdict` `forge record`, a new issue, a
status move, a lease claim, a raw mutating call) and any local config write. A raw `forge-runner
api` call writes where it names a writing method or sends a body (`-d`, `-f`, `-F`, stdin
included): the runner sends POST then, and only `-X GET` beside a body reads.

Open to a judge: a requirement's `requirements/<REQ-n>/verdicts -X POST` (ISS-588); a Forge Box,
`projects/<id>/boxes -X POST` and its `acts`, `acts/<act>/shot`, `attach`, `sign-in`, `spans`,
`spans/<span>/clip`, `recording`, `ticket` and `close`; the lookups `projects/<id>/capabilities/check`
and `memory/search`; and `issues/<the brief's issue>/attachments -X POST` for evidence.

A criterion you can only show by writing records: a `skipped` verdict whose `--why` names what would
settle it. A refusal you believe is wrong: put it to the user. `forge record verdict` and `forge
comment` are always open.

Not judged: master and builder runs, git (bash-guard), and every read.
