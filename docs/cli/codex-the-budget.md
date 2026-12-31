# codex — the budget

How many model calls a consult is given, why that many, and what a review cut short is owed and says.
What one call buys and what it is asked at: [the round](codex-the-round.md). How the figure is counted
over a window: [the stats](codex-the-stats.md).

**Three was a constant, and it was the wrong shape.** Over 487 answered consults, 384 ended at exactly
three calls, and what a reply then said tracked the cap and not the difficulty: a clause saying the
reviewer could not check something appears in none of the 22 one-call replies, 10 of the 75 two-call
ones and 251 of the 384 three-call ones. Each clipped file is the one thing that reliably costs a
retrieval round, so it earns one over the base. `--rounds n` is still used exactly as typed.

**Eight, and ten on an incomplete review, because that is where the log stops ending at the budget**
(ISS-184). Three calls, and two for a `bodies` pass on the premise that it had nothing to fetch, left 91
of the last 100 consults ending at their budget. Over the log's 7,215 passes by the budget they started
at, the share ending there was 98% of 4,724 at two, 83% of 786 at three, 58% of 882 at four, 71% of 655
at five, 60% of 57 at six, and first under half at eight (47% of 30). The `bodies` premise was wrong: a
bodies pass at two or three ran 5.1 tool calls against a diff pass's 5.9 and ended at its budget in 97%
of 4,811, so it no longer starts a call lower. Findings grew with the calls a consult reached (3.1 per
consult at one, 5.8 at two, 6.1 at three, 7.2 at five, over the last 100), so the reading a low budget
cut was not reading that found nothing. Ten
calls at December's 99th-percentile 58s still fit the consult's 600s clock. Fewer calls for the same
reading is the other half: the budget counts replies, and every tool call in one reply is served before
the next, which the prompt and `read_file` now say so a reviewer asks for every file it knows it needs at
once. `forge codex stats` over the consults run since is what says whether eight can come down.

**A review that says it could not check is not shown and then patched by the next consult.** It is one
attempt short, so it is given the rest of that attempt up to `codex.roundsMax`, and the caller sees
nothing until it answers. Which is why the first attempt is buffered rather than streamed: "retried
before it is shown" and a stream to stdout cannot both hold, and what streaming was actually for —
telling a slow review from a hung one — is the `call N of M` and tool lines, which print either way.
The predicate is one definition, shared by the field on the row, the trigger and the stats line, and
the one thing it must never match is `CANNOT TELL`: that ruling is what the verification grammar
*asks for* on a risk the reviewer cannot decide, and reading further there buys the same answer at
twice the price.

**The rest of the attempt, and not another one.** Opening a second conversation over the same payload
was 1,053 model calls in seven days whose whole product was reading that was then thrown away: 463 of
1,308 non-recheck consults were cut short, 356 of them at a budget of two, and each paid its first
attempt's calls and then the ceiling. So the messages the first attempt built are what the raised cap
runs on — the tool calls it stopped on are served rather than refused past a cap that no longer
stands, and the reviewer is told once that more calls are available, because it was told they were
gone and that has to stop being true before it reads anything else. What this does *not* do is make a
consult less likely to be cut short: the trigger, the predicate and the ceiling are untouched, so the
retried-at-ceiling share the stats print is not a figure this shape moves. What it moves is the price.
One consequence is worth knowing before two windows are compared: the row's `calls` field now counts
the whole conversation rather than the second attempt alone, so a budget-two consult answering on its
first resumed call reads 3 where it used to read 1, and the calls histogram is comparable only inside
one side of that change.

**A review cut short says so beside its verdict, and the row says it too.** The consult's own line
after the reply gives the calls it used of its budget and whether it ended there, meaning the reviewer
was told before its last call that no further reading would be served, with the flag and the setting
that give the next one more. A cut-short review reads like a finished one, and only the caller holding
it can decide whether what it could not check matters; the same fact is the row's `atBudget`, which
[the stats](codex-the-stats.md) count.
