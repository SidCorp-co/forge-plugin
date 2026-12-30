### `awaiting_release` — entered by a release alone; reads the verification and the release note at the close

**Only a release moves an issue here.** A release batch or a release record that names the landed
issue claims it, moves it and closes it; core refuses every other move here
(`AWAITING_RELEASE_BY_RELEASE_ONLY`), and refuses the release's own move until the issue's release note
is saved (`AWAITING_RELEASE_NOTE_MISSING`). So a run writes the note before the release, and
`forge advance <ISS-nn> --owed` at `in_progress:release` names what the release and the close will
read: the note and, on the ladder, the verification.

**Which deployment answers the verification is the route's own.** Where the default branch's landing
deploys to production, it is the deployment that landing built; where production is a separate branch
promoted to, it is the deployment the promotion built, and a reading of the other answers nothing
here. The verification is that deployment's reported identity held against the change that landed,
and a stale or unrelated identity leaves the close unearned.

**The close is the release's, or the holder's once the criteria are met in scope.** Where the release
does not close it, `forge advance <ISS-nn> --to closed --why "<why>"` makes it. A criterion unmet or
failed is moved out first, each named with where it goes in `--unmet`, and core refuses a close that
leaves one unplaced (`CLOSE_CRITERION_UNPLACED`). The release's record says when the change is live.

**A failed reading is the release actor's to repair forward.** The actor that promotes and deploys
takes no way back from here: it repairs in the same direction, or hands the release over carrying
what it observed. That obligation is the release actor's alone, and says nothing about the route a
run shipping its own change takes when its ship fails.
