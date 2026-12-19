import assert from "node:assert/strict";
import test from "node:test";

import {
  buildRunDetailViewModel,
  buildTimelineSteps,
  formatFallback,
  formatTurnRoute,
} from "../src/lib/runs/run-detail";

const record = {
  id: "run-01",
  name: "Test run",
  status: "SUCCEEDED",
  createdAt: new Date(0),
  startedAt: null,
  finishedAt: null,
  agentConfig: { name: "Agent", mode: "DRAFT_VERIFIER", model: "draft -> main" },
  benchmarkTask: null,
  input: {
    locale: "en",
    taskId: "travel-japan-family-rail",
    modelProfile: { judge: "auditor" },
  },
  summary: { benchmarkId: "A&B", provider: "openai", draftAccepted: false, turnCount: 3 },
  output: {
    draft: { draftAnswer: "Final draft" },
    verifier: { decision: "accept" },
    turnTraces: [
      { turnNumber: 1, status: "succeeded", verifierEscalated: true, draftAccepted: false },
      { turnNumber: 2, status: "succeeded", verifierEscalated: true, draftAccepted: true, fallbacks: ["review_json"] },
      { turnNumber: 3, status: "succeeded", verifierEscalated: false, draftAccepted: true },
    ],
    toolCallTurns: [1, 2],
  },
  metrics: {
    evaluationMethod: "heuristic",
    evaluationFallback: "invalid_response",
    workflowFallbacks: ["review_json"],
    averageCompressionRatio: 1.18,
    draftAcceptanceRate: 0.667,
    taskSuccessScore: 0.7,
    latencyMs: 500,
  },
  toolCalls: [2, 1].map(sequence => ({
    id: String(sequence), sequence, status: "SUCCEEDED" as const,
    toolName: "calendar", latencyMs: 1, input: {}, output: {}, error: null,
  })),
} satisfies Parameters<typeof buildRunDetailViewModel>[0];

test("a failed judge control hides the raw score and preserves timing and notes", () => {
  const vm = buildRunDetailViewModel({
    ...record,
    metrics: { ...record.metrics, judgeControlsPassed: false, taskSuccessScore: 1,
      reasoningQualityScore: 1, evaluationExplanation: "Raw note" },
  }, "zh");
  assert.equal(vm.taskSuccessScore, null);
  assert.equal(vm.reasoningQualityScore, null);
  assert.equal(vm.evaluationExplanation, "Raw note");
  assert.equal(vm.latencyMs, 500);
  assert.ok(vm.productInterpretation.some(line => line.includes("裁判未通过对照题")));
});

test("capability replay distinguishes a large-model self-retry and preserves unresolved checks", () => {
  const vm = buildRunDetailViewModel({
    ...record,
    name: "Capability routing",
    input: { routingPolicy: "difficulty", qualityGate: true, capabilityRouting: true, taskId: "external-id" },
    output: { turnTraces: ["large", "small", "small"].map((route, i) => ({
      status: "succeeded", turnNumber: i + 1, routing: { route, reason: "fixture" },
      qualityCheck: {
        reasons: i === 2 ? [] : ["amount_mismatch"], finalReasons: i ? [] : ["ratio_mismatch"],
        candidate: "fixture", escalated: i !== 2, candidateMs: 100, checkedMs: 1, rescueMs: i === 2 ? 0 : 60,
      },
    })) },
  }, "zh");
  assert.equal(vm.modeLabel, "胜任判断与双模型质检");
  assert.equal(vm.name, vm.modeLabel);
  assert.equal(vm.rerunHref, null);
  assert.deepEqual(vm.turnTraces.map(t => formatTurnRoute(t, "zh")), [
    "大模型 → 质检 → 大模型重答", "小模型 → 质检 → 大模型重答", "小模型直答",
  ]);
  assert.deepEqual(vm.turnTraces[0].qualityCheck?.finalReasons, ["ratio_mismatch"]);
  assert.equal(vm.routingSummary?.largeTurns, 2);
  assert.equal(vm.routingSummary?.counts.rescue, 2);
  assert.match(vm.productInterpretation.join(" "), /1 轮最终回答仍有风险/);
});

test("replay preserves the batch and task when changing display language and maps tool evidence by sequence", () => {
  const vm = buildRunDetailViewModel(record, "zh");
  assert.equal(vm.dashboardHref, "/dashboard?batch=A%26B&provider=openai");
  assert.equal(vm.rerunHref, "/benchmark?task=travel-japan-family-rail");
  assert.equal(vm.benchmarkMeta.locale, "en");
  assert.equal(vm.averageCompressionRatio, 1.18);
  assert.deepEqual(vm.toolCalls.map(call => call.turnNumber), [2, 1]);
  assert.equal(vm.evaluationMethod, "heuristic");
  assert.equal(vm.judgeModel, "auditor");
  assert.equal(vm.evaluationFallback, "invalid_response");
  assert.equal(formatFallback(vm.evaluationFallback, "zh"), "裁判返回的评分格式无效");
  assert.deepEqual(vm.workflowFallbacks, ["review_json"]);
});

test("the last draft, overall acceptance and verifier calls describe different evidence", () => {
  const vm = buildRunDetailViewModel(record);
  assert.equal(vm.summaryHints.draftAccepted, false);
  assert.equal(vm.draftVerifier?.draftAccepted, true);
  assert.equal(vm.summaryHints.draftAcceptanceRate, 0.667);
  assert.deepEqual(vm.turnTraces.map(trace => formatTurnRoute(trace, "zh")), [
    "送审后改写", "送审后采纳", "免审采纳",
  ]);
  const responses = buildTimelineSteps(vm).filter(step => step.kind === "final");
  assert.match(responses[1].meta!, /Accepted after review.*JSON/);
  assert.match(responses[2].meta!, /Accepted without review/);
  assert.doesNotMatch(vm.productInterpretation.join(" "), /The verifier accepted|20s target/);
});

test("failed turns and legacy records do not invent a rewrite, review, tool mapping or task", () => {
  const vm = buildRunDetailViewModel({
    ...record, summary: {}, input: { taskId: "removed-task" },
    output: { turnTraces: [
      { status: "failed", verifierEscalated: true, draftAccepted: false },
      { status: "succeeded", draftAccepted: true },
      { status: "succeeded", verifierEscalated: true, draftAccepted: false, fallbacks: ["review_rewrite"] },
    ] },
  });
  assert.equal(vm.dashboardHref, "/dashboard?run=run-01");
  assert.equal(vm.rerunHref, null);
  assert.deepEqual(vm.turnTraces.map(trace => formatTurnRoute(trace, "zh")), [
    "送审后失败", "已采纳，送审情况不明", "校验失败后改写",
  ]);
  assert.ok(vm.toolCalls.every(call => call.turnNumber === null));
  const unscored = buildRunDetailViewModel({ ...record, input: {}, summary: {}, metrics: {} });
  assert.equal(unscored.dashboardHref, "/dashboard");
  assert.equal(unscored.judgeModel, null);
});
