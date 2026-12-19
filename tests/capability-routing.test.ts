import assert from "node:assert/strict";
import test from "node:test";
import { routeByCapability } from "../src/lib/agents/capability-router";
import { runRoutingComparison } from "../src/lib/benchmark/runner";
import { parseHoldout } from "../src/lib/benchmark/holdout";
import { summarizeLiveBenchmark } from "../src/lib/benchmark/live-report";
import { compareRouting } from "../src/lib/benchmark/routing-comparison";

test("the pre-generation choice depends only on visible risk and recent failure signals", () => {
  const prior = [{ userPrompt: "我准备布置房间。" }];
  assert.equal(routeByCapability("我喜欢绿色。", prior, "zh").route, "small");
  assert.equal(routeByCapability("改成周末去，能安排吗？", prior, "zh").route, "large");
  assert.equal(routeByCapability("我喜欢绿色。", [{ userPrompt: "退款还没处理。" }], "zh").route, "large");
  assert.equal(routeByCapability("Calculate 17% of 81.", [], "en").route, "large");
  const failure = { userPrompt: "I prefer green.", qualityCheck: { escalated: true,
    candidateMs: 3, checkedMs: 1, rescueMs: 4, candidate: "", reasons: ["empty_answer"] } };
  assert.equal(routeByCapability("Translate hello.", [failure, ...prior], "en").route, "large");
  assert.equal(routeByCapability("Translate hello.", [failure, ...prior, ...prior], "en").route, "small");
});

const fixture = {
  title: "示例", userGoal: "测试", expectedOutcome: "FORBIDDEN_EXPECTED", scoringFocus: "focus",
  category: "data-analysis", difficulty: "easy", criteria: ["criterion"], failureModes: ["issue"],
  checkpoints: [{ turn: 2, expected: "FORBIDDEN_CHECKPOINT" }],
  turns: ["我喜欢绿色。", ...Array.from({ length: 9 }, (_, i) => "帮我计算 " + (i + 1) + " 加 1。")],
};

test("a holdout has ten turns and is never silently shortened", () => {
  assert.throws(() => parseHoldout([{ ...fixture, turns: ["a"] }], "sample"));
  assert.throws(() => parseHoldout([fixture, fixture], "sample"));
  assert.equal(JSON.stringify(parseHoldout([fixture], "sample")).includes("FORBIDDEN_CHECKPOINT"), false);
});

test("the new arm checks both sizes and preserves a failed recheck without retrying forever", async t => {
  const taskDefinitions = parseHoldout([fixture], "sample");
  let arm = "";
  const bodies: string[] = [];
  t.mock.method(globalThis, "fetch", async (_: unknown, init: RequestInit) => {
    const request = JSON.parse(String(init.body));
    bodies.push(String(init.body));
    const content = arm === "quality" ? "4 + 5 = 7" : "对绿色的偏好已记录。";
    return Response.json({ id: "fixture", model: request.model, object: "chat.completion", created: 1,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    });
  });
  const trial = await runRoutingComparison({
    taskIds: taskDefinitions.map(t => t.id), taskDefinitions, capabilityRouting: true, locale: "zh",
    modes: ["baseline", "draft_verifier"], modelProfile: { baseline: "big", verifier: "big", draft: "tiny", judge: "judge" },
    providerConfig: { provider: "siliconflow", apiKey: "fixture", baseURL: "https://fixture.invalid/v1" },
    onInference(phase, _, __, label) { if (phase === "start") arm = label!; },
  });
  assert.ok(bodies.every(b => !b.includes("FORBIDDEN")));
  const old = trial.difficulty.results.find(r => r.mode === "draft_verifier")!;
  assert.equal(trial.difficulty.qualityGate, true);
  assert.equal(trial.difficulty.capabilityRouting, false);
  assert.equal(old.turnTraces.filter(t => t.qualityCheck).length, 1);
  const turns = trial.quality.results.find(r => r.mode === "draft_verifier")!.turnTraces;
  assert.equal(turns.length, 10);
  for (const [i, trace] of turns.entries()) {
    assert.deepEqual(trace.modelCalls?.map(c => c.role), [i ? "large_direct" : "small_direct", "large_fallback"]);
    assert.ok(trace.qualityCheck?.finalReasons?.includes("arithmetic_error"));
    assert.equal(trace.totalTokens, 30);
    assert.equal(trace.estimatedCostUsd, null);
  }
  const current = summarizeLiveBenchmark(trial.quality);
  const previous = summarizeLiveBenchmark(trial.difficulty);
  assert.equal(current.draftVerifier.qualityGate.finalRiskTurns, 10);
  assert.equal(current.draftVerifier.qualityGate.byInitialModel?.large.escalatedTurns, 9);
  assert.equal(current.draftVerifier.usage?.byRole.large_fallback.calls, 10);
  assert.equal(compareRouting(trial, current, previous)?.inference.calls, 40);
});
