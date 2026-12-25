# `tree` — a room's argument tree, on Forge or on this box

What `forge tree` decides that its `-h` cannot carry: where the tree's rules come from, how the copy
that travels with this plugin is kept honest, and why an unset sink refuses. The requirement is this
project's REQ-1; the core it loads is forge-core's REQ-144.

## The rules are forge-core's, loaded as its own build

The tree's rules — what a placement may say, when an ask is outstanding, which decision replaces
which, every refusal code — live once, in forge-core's `packages/argument-tree`, behind one storage
port. Restating any of them here would make two authorities that diverge the first time one is
corrected, so the plugin holds none: every door runs core's own toolset over a sink, and the doors
`forge tree -h` lists are read off the loaded core rather than typed beside it.

Core ships that package as private TypeScript importing `@forge/contracts` and zod, which no
installed copy of this plugin can resolve. So the plugin loads a **build** of it:
`plugin/src/tree/vendor/argument-tree.mjs`, which esbuild makes out of the package, the contracts
modules it imports and zod, read off git at one forge-core commit. The build is never edited; its
header names the commit, the two tool versions and the digest of what follows.

Two checks hold it, because one repository cannot gate on another's checkout:

- `npm run check:vendor` runs on every gate and holds the file to the digest its build wrote, so a
  hand edit is a red gate.
- `node tools/vendor-tree.mjs --check --core <forge-core checkout>` rebuilds the pinned commit and
  compares bytes, runs core's own contract suite (runContract, the one core runs against its own
  sinks) against the vendored file, and says whether core has moved past the pin. It refuses where
  the checkout's esbuild or zod is not what core's lockfile holds at that commit, since a build from
  other versions proves nothing about this one.

What would retire the build: forge-core publishing the package as a built artifact the plugin can
fetch. Then the file and its tool go, and the loader names that artifact instead.

## The sink is configuration, and none is a refusal

Where the tree lives is the project's `treeSink`: `forge`, the room's tree on Forge through its tree
doors, or `local`, a SQLite store beside this machine's record of the project. Both answer through the
same core, so a door's input, answer and refusal are core's on either — the forge sink hands core the
receiver's own answers, unwrapping only the list doors' envelopes, which core's port answers bare.

No sink set is refused at every door, naming the two values: routing an unconfigured project to
Forge would write a room's tree from a box nobody pointed there, and routing it to a local store would
answer from a tree nobody else can read.

On the local sink the host admits what Forge's chat adapter fills on Forge — the room, its people and
its messages — through `room`, `person` and `message`; on the forge sink those are refused, there
being nothing to admit. A tree write goes to the door as written, untranslated, because the receiver
takes the agent's own wording.

## What the CLI does not do

It reads no message's meaning. Which point a message belongs on, what it decides and whom to ask are
the calling agent's reading, made with the receiver's own guide (`forge guide channel-tree`); `analyse`
reports only the signals core's toolset checks, and is core's.
