import assert from "node:assert/strict";
import test from "node:test";
import { runBenchmark, runRoutingComparison, type BenchmarkRunnerInput } from "../src/lib/benchmark/runner";
import { summarizeLiveBenchmark } from "../src/lib/benchmark/live-report";
import { compareRouting } from "../src/lib/benchmark/routing-comparison";

const input: BenchmarkRunnerInput = {
  taskIds: ["travel-pet-friendly-weekend", "support-delay-refund-giftcard"],
  modes: ["baseline", "draft_verifier"], locale: "zh",
  providerConfig: { provider: "siliconflow", apiKey: "fixture", baseURL: "https://fixture.invalid/v1" },
  modelProfile: { baseline: "big", verifier: "big", draft: "tiny", judge: "judge" },
  prices: { big: { input: 1, output: 4 }, tiny: { input: 0.2, output: 0.8 } },
};

test("reject invalid quality-gated plans before any generation", async () => {
  await assert.rejects(runBenchmark({ ...input, qualityGate: true }), /质检/);
  await assert.rejects(runRoutingComparison({ ...input, toolPolicy: "required" }), /质检/);
  await assert.rejects(runRoutingComparison({ ...input, modes: ["baseline"] }));
});

test("three-way comparison runs one baseline and charges for the candidate, review and rescue", async t => {
  let arm = "";
  const starts: string[] = [];
  const directPrompts: string[] = [];
  const bad = "candidate-leak 9+9=90";
  t.mock.method(globalThis, "fetch", async (_: unknown, init: RequestInit) => {
    const req = JSON.parse(String(init.body));
    const small = req.model === "tiny";
    if (arm === "quality" && !small && !req.response_format) directPrompts.push(req.messages.at(-1).content);
    const content = req.response_format
      ? JSON.stringify(small
        ? { draftAnswer: bad, draftPlan: ["plan"], confidenceScore: 1, expectedToolCalls: [] }
        : { decision: "accept", reason: "checked", confidenceScore: 1 })
      : small ? bad : "大模型给出的回答。";
    return Response.json({
      id: "sample", model: req.model, object: "chat.completion", created: 1,
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
    });
  });
  const { quality, difficulty } = await runRoutingComparison({
    ...input,
    onInference(phase, _, __, label) {
      if (phase === "start") starts.push(arm = label!);
    },
  });
  assert.deepEqual(starts, ["baseline", "difficulty", "quality", "difficulty", "quality", "baseline"]);
  assert.equal(quality.results.length, 4);
  assert.equal(difficulty.results.length, 4);
  assert.equal(new Set([...quality.results, ...difficulty.results].map(r => r.runId)).size, 6);
  assert.equal(quality.qualityGate, true);
  assert.equal(difficulty.qualityGate, false);
  const old = difficulty.results.find(r => r.mode === "draft_verifier" && r.taskId === input.taskIds[0])!;
  const gated = quality.results.find(r => r.mode === "draft_verifier" && r.taskId === input.taskIds[0])!;
  assert.ok(old.turnTraces.every(t => !t.qualityCheck));
  assert.deepEqual(old.turnTraces.map(t => t.routing), gated.turnTraces.map(t => t.routing));
  assert.equal(directPrompts.length, 20);
  assert.ok(directPrompts.every(prompt => !prompt.includes("candidate-leak")));
  for (const turn of gated.turnTraces) {
    const route = turn.routing!.route;
    const roles = route === "large" ? ["large_direct"] : route === "small"
      ? ["small_direct", "large_fallback"] : ["draft", "verifier", "large_fallback"];
    assert.deepEqual(turn.modelCalls!.map(c => c.role), roles);
    if (route !== "large") {
      assert.equal(turn.qualityCheck?.candidate, bad);
      assert.ok(turn.qualityCheck?.reasons.includes("arithmetic_error"));
      assert.ok(turn.qualityCheck?.escalated);
    } else assert.equal(turn.qualityCheck, undefined);
    assert.ok(turn.verifierEscalated);
    assert.equal(turn.assistantResponse, "大模型给出的回答。");
    assert.equal(turn.totalTokens, roles.length * 25);
    const expected = route === "large" ? 40 : route === "small" ? 48 : 88;
    assert.equal(turn.estimatedCostUsd, expected / 1e6);
  }
  const report = summarizeLiveBenchmark(quality, input.prices);
  assert.equal(report.draftVerifier.metered, true);
  assert.equal(report.draftVerifier.largeTurns, 20);
  assert.equal(report.draftVerifier.qualityGate.escalatedTurns, 3);
  assert.equal(report.draftVerifier.usage?.byRole.large_fallback.calls, 3);
  assert.equal(report.draftVerifier.usage?.active.calls, 25);
  assert.equal(report.draftVerifier.usage?.active.costUsd, (20 * 40 + 3 * 8 + 2 * 40) / 1e6);
  const previous = summarizeLiveBenchmark(difficulty, input.prices);
  const comparison = compareRouting({ quality, difficulty }, report, previous, input.prices)!;
  assert.equal(comparison.inference.calls, 20 + 22 + 25);
  assert.equal(comparison.vsDifficulty.qualityDelta, null);
  assert.ok(comparison.vsDifficulty.costSaving! < 0);
  assert.equal(comparison.scenarios?.[1].quality, 20 * 40 + 3 * 8 + 2 * 40);
  assert.equal(comparison.scenarios?.[1].savingVsBaseline, report.costSaving);
  assert.equal(compareRouting({ quality, difficulty: { ...difficulty, benchmarkId: "other" } }, report, previous), null);
});
