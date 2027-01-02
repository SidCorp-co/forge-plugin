# Coolify

Why a deployment platform is reachable from the tracker's own CLI at all, which of the two ways to
it answers, and what a name the answering one does not serve is told.

## Two ways to one platform, and why the tracker's is the default

The platform can be reached twice over: through the tracker, which already binds it to this project
and already holds a credential for it, or through an instance whose URL and token this machine
saved. The second costs a second login and a pin before
it answers anything. The first costs nothing that is not already there, which is the whole
argument: a checkout that has never run `coolify login` gets a working verb, and there is no refusal
to clear because the route that answers asks for nothing.

Which one answers is one configuration key with two values and one reader. Not a flag and not an
environment variable: a route a flag could change per call is a precedence rule nobody can undo, and
it is the same ambient retarget the pin below exists to prevent.

**The two routes do not answer the same set, and neither stands behind the other.** A name the
tracker route does not serve is refused by that name with what still reaches the same thing — never
sent on to the instance, because a fallback is a second precedence rule and it spends a credential
the caller did not choose. Three of the tracker's own actions are on no project-scoped route at all,
and they are refused where every other capability with no route is: the transport's own table, which
names the route it wanted so the gap is reportable to the tracker as a route rather than as a verb
that stopped working.

**Every refusal on the tracker route names that route, where the choice was read, and the command
that changes it**, and so does an empty listing there, beside the `[]` it still prints. That holds
for a word neither route has as well: it is refused as unknown and never called the other route's,
since the switch would not reach it either, and the route line says whose names the near miss it
offers was drawn from. A project
bound to nothing answers every call with a true sentence about its bindings, and read without the
route each one reads as a fact about the deployment: an empty listing as an application that is
gone, which sends a run looking for it rather than at the route.

**A rollback is refused by name, because core keeps none.** Every rollback path is deleted and a
broken deploy is fixed forward (forge ISS-1638, REQ-122 BC-61), so the refusal names the deploy of the
fix rather than a route that answers 404.

**On the tracker route the scope is the project's own binding, and the pin is neither read nor
required.** Nothing there refuses for want of a pin, because nothing there reads one. What is in
reach is what the project's integrations hold: their targets, each its own application on the
platform, dispatched together, one build per target.

**A deploy there carries gates the instance route knows nothing about** — a pre-release call is
preview-only, a live binding waits for the release stage, a production binding answers that it is
holding for a person. Each of those is a refusal before damage, so the verb reports it as one,
naming what did not go and what would release it, rather than as a deploy that failed. A body saying
nothing was dispatched, printed as an answer, reads as a deploy that happened, and that is the one
reading that gets somebody to stop watching. A `no-run` answer is an issue with no pipeline run of
its own, which a landing built by hand leaves; the refusal reads the open release batch and names
its run for `--run`, with the method record that run's deploy is refused without, or, with none
open, `forge release-batch start`.

**The env group takes its value off stdin, never off the command line.** `env set` reads the value
to store from stdin or `--value-file`, because a secret typed as an argument lands in a shell
history; there is no `--value` flag, and a value found on argv is refused rather than sent. What `env
list` reads back is masked by the platform at its own end, so it is rendered as it arrived and there
is no flag here to unmask it. The group is reached only from this CLI and carries no MCP action of
its own: env delivery is REST, which `MCP_DELIVERY_IS_REST` names the env route for, so a raw call to
it is redirected to `forge coolify env` rather than answered.

**Past an existing target, four groups reach core's doors and nothing else** (forge ISS-2427):
`template create`, `settings get|set`, `backup list|create|run|runs` and `restore start|status`. Each
is one core route on the tracker route alone; the binding is their scope, so an application, server
or database it does not cover is core's refusal by name, and a restore writes only into a database
the binding marks scratch. They are CLI groups like `env`, not MCP actions, and each write needs
`--yes` like every other here.

**The mask stays where a token still travels.** The instance route carries one and the rules below
are its. The tracker route carries none of this platform's credentials, so there is nothing there to
strike; what the tracker's own log routes return is redacted at its end, and would be neither
re-scrubbed here nor trusted to be plain.

## Two credentials that never meet

The instance and its token live under a key of this CLI's own configuration at 0600, beside the
other credentials that are this machine's rather than the tracker's. They resolve from that file
and from no environment variable, so there is no precedence rule to remember and nothing about
which one answered to report. Saving them and reading back what resolved are the two commands both
routes answer, being about the credential itself rather than about a call.

The token travels in a request header and is struck out of anything printed, including the text of
a failure whose body echoed it back. A gateway that repeats a request is otherwise how a credential
reaches a transcript, and from a transcript a review or a comment.
