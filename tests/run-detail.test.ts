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

test("replay retains model attempts, billed failures and rejected tools without adding their time twice", () => {
  const first = {
    role: "small_direct", requestedModel: "small", responseModel: "small",
    inputTokens: 60, outputTokens: 12, cachedInputTokens: 10, latencyMs: 17,
    stepCount: 1, success: false, truncated: true, usageMissing: false,
  };
  const retry = {
    ...first, role: "large_fallback", requestedModel: "large", responseModel: "large",
    success: true, truncated: false, latencyMs: 42,
  };
  const check = {
    candidate: "draft", reasons: ["truncated"], finalReasons: [], escalated: true,
    candidateMs: 21, checkedMs: 2, rescueMs: 44,
  };
  const vm = buildRunDetailViewModel({
    ...record, summary: { turnCount: 2 }, metrics: {},
    input: { routingPolicy: "difficulty", qualityGate: true, capabilityRouting: true },
    output: {
      turnTraces: [
        {
          status: "succeeded", routing: { route: "small" }, qualityCheck: check,
          modelCalls: [first, retry], totalTokens: 144, latencyMs: 68, estimatedCostUsd: 0.003,
        },
        {
          status: "succeeded", routing: { route: "large" },
          totalTokens: 72, latencyMs: 22, estimatedCostUsd: 0.001,
        },
      ],
      toolCallTurns: [1, 1], toolCallRejected: [true, false],
    },
  });
  assert.deepEqual(vm.turnTraces[0].modelCalls, [first, retry]);
  assert.deepEqual(vm.turnTraces[0].qualityCheck, check);
  assert.equal(vm.routingSummary?.counts.rescue, 1);
  assert.equal(vm.latencyMs, 90);
  assert.equal(vm.averageTurnLatencyMs, 45);
  assert.equal(vm.averageTurnTokens, 108);
  assert.equal(vm.costUsd, 0.004);
  assert.deepEqual(vm.toolCalls.map(c => [c.turnNumber, c.rejectedCandidate]), [[1, undefined], [1, true]]);
});

test("unrecorded data stays missing, including partial usage and incomplete totals", () => {
  const call = {
    role: "draft", requestedModel: "small", responseModel: null, inputTokens: 50,
    stepCount: 1, latencyMs: 43, success: false, usageMissing: true,
  };
  const vm = buildRunDetailViewModel({
    ...record, metrics: { averageConfidenceScore: 0.9 },
    output: {
      turnTraces: [
        { status: "failed", modelCalls: [null, call, { ...call, latencyMs: -1 }, { ...call, role: "other" }] },
        { latencyMs: 0, totalTokens: 0, toolCallCount: 0, estimatedCostUsd: 0 },
        { latencyMs: -8, totalTokens: 2.5, estimatedCostUsd: -1 },
      ],
    },
    summary: { verifierDecision: "reject" },
  });
  const [missing, zero, invalid] = vm.turnTraces;
  for (const field of [
    "inputTokens", "outputTokens", "totalTokens", "latencyMs", "toolCallCount",
    "toolErrorCount", "estimatedCostUsd", "confidenceScore",
  ] as const) assert.equal(missing[field], null);
  assert.deepEqual(missing.modelCalls, [{ ...call, outputTokens: null, cachedInputTokens: null }]);
  assert.equal(zero.latencyMs, 0);
  assert.equal(zero.totalTokens, 0);
  assert.equal(zero.estimatedCostUsd, 0);
  assert.equal(invalid.latencyMs, null);
  assert.equal(invalid.totalTokens, null);
  assert.equal(invalid.estimatedCostUsd, null);
  assert.equal(vm.draftVerifier?.confidenceScore, null);
  assert.equal(vm.latencyMs, null);
  assert.equal(vm.costUsd, null);
  assert.equal(vm.averageTurnTokens, null);
  const steps = buildTimelineSteps(vm);
  assert.doesNotMatch(steps.slice(0, 2).map(s => s.meta).join(" "), /null|0 ms|0 tokens|0 tools/);
  assert.match(steps[3].meta!, /0 tokens.*0 tools/);
});

test("last trace does not stand in for missing turns or override an explicitly unpriced run", () => {
  const trace = { turnNumber: 3, latencyMs: 42, estimatedCostUsd: 0.001 };
  const partial = buildRunDetailViewModel({
    ...record, metrics: {}, output: { turnTrace: trace },
  });
  assert.equal(partial.turnCount, 3);
  assert.equal(partial.latencyMs, null);
  assert.equal(partial.costUsd, null);
  assert.ok(partial.toolCalls.every(c => c.turnNumber === null));
  const full = buildRunDetailViewModel({
    ...record, metrics: { estimatedCostUsd: null, averageCostUsd: 0.1, latencyMs: 130 },
    output: { turnTrace: trace, turnTraces: [1, 2, 3].map(turnNumber => ({ ...trace, turnNumber })) },
  });
  assert.equal(full.turnTraces.length, 3);
  assert.equal(full.latencyMs, 130);
  assert.equal(full.costUsd, null);
});

test("single-turn playground traces link tools and recognize Lab Sim with server defaults", () => {
  const vm = buildRunDetailViewModel({
    ...record, summary: {}, metrics: {}, input: { providerConfig: null },
    agentConfig: { ...record.agentConfig, model: "specagent/lab-sim-fast -> specagent/lab-sim-balanced" },
    output: { turnTrace: { status: "succeeded", latencyMs: 0, estimatedCostUsd: 0 } },
  });
  assert.equal(vm.benchmarkMeta.provider, "lab_sim");
  assert.equal(vm.latencyMs, 0);
  assert.equal(vm.costUsd, 0);
  assert.ok(vm.toolCalls.every(c => c.turnNumber === 1));
});

test("serialized replay input omits provider secrets and keeps saved prompts", () => {
  const input = {
    userPrompt: "original", providerConfig: { provider: "openai", apiKey: "private-value" },
    settings: [{ baseURL: "https://example.org/private-url", authorization: "private-auth" }],
  };
  const vm = buildRunDetailViewModel({ ...record, input, summary: {} });
  assert.equal(vm.userPrompt, "original");
  assert.equal(vm.benchmarkMeta.provider, "openai");
  assert.doesNotMatch(JSON.stringify(vm), /private-|providerConfig/);
  assert.equal(input.providerConfig.apiKey, "private-value");
});

test("archived quality checks identify fallback without inventing stage durations", () => {
  const vm = buildRunDetailViewModel(record, "zh");
  const trace = vm.turnTraces[0];
  trace.routing = { route: "review", reason: "fixture" };
  trace.archivedCheck = { escalated: true, reasons: ["user_echo"], candidate: "draft" };
  assert.equal(trace.qualityCheck, undefined);
  assert.match(buildTimelineSteps(vm, "zh")[1].meta!, /校验.*质检.*大模型重答/);
  assert.equal(formatTurnRoute({ ...trace, status: "failed" }, "zh"), "大模型重答失败");
  assert.equal(formatTurnRoute({ ...trace, routing: { route: "large", reason: "" } }, "zh"), "大模型 → 质检 → 大模型重答");
});
