// The command ssh hands the remote shell, read out of one command's words.

import { shellWord } from "./word.mjs";

/* The letters OpenSSH 9.x marks with a colon in `ssh.c`; any other letter is a flag alone. */
const TAKES = "BbcDEeFIiJLlmOoPpQRSWw";
const WORD = new RegExp(shellWord(""), "gu");
const FIRST = new RegExp(shellWord(""), "u");
const SSH = /^(?:\S*\/)?ssh$/u;

/* One word with its quotes taken off as a shell takes them: a single quote keeps everything, a double quote lets a backslash escape `$`, a backtick, `"`, a backslash and a newline, and a bare backslash makes the next character plain. */
const unquoted = (word) => {
  let out = "";
  for (let at = 0; at < word.length; at += 1) {
    const one = word[at];
    if (one === "'") {
      const shut = word.indexOf("'", at + 1);
      const to = shut < 0 ? word.length : shut;
      out += word.slice(at + 1, to);
      at = to;
    } else if (one === '"') {
      for (at += 1; at < word.length && word[at] !== '"'; at += 1) {
        out += word[at] === "\\" && /[$`"\\\n]/u.test(word[at + 1] ?? "") ? word[(at += 1)] : word[at];
      }
    } else if (one === "\\") out += word[(at += 1)] ?? "";
    else out += one;
  }
  return out;
};

/** The command an ssh call runs on the remote host, as that host's shell receives it: the words past ssh's options and its destination, quotes off, joined by single spaces, which is what ssh itself sends. Options after the destination are read too, as OpenSSH reads them, until the first word that is none; a `--` ends them, before the destination and again after it. `null` where the words are not an ssh call, or the call names no command, so it reads a script from stdin or opens a session. */
export const remoteCommand = (said) => {
  if (!SSH.test(unquoted(FIRST.exec(String(said))?.[0] ?? ""))) return null;
  const words = String(said).match(WORD).map(unquoted);
  let host = false;
  let ended = false;
  for (let at = 1; at < words.length; at += 1) {
    const word = words[at];
    if (!ended && word === "--") {
      ended = true;
      continue;
    }
    if (!ended && word.length > 1 && word.startsWith("-")) {
      const letter = [...word.slice(1)].findIndex((one) => TAKES.includes(one)) + 1;
      if (letter > 0 && letter === word.length - 1) at += 1;
      continue;
    }
    if (host) return words.slice(at).join(" ");
    host = true;
    ended = false;
  }
  return null;
};
