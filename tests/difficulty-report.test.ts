import assert from "node:assert/strict";
import test from "node:test";

import { buildDashboardPayload, normalizeDbRun } from "../src/lib/dashboard/build-payload";
import { routeCounts, workflowNames } from "../src/lib/dashboard/routing";
import { translate } from "../src/lib/locale";
import { buildRunDetailViewModel, buildTimelineSteps, formatTurnRoute } from "../src/lib/runs/run-detail";

function saved(mode: "BASELINE" | "DRAFT_VERIFIER") {
  const experiment = mode === "DRAFT_VERIFIER";
  const prompts = ["A", "B", "C", "D"];
  return {
    id: mode, name: experiment ? "Difficulty routing" : "Single model",
    createdAt: new Date(0), startedAt: null, finishedAt: null, status: "SUCCEEDED" as const,
    agentConfig: { name: "test", mode, model: "test" }, toolCalls: [], benchmarkTask: null,
    input: {
      taskId: "sample", benchmarkId: "batch", provider: "local", locale: "zh",
      modelProfile: { baseline: "large", draft: "small", verifier: "large", judge: "judge" },
      conversation: prompts, routingPolicy: "difficulty", routerVersion: "v1",
    },
    summary: {
      plannedModes: ["baseline", "draft_verifier"], plannedTaskIds: ["sample"], expectedRunCount: 2,
    },
    metrics: {
      turnCount: 4, taskSuccessScore: 1, judgeControlsPassed: false, evaluationMethod: "llm_judge",
      latencyMs: experiment ? 200 : 250, toolErrorCount: 0, workflowFallbacks: [],
    },
    output: {
      outputText: "answer",
      turnTraces: prompts.map((userPrompt, i) => ({
        turnNumber: i + 1, status: "succeeded", userPrompt, assistantResponse: "answer",
        routing: experiment ? { route: ["small", "review", "review", "large"][i], reason: "private reason" } : undefined,
        draftAccepted: experiment && (i === 1 || i === 2) ? i === 1 : null,
        verifierEscalated: experiment && i !== 0,
      })),
    },
  };
}

test("difficulty batches count both direct large answers and reviews and omit raw reasons", () => {
  const rows = [normalizeDbRun(saved("BASELINE"))!, normalizeDbRun(saved("DRAFT_VERIFIER"))!];
  const data = buildDashboardPayload(rows, "file", "zh");
  assert.equal(data.selected?.routingPolicy, "difficulty");
  assert.equal(data.pairs[0].latencyDeltaMs, -50);
  assert.equal(data.scoreEffect, null);
  assert.deepEqual(rows[0].routes, []);
  assert.deepEqual(rows[1].routes, ["small", "review", "review", "large"]);
  const tally = routeCounts(data.pairs[0].runs);
  assert.equal(tally.total, 4);
  assert.equal(tally.largeTurns, 3);
  assert.equal(tally.largeRate, 0.75);
  assert.equal(tally.counts.rewrite, 0);
  assert.doesNotMatch(JSON.stringify(data), /private reason/);
  assert.deepEqual(workflowNames(translate("zh"), data.selected?.routingPolicy), {
    baseline: "单模型", draft_verifier: "按难度路由",
  });
});

test("direct final turn needs no verifier record and earlier reviews retain their outcomes", () => {
  const row = saved("DRAFT_VERIFIER");
  const vm = buildRunDetailViewModel(row, "zh");
  assert.equal(vm.draftVerifier, null);
  assert.equal(vm.modeLabel, "按难度路由");
  assert.equal(vm.verifierEscalationRate, 0.75);
  assert.equal(vm.turnTraces[0].routing?.reason, "private reason");
  assert.deepEqual(vm.turnTraces.map(t => formatTurnRoute(t, "zh")), [
    "小模型直答", "二次校验 · 采纳", "二次校验 · 改写", "大模型直答",
  ]);
  assert.match(buildTimelineSteps(vm, "en").at(-1)?.meta ?? "", /Large model/);
  assert.equal(buildRunDetailViewModel(saved("BASELINE")).routingSummary, undefined);
  assert.equal(buildRunDetailViewModel(saved("BASELINE")).modeLabel, "Single model");
});

test("a missing route or failed large answer cannot certify a large model rate", () => {
  const row = saved("DRAFT_VERIFIER");
  row.output.turnTraces[0].routing = undefined;
  row.output.turnTraces[3].status = "failed";
  const normalized = normalizeDbRun(row)!;
  assert.deepEqual(normalized.routes, ["unknown", "review", "review", "failed"]);
  assert.equal(routeCounts([normalized]).largeRate, null);
  const detail = buildRunDetailViewModel(row, "zh");
  assert.equal(detail.verifierEscalationRate, null);
  assert.equal(formatTurnRoute(detail.turnTraces[3], "zh"), "大模型直答失败");
});

test("different router versions cannot produce a paired result", () => {
  const other = saved("DRAFT_VERIFIER");
  other.input.routerVersion = "v2";
  const data = buildDashboardPayload([normalizeDbRun(saved("BASELINE"))!, normalizeDbRun(other)!], "file");
  assert.equal(data.verification.status, "FAIL");
  assert.equal(data.pairs[0].latencyDeltaMs, null);
});

test("quality checks distinguish rescued turns and preserve candidate details only in the run view", () => {
  const single = saved("BASELINE");
  const dynamic = saved("DRAFT_VERIFIER");
  const check = {
    candidate: "private draft", reasons: ["user_echo"], candidateMs: 9, checkedMs: 0.1, rescueMs: 11, escalated: true,
  };
  Object.assign(dynamic.input, { qualityGate: true });
  for (const i of [0, 1]) Object.assign(dynamic.output.turnTraces[i], { qualityCheck: check });
  const dynamicRow = normalizeDbRun(dynamic)!;
  assert.equal(buildDashboardPayload([normalizeDbRun(single)!, dynamicRow], "file").verification.status, "FAIL");
  Object.assign(single.input, { qualityGate: true });
  const data = buildDashboardPayload([normalizeDbRun(single)!, dynamicRow], "file", "zh");
  assert.equal(data.selected?.qualityGate, true);
  assert.equal(data.pairs[0].matched, true);
  assert.deepEqual(dynamicRow.routes, ["rescue", "rescue", "review", "large"]);
  assert.equal(dynamicRow.qualityChecks, 2);
  assert.equal(dynamicRow.rescueMs, 22);
  const tally = routeCounts(data.pairs[0].runs);
  assert.equal(tally.largeTurns, 4);
  assert.equal(tally.largeRate, 1);
  assert.doesNotMatch(JSON.stringify(data), /private draft|private reason|user_echo/);
  const vm = buildRunDetailViewModel(dynamic, "zh");
  assert.equal(vm.name, "质检动态路由");
  assert.equal(vm.modeLabel, "质检动态路由");
  assert.equal(vm.verifierEscalationRate, 1);
  assert.deepEqual(vm.turnTraces[1].qualityCheck, check);
  assert.match(formatTurnRoute(vm.turnTraces[0], "zh"), /小模型.*大模型重答/);
  assert.match(formatTurnRoute(vm.turnTraces[1], "zh"), /校验.*大模型重答/);
  assert.equal(formatTurnRoute({ ...vm.turnTraces[0], status: "failed" }, "zh"), "大模型重答失败");
});
