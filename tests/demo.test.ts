import assert from "node:assert/strict";
import test from "node:test";

import { demoConversations } from "../src/lib/benchmark/demo-conversations";
import {
  benchmarkTasks,
  buildEvaluationSnapshot,
  DEFAULT_LAB_CONFIG,
} from "../src/lib/mock-evaluation";

test("each seeded scenario has at least ten distinct user messages", () => {
  for (const [slug, conversation] of Object.entries(demoConversations)) {
    assert.ok(conversation.length >= 10, slug);
    assert.ok(conversation.every((prompt) => prompt.trim().length > 0), slug);
    assert.equal(new Set(conversation).size, conversation.length, slug);
  }
});

test("both demo workflows replay each dashboard scenario in full", () => {
  const snapshot = buildEvaluationSnapshot(DEFAULT_LAB_CONFIG);
  for (const task of benchmarkTasks) {
    assert.ok(Object.values(demoConversations).some((turns) => turns === task.conversation));
    assert.equal(task.prompt, task.conversation[0]);
    assert.ok(DEFAULT_LAB_CONFIG.maxTurns >= task.conversation.length);
    for (const runs of [snapshot.baselineResults, snapshot.draftVerifierResults]) {
      const run = runs.find((result) => result.taskId === task.id);
      assert.ok(run, task.id);
      assert.equal(run.turns, task.conversation.length);
      const users = run.trace.filter((step) => step.actor === "user");
      assert.deepEqual(users.map((step) => step.label), task.conversation);
    }
  }
});
