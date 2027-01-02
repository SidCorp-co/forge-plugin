# sheet

A master that wanted a linked sheet's rows had core's read, `POST /projects/<id>/integrations/google/sheet-reads`,
and no command for it: the box's `forge-runner sheet` reaches a box only with a runner release, and
on 2027-01-02 both boxes bound to forge-dev ran a runner held behind its soak gate, so the guide's
command answered `unrecognized subcommand` there (forge ISS-2397 c7). This copy reaches a box with
the plugin, so the verb is here too, over the same route, and answers what core answers.

`forge google` is not that read. It acts as an account saved on this machine, and the linked sheet is
shared with the service account core holds, which never reaches a box. The row bound is refused here
when it is no whole number because core's schema takes a number and a string is a refusal naming the
body rather than the flag.
