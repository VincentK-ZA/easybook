import assert from "node:assert/strict";
import test from "node:test";
import { buildSystemPrompt } from "./system-prompt.ts";

test("the prompt stays stable within a UTC hour and rolls over at midnight", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 31, 23) });
  const prompt = buildSystemPrompt();
  assert.match(prompt, /2026-12-31 23:00 UTC/);
  t.mock.timers.tick(3_599_999);
  assert.equal(buildSystemPrompt(), prompt);
  t.mock.timers.tick(1);
  assert.match(buildSystemPrompt(), /2027-01-01 00:00 UTC/);
});
