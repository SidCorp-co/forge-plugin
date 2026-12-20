import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { configDir, readJson, writeJsonPrivate } from "../../resolve/config.mjs";

const markPath = () => join(configDir("forge"), "no-note-title.json");

export const takesNoTitle = () => readJson(markPath())?.untitled === true;

/* Written where the write that learned it can be read by the next process, since the owed reading is another one's (ISS-159). */
export const rememberNoTitle = () => {
  try {
    mkdirSync(configDir("forge"), { recursive: true });
    writeJsonPrivate(markPath(), { untitled: true });
  } catch {
    return;
  }
};

export const forgetNoTitle = () => rmSync(markPath(), { force: true });
