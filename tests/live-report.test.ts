import assert from "node:assert/strict";
import test from "node:test";
import { gpuEnergy } from "../src/lib/benchmark/gpu-energy";
import { summarizeLiveBenchmark } from "../src/lib/benchmark/live-report";
import { compareRouting } from "../src/lib/benchmark/routing-comparison";
import { runBenchmark } from "../src/lib/benchmark/runner";
import { summarizeBenchmarkVerification } from "../src/lib/benchmark/verification";
import type { ModelCallTrace } from "../src/lib/agents/conversation";

test("GPU integration weights time, skips judge activity and rejects gaps", () => {
  const windows = [
    { taskId: "a", mode: "baseline", start: 0, end: 1000 },
    { taskId: "a", mode: "draft_verifier", start: 2000, end: 3000 },
  ];
  const points = [0, 200, 600, 1000, 1500, 2200, 2800].map(at =>
    ({ at, watts: at === 1500 ? 999 : at === 200 ? 200 : 100 }));
  const result = gpuEnergy(windows, points);
  assert.equal(result.baselineWh, 130 / 3600);
  assert.equal(result.draftVerifierWh, 100 / 3600);
  assert.equal(gpuEnergy(windows, points.filter(p => p.at !== 600)).baselineWh, null);
  assert.equal(gpuEnergy(windows, []).draftVerifierWh, null);
});

function call(role: ModelCallTrace["role"], model: string): ModelCallTrace {
  return {
    role, requestedModel: model, responseModel: model, inputTokens: 30, outputTokens: 10,
    cachedInputTokens: 0, latencyMs: 10, success: true, usageMissing: false, stepCount: 1,
  };
}

async function fixture() {
  const order: string[] = [];
  const batch = await runBenchmark({
    taskIds: ["prd-self-service-returns", "travel-japan-family-rail"],
    modes: ["baseline", "draft_verifier"], providerConfig: { provider: "lab_sim" },
    counterbalance: true, onInference(phase, _, mode) { order.push(phase + "-" + mode); },
  });
  assert.deepEqual(order, ["baseline", "draft_verifier", "draft_verifier", "baseline"]
    .flatMap(m => ["start-" + m, "end-" + m]));
  assert.equal(summarizeLiveBenchmark(batch).sampleMeetsTargets, null);
  batch.provider = "local";
  batch.modelProfile = { baseline: "large", verifier: "large", draft: "small", judge: "judge" };
  for (const row of batch.results) {
    row.provider = batch.provider;
    row.toolErrorCount = 0;
    const single = row.mode === "baseline";
    Object.assign(row.metrics, {
      evaluationMethod: "llm_judge", judgeControlsPassed: true, judgeCall: call("judge", "judge"),
      latencyMs: single ? 1000 : 750, taskSuccessScore: single ? 0.83 : 0.80,
    });
    for (const turn of row.turnTraces) {
      turn.modelCalls = [single ? call("baseline", "large") : call("draft", "small")];
      turn.latencyMs = row.metrics.latencyMs / row.turnCount;
    }
  }
  return batch;
}

test("live targets require quality, complete metering and explicit rates, excluding judge spend", async () => {
  const batch = await fixture();
  const prices = { large: { input: 2, output: 2 }, small: { input: 1, output: 1 } };
  const result = summarizeLiveBenchmark(batch, prices);
  assert.equal(result.costSaving, 0.5);
  assert.equal(result.latencySaving, 0.25);
  assert.equal(result.qualityDelta, -0.03);
  assert.equal(result.judges.calls, 4);
  assert.equal(result.sampleMeetsTargets, true);
  assert.equal(summarizeLiveBenchmark(batch).sampleMeetsTargets, null);
  batch.results[0].turnTraces[0].modelCalls = [];
  assert.equal(summarizeLiveBenchmark(batch, prices).sensitivity, null);
  assert.equal(summarizeLiveBenchmark(batch, prices).sampleMeetsTargets, null);
});

test("failed controls suppress score claims without erasing measured latency", async () => {
  const batch = await fixture();
  batch.results[1].metrics.judgeControlsPassed = false;
  const result = summarizeLiveBenchmark(batch);
  assert.equal(result.latencySaving, 0.25);
  assert.equal(result.qualityDelta, null);
  assert.equal(result.targets.quality, null);
  assert.equal(summarizeBenchmarkVerification(batch).status, "PARTIAL");
  batch.results[1].metrics.judgeControlsPassed = true;
  batch.results[1].turnTraces[2].modelCalls![0].truncated = true;
  assert.equal(summarizeLiveBenchmark(batch).targets.quality, null);
  assert.equal(summarizeBenchmarkVerification(batch).status, "PARTIAL");
});

test("route counts describe the first attempt and include actual fallback usage", async () => {
  const batch = await fixture();
  const turns = batch.results.filter(r => r.mode === "draft_verifier").flatMap(r => r.turnTraces);
  turns[0].modelCalls = [call("small_direct", "small")];
  turns[1].modelCalls = [call("large_direct", "large")];
  turns[2].modelCalls = [{ ...call("small_direct", "small"), success: false }, call("large_direct", "large")];
  turns[2].fallbacks = ["large_after_small"];
  turns[3].modelCalls = [call("draft", "small"), call("verifier", "large"), call("rewrite", "large")];
  const prices = { large: { input: 2, output: 2 }, small: { input: 1, output: 1 } };
  const result = summarizeLiveBenchmark(batch, prices);
  const routes = result.draftVerifier;
  assert.equal(routes.smallDirectTurns, 2);
  assert.equal(routes.largeDirectTurns, 1);
  assert.equal(routes.draftTurns, 17);
  assert.equal(routes.largeTurns, 3);
  assert.equal(routes.smallTurns, 19);
  assert.equal(routes.failedCalls, 1);
  assert.equal(routes.fallbacks, 1);
  assert.equal(routes.rewrites, 1);
  assert.equal(routes.usage?.byRole.large_direct.calls, 2);
  assert.equal(routes.usage?.active.costUsd, (19 * 40 + 4 * 80) / 1e6);
  assert.equal(result.clean, false);
  assert.equal(result.targets.quality, null);
  assert.equal(result.targets.estimatedCost, false); // The extra large-model attempt leaves only 32.5% savings.
  assert.equal(result.sampleMeetsTargets, false);
});

test("a role, model or usage mismatch cannot certify a routed comparison", async () => {
  const batch = await fixture();
  const row = batch.results.find(r => r.mode === "draft_verifier")!;
  for (const invalid of [
    call("large_direct", "small"), call("small_direct", "large"), call("baseline", "large"),
    call("judge", "judge"), { ...call("large_direct", "large"), inputTokens: null },
  ]) {
    row.turnTraces[0].modelCalls = [invalid];
    const report = summarizeLiveBenchmark(batch);
    assert.equal(report.draftVerifier.metered, false);
    assert.equal(report.sensitivity, null);
    assert.equal(report.targets.quality, null);
  }
  row.turnTraces[0].modelCalls = [call("small_direct", "small")];
  row.metrics.judgeCall = call("small_direct", "judge");
  assert.equal(summarizeLiveBenchmark(batch).calibrated, false);
  row.metrics.judgeCall = { ...call("judge", "judge"), requestedModel: "large" };
  assert.equal(summarizeLiveBenchmark(batch).calibrated, false);
});

test("a required review must actually reach a large model", async () => {
  const batch = await fixture();
  batch.routingPolicy = "difficulty";
  const turns = batch.results.filter(r => r.mode === "draft_verifier").flatMap(r => r.turnTraces);
  for (const turn of turns) {
    turn.routing = { route: "small", reason: "simple request" };
    turn.modelCalls = [call("small_direct", "small")];
  }
  assert.equal(summarizeLiveBenchmark(batch).clean, true);
  turns[0].routing = { route: "review", reason: "ambiguous" };
  assert.equal(summarizeLiveBenchmark(batch).clean, false);
  turns[0].modelCalls = [call("draft", "small")];
  assert.equal(summarizeLiveBenchmark(batch).clean, false);
  turns[0].modelCalls.push(call("rewrite", "large"));
  assert.equal(summarizeLiveBenchmark(batch).clean, true);
});

async function guardedFixture() {
  const batch = await fixture();
  batch.routingPolicy = "difficulty";
  batch.qualityGate = true;
  const turns = batch.results.filter(r => r.mode === "draft_verifier").flatMap(r => r.turnTraces);
  for (const t of turns) {
    t.routing = { route: "large", reason: "complex" };
    t.modelCalls = [call("large_direct", "large")];
  }
  const check = {
    candidate: "Old answer", checkedMs: 1, candidateMs: 20, rescueMs: 50,
    escalated: true, reasons: ["repeated_answer"],
  };
  turns[0].routing = { route: "small", reason: "simple" };
  turns[0].modelCalls = [call("small_direct", "small"), { ...call("large_fallback", "large"), stepCount: 2 }];
  turns[0].qualityCheck = check;
  turns[1].routing = { route: "review", reason: "uncertain" };
  turns[1].modelCalls = [call("draft", "small"), call("verifier", "large"), call("large_fallback", "large")];
  turns[1].qualityCheck = { ...check, reasons: ["repeated_answer", "off_topic"] };
  turns[2].routing = turns[0].routing;
  turns[2].modelCalls = [call("small_direct", "small")];
  turns[2].qualityCheck = { ...check, escalated: false, reasons: [], rescueMs: 0 };
  turns[3].routing = turns[1].routing;
  turns[3].modelCalls = [call("draft", "small"), call("verifier", "large"), call("rewrite", "large")];
  return { batch, turns };
}

test("planned quality rescues retain candidate and review costs without invalidating a clean run", async () => {
  const { batch } = await guardedFixture();
  const prices = { large: { input: 2, output: 2 }, small: { input: 1, output: 1 } };
  const result = summarizeLiveBenchmark(batch, prices);
  assert.equal(result.clean, true);
  assert.equal(result.targets.quality, true);
  assert.equal(result.targets.estimatedCost, false);
  const arm = result.draftVerifier;
  assert.equal(arm.fallbacks, 0);
  assert.equal(arm.smallDirectTurns, 2);
  assert.equal(arm.largeTurns, 19);
  assert.equal(arm.latencyMs, 1500);
  assert.equal(arm.usage?.active.costUsd, (21 * 80 + 4 * 40) / 1e6);
  assert.equal(arm.usage?.byRole.large_fallback.calls, 2);
  assert.equal(arm.usage?.byRole.large_fallback.completedSteps, 3);
  assert.equal(arm.usage?.byRole.large_fallback.costUsd, 160 / 1e6);
  assert.deepEqual(arm.qualityGate, {
    checkedTurns: 3, escalatedTurns: 2, reasons: { repeated_answer: 2, off_topic: 1 },
    checkedMs: 3, rejectedCandidateMs: 40, rescueMs: 100, escalatedTurnMs: 150,
    rejectedUsage: {
      calls: 3, completedSteps: 3, inputTokens: 90, outputTokens: 30, cachedInputTokens: 0,
      costUsd: 160 / 1e6, unpricedCalls: 0,
    },
  });
});

test("a missing check, lost candidate, omitted, duplicated or wrong-model rescue prevents certification", async () => {
  const { batch, turns } = await guardedFixture();
  const first = turns[0];
  const [small, rescue] = first.modelCalls!;
  for (const calls of [
    [small], [rescue], [rescue, small], [small, rescue, rescue], [small, call("large_fallback", "small")],
  ]) {
    first.modelCalls = calls;
    const result = summarizeLiveBenchmark(batch);
    assert.equal(result.draftVerifier.metered, false);
    assert.equal(result.sensitivity, null);
    assert.equal(result.targets.quality, null);
  }
  first.modelCalls = [small, rescue];
  turns[2].qualityCheck = undefined;
  assert.equal(summarizeLiveBenchmark(batch).clean, false);
});

async function capabilityFixture() {
  const { batch: difficulty } = await guardedFixture();
  const quality = structuredClone(difficulty);
  quality.capabilityRouting = true;
  const rows = quality.results.filter(r => r.mode === "draft_verifier");
  for (const r of rows) r.runId += "_new";
  const turns = rows.flatMap(r => r.turnTraces);
  for (const [i, t] of turns.entries()) {
    const large = i % 2 === 0;
    const retry = i < 2;
    t.routing = { route: large ? "large" : "small", reason: "fixture" };
    t.modelCalls = [large ? call("large_direct", "large") : call("small_direct", "small")];
    if (retry) t.modelCalls.push({ ...call("large_fallback", "large"), stepCount: 2 });
    t.qualityCheck = {
      candidate: retry ? "rejected" : t.assistantResponse,
      escalated: retry, candidateMs: 10, checkedMs: 1, rescueMs: retry ? 15 : 0,
      reasons: retry ? ["bad_number"] : [], finalReasons: i === 0 ? ["bad_number"] : [],
    };
  }
  return { quality, difficulty, turns };
}

test("checks both first-choice sizes, counts large-model retries once per turn and bills all calls", async () => {
  const { quality, difficulty } = await capabilityFixture();
  const prices = { large: { input: 2, output: 2 }, small: { input: 1, output: 1 } };
  const report = summarizeLiveBenchmark(quality, prices);
  const arm = report.draftVerifier;
  assert.ok(report.clean);
  assert.equal(arm.largeTurns, 11);
  assert.equal(arm.usage?.active.calls, 22);
  assert.equal(arm.usage?.active.completedSteps, 24);
  assert.equal(arm.usage?.active.costUsd, (10 * 40 + 12 * 80) / 1e6);
  const gate = arm.qualityGate;
  assert.equal(gate.checkedTurns, 20);
  assert.equal(gate.escalatedTurns, 2);
  assert.equal(gate.recheckedTurns, 2);
  assert.equal(gate.finalRiskTurns, 1);
  assert.deepEqual(gate.reasons, { bad_number: 2 });
  assert.deepEqual(gate.finalReasons, { bad_number: 1 });
  for (const size of ["small", "large"] as const) {
    const group = gate.byInitialModel![size];
    assert.equal(group.checkedTurns, 10);
    assert.equal(group.escalatedTurns, 1);
    assert.equal(group.rescueMs, 15);
    assert.equal(group.finalRiskTurns, size === "large" ? 1 : 0);
    assert.equal(group.rejectedUsage?.costUsd, (size === "large" ? 80 : 40) / 1e6);
    assert.equal(group.rescueUsage?.costUsd, 80 / 1e6);
  }
  const previous = summarizeLiveBenchmark(difficulty, prices);
  const comparison = compareRouting({ quality, difficulty }, report, previous, prices)!;
  assert.equal(comparison.arms.difficulty, "quality-v1");
  assert.equal(comparison.inference.calls, 20 + 25 + 22);
  assert.equal(comparison.judges.calls, 6);
  assert.equal(comparison.scenarios?.[1].quality, 70 * (12 + 0.2 * 10));
  assert.equal(compareRouting({ quality, difficulty: { ...difficulty, qualityGate: false } }, report, previous), null);
  quality.capabilityRouting = false;
  difficulty.qualityGate = false;
  assert.equal(compareRouting({ quality, difficulty }, report, previous), null);
});

test("missing checks, invalid retry sequences and missing final risk records invalidate metering", async () => {
  const { quality, turns } = await capabilityFixture();
  const first = turns[0];
  const [large, retry] = first.modelCalls!;
  for (const calls of [[large], [large, large, retry], [large, retry, retry], [large, call("large_fallback", "small")]]) {
    first.modelCalls = calls;
    assert.equal(summarizeLiveBenchmark(quality).draftVerifier.metered, false);
  }
  first.modelCalls = [large, retry];
  first.qualityCheck!.finalReasons = undefined;
  assert.equal(summarizeLiveBenchmark(quality).draftVerifier.metered, false);
  first.qualityCheck = undefined;
  assert.equal(summarizeLiveBenchmark(quality).draftVerifier.metered, false);
  first.modelCalls = [large];
  assert.equal(summarizeLiveBenchmark(quality).draftVerifier.metered, false);
});
