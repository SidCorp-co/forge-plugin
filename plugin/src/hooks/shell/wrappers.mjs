// What stands between a wrapper and the program it runs, spelled as the pattern `STARTS` and the stage verb finder in shell-spans.mjs both splice in, and which wrappers those readers read through at all.

import { BLANKS, shellWord } from "./word.mjs";

/* Each wrapper's row lists what of its own takes an argument, and the cluster rule is getopt's, as options.mjs states it for the write verbs. Whatever a row leaves out is read as bare, and a long one may still carry an `=value` of its own, which is how `sudo --preserve-env=PATH` and `env --ignore-signal=INT` spell theirs.
   sudo's are those its manual lists as taking an argument; `-h` is left off, since its host is attached only and a bare `-h` is the help. env's are GNU's and uutils'; `-S` is left off, its value being the command line itself, so reading it as taking none keeps the verb it carries in view; a quoted one is `SPLITS`'s. exec's `-a` names the program's zeroth argument; GNU time's `-f` and `-o` take a format and a file, `--output` being only a prefix of the name its table holds. `command` and `nohup` take none. timeout's `-k` and `-s` take a duration and a signal, and its `positional` is the duration every call names before its program; nice's `-n` takes the adjustment, and its old `-N` spelling is a bare cluster of digits.
   `others` is the rest of a program's long options, sudo's from sudo.ws and env's from GNU and uutils alike: none takes a value here, and each is listed because a prefix it shares is no option's.
   setsid's options take nothing; ionice's `-c`, `-n`, `-p`, `-P` and `-u` take a class, a level or an id, util-linux's; stdbuf's `-i`, `-o` and `-e` take a mode, GNU's.
   `prefix` marks a word the shell reader reads through to the program after it, every reading of what stands before a verb being built from those rows (`WRAPPING`). `exec` carries none, counting only where a start stands before it; `xargs` and `npx` carry none, being read only by the word walk that asks what program a launcher runs. */
const OPTIONS = {
  sudo: {
    prefix: true,
    takes: "CDgpRrTtUu",
    chdir: ["D", "chdir"],
    long: ["chdir", "chroot", "close-from", "command-timeout", "group", "other-user", "prompt", "role", "type", "user"],
    others: ["askpass", "auth-type", "background", "bell", "edit", "help", "host", "list", "login", "login-class", "no-update",
      "non-interactive", "preserve-env", "preserve-groups", "remove-timestamp", "reset-timestamp", "set-home", "shell", "stdin",
      "validate", "version"],
  },
  env: {
    prefix: true,
    takes: "Cafu",
    chdir: ["C", "chdir"],
    long: ["argv0", "chdir", "file", "unset"],
    others: ["block-signal", "debug", "default-signal", "help", "ignore-environment", "ignore-signal", "list-signal-handling", "null",
      "split-string", "version"],
  },
  exec: { takes: "a", long: [] },
  time: { prefix: true, takes: "fo", long: ["format", "output-file"], others: ["append", "help", "portability", "quiet", "verbose", "version"] },
  command: { prefix: true, takes: "", long: [] },
  nohup: { prefix: true, takes: "", long: [] },
  nice: { prefix: true, takes: "n", long: ["adjustment"], others: ["help", "version"] },
  timeout: { prefix: true, takes: "ks", long: ["kill-after", "signal"], others: ["foreground", "help", "preserve-status", "verbose", "version"], positional: 1 },
  setsid: { prefix: true, takes: "", long: [] },
  ionice: { prefix: true, takes: "cnpPu", long: ["class", "classdata", "pid", "pgid", "uid"] },
  stdbuf: { prefix: true, takes: "ioe", long: ["input", "output", "error"] },
  xargs: { takes: "adEILnPs", long: ["arg-file", "delimiter", "eof", "replace", "max-lines", "max-args", "max-procs", "max-chars"] },
  npx: { takes: "pc", long: ["package", "call"] },
};

const VALUE = shellWord(";&|()<>");

/** The wrappers the shell reader reads through, off their rows. */
export const WRAPPING = Object.keys(OPTIONS).filter((name) => OPTIONS[name].prefix);

/** Whether the table names this wrapper. */
export const wraps = (name) => Object.hasOwn(OPTIONS, name);

/** One wrapper's row for a reader walking words rather than a pattern: the short options taking a
 *  value, the long ones, how many arguments come before its program, and the options naming the
 *  directory it runs that program in. Null for a word the table does not name. */
export const wrapperRow = (name) => (wraps(name)
  ? { takes: OPTIONS[name].takes, long: OPTIONS[name].long, positional: OPTIONS[name].positional ?? 0, chdir: OPTIONS[name].chdir ?? [] }
  : null);

/* A long option cut to any prefix getopt takes, the same rule clap's inferred long options keep: down to the shortest prefix no other long option of its program begins with, or its whole name alone where a longer option begins with all of it, since an exact name is selected even where it prefixes another. A prefix two options share is refused by the program, so it is neither of them here. */
const abbreviated = (wrapper, name) => {
  const { long, others = [] } = OPTIONS[wrapper];
  const rivals = [...long, ...others].filter((one) => one !== name);
  const from = [...name].findIndex((_, at) => !rivals.some((one) => one.startsWith(name.slice(0, at + 1)))) + 1 || name.length;
  return name.slice(0, from) + name.slice(from).split("").reduceRight((rest, one) => `(?:${one}${rest})?`, "");
};

const optionRun = (name) => {
  const { takes, long } = OPTIONS[name];
  const names = long.map((one) => abbreviated(name, one)).join("|");
  const bare = takes ? String.raw`(?:(?![${takes}])\w)` : String.raw`\w`;
  const one = [
    String.raw`-${bare}+(?=${BLANKS})`,
    ...(takes ? [String.raw`-${bare}*[${takes}]${BLANKS}*${VALUE}`] : []),
    ...(names ? [String.raw`--(?:${names})(?:=(?:${VALUE})?|${BLANKS}+${VALUE})`] : []),
    names ? String.raw`--(?!(?:${names})(?![\w-]))[\w-]+(?:=(?:${VALUE})?)?` : String.raw`--[\w-]+(?:=(?:${VALUE})?)?`,
  ];
  return String.raw`(?:${BLANKS}+(?:${one.join("|")}))*`;
};

/** The options one wrapper may carry before its command, each behind blanks, then an optional bare `--`, then the words its row says come before the program: a non-capturing source to splice after the wrapper's word. A value-taking option has no value-less reading, so a verb spelled as its value is never the command, and neither is timeout's duration. */
export const optionsAfter = (name) =>
  String.raw`${optionRun(name)}(?:${BLANKS}+--(?=${BLANKS}))?(?:${BLANKS}+${VALUE}){${OPTIONS[name].positional ?? 0}}`;

/** env handed its command as one string to split, through to where the string opens: env at any path, its options, then `-S` alone or ending a cluster, attached or behind blanks, or `--split-string` or a prefix of it behind an `=` or blanks. Past a `--` a `-S` is the command. Spliced into `RUNNER`.
 *  A reader takes the string for shell code, and env splits by rules of its own: no `;`, `|` or `&&` ends a command, no `$(…)` runs one, nothing is globbed, only `${NAME}` expands. Each over-reads, so it refuses more, never less. The one split a shell would miss is env's `\_`, a blank, which the reader opening the string turns into one. */
export const SPLITS = String.raw`(?:\S*\/)?env${optionRun("env")}${BLANKS}+`
  + String.raw`(?:-(?:(?![${OPTIONS.env.takes}S])\w)*S${BLANKS}*|--${abbreviated("env", "split-string")}(?:=|${BLANKS}+))`;
