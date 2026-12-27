import { readFileSync, realpathSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { execFileSync } from "node:child_process";

const { cwd, tool_input } = JSON.parse(readFileSync(0, "utf8"));
const root = realpathSync(new URL("../", import.meta.url));
const files = new Set();
for (const [, name] of tool_input.command.matchAll(
  /^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm,
)) {
  const path = resolve(cwd, name);
  if (
    path.startsWith(root + sep) &&
    statSync(path, { throwIfNoEntry: false })?.isFile() &&
    realpathSync(path) === path
  ) {
    files.add(path);
  }
}

if (files.size) {
  execFileSync(
    resolve(root, "node_modules/.bin/prettier"),
    ["--write", "--ignore-unknown", "--log-level", "warn", ...files],
    { cwd: root, stdio: "inherit" },
  );
}
