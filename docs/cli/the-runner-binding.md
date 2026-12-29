# the runner binding

A runner pane's configuration home holds a record only for the projects somebody adopted there, so
the master of any other project was refused and sent to `forge doctor --adopt`, a write into the
runner's own home that a master does not make unasked (ISS-176). The runner had already said which
project that path is, in the table it keeps for itself.

**Why a record still outranks it.** A record is where a person chose, and a table the runner wrote
is a fact about a path. The same reasoning bounds what is taken: which project, and nothing about
how that project works, so a pane reading through a binding gets every other key's default rather
than another box's guess at it.

**Why it is read where the runner reads it.** `FORGE_RUNNER_CONFIG_DIR`, else `forge-runner/` under
the configuration home, is the daemon's own lookup; a second rule here would let a pane and its
daemon disagree about which table binds them.

**Why `.forge.json` stays unread.** A committed file is every box's and a binding is this box's,
the line ISS-1403 drew; reading a slug out of the checkout would hand one tracker's slug to every
box that clones it. Where neither answers, the refusal names both files that would.
