import assert from "node:assert/strict";
import test from "node:test";

import { runBenchmark, type BenchmarkRunnerResult } from "../src/lib/benchmark/runner";
import { summarizeBenchmarkVerification } from "../src/lib/benchmark/verification";
import { buildDashboardPayload, normalizeDbRun } from "../src/lib/dashboard/build-payload";

const taskIds = ["travel-japan-family-rail", "prd-self-service-returns"];
const modelProfile = { baseline: "main", draft: "small", verifier: "main", judge: "auditor" };

// Run the real scripts offline. Only the verification inputs below simulate live measurements.
async function comparisonFixture(): Promise<BenchmarkRunnerResult> {
  const batch = await runBenchmark({
    taskIds, modes: ["baseline", "draft_verifier"],
    providerConfig: { provider: "lab_sim" }, persistRuns: false,
  });
  assert.deepEqual(batch.plannedTaskIds, taskIds);
  assert.equal(summarizeBenchmarkVerification(batch).status, "PARTIAL");
  return {
    ...batch, provider: "openai", modelProfile,
    results: batch.results.map(row => ({
      ...row, provider: "openai", toolErrorCount: 0,
      metrics: {
        ...row.metrics, evaluationMethod: "llm_judge",
        latencyMs: row.mode === "baseline" ? 1000 : 999,
        taskSuccessScore: row.mode === "baseline" ? 0.8 : 0.77,
      },
    })),
  };
}

test("workflow criteria use unrounded pair totals at the inclusive three-point boundary", async () => {
  const batch = await comparisonFixture();
  const draft = batch.results.find(r => r.mode === "draft_verifier")!;
  assert.equal(summarizeBenchmarkVerification(batch).status, "PASS");
  // A 0.0305 drop in the mean is outside the limit, even if displayed as 3.0 points.
  draft.metrics.taskSuccessScore = 0.769;
  assert.equal(summarizeBenchmarkVerification(batch).status, "PARTIAL");
  draft.metrics.taskSuccessScore = 0.77;
  draft.metrics.latencyMs = 1001;
  assert.equal(summarizeBenchmarkVerification(batch).status, "PARTIAL");
});

test("model role conflicts, fallback scoring, workflow fallbacks and tool errors prevent PASS", async () => {
  const batch = await comparisonFixture();
  for (const conflict of [{ verifier: "other" }, { draft: "main" }, { judge: "small" }, { judge: "main" }]) {
    const changed = { ...batch, modelProfile: { ...modelProfile, ...conflict } };
    assert.equal(summarizeBenchmarkVerification(changed).status, "PARTIAL");
  }
  for (const patch of [
    { evaluationMethod: "heuristic" as const },
    { evaluationFallback: "invalid_response" as const },
    { workflowFallbacks: ["review_rewrite"] },
  ]) {
    const changed = structuredClone(batch);
    Object.assign(changed.results[1].metrics, patch);
    assert.equal(summarizeBenchmarkVerification(changed).status, "PARTIAL");
  }
  batch.results[0].toolErrorCount = 1;
  assert.equal(summarizeBenchmarkVerification(batch).status, "PARTIAL");
  batch.results[0].toolErrorCount = 0;
  for (const incident of [{ fallbacks: ["review_rewrite"] }, { toolErrorCount: 1 }]) {
    const changed = structuredClone(batch);
    Object.assign(changed.results[1].turnTraces[2], incident);
    assert.equal(summarizeBenchmarkVerification(changed).status, "PARTIAL");
    const saved = stored("DRAFT_VERIFIER");
    Object.assign(saved.output.turnTraces[2], incident);
    const history = [normalizeDbRun(stored("BASELINE"))!, normalizeDbRun(saved)!];
    assert.equal(buildDashboardPayload(history, "file").verification.status, "PARTIAL");
  }
});

test("matching truncated trajectories, missing whole tasks, reordered turns and mixed languages fail", async () => {
  const batch = await comparisonFixture();
  const shortened = structuredClone(batch);
  for (const row of shortened.results) {
    row.turnTraces.pop();
    row.turnCount--;
  }
  assert.equal(summarizeBenchmarkVerification(shortened).status, "FAIL");
  const missing = structuredClone(batch);
  missing.results = missing.results.filter(row => row.taskId !== taskIds[1]);
  missing.aggregates.forEach(row => row.runCount--);
  assert.equal(summarizeBenchmarkVerification(missing).status, "FAIL");
  const reordered = structuredClone(batch);
  reordered.results.forEach(row => row.turnTraces.reverse());
  assert.equal(summarizeBenchmarkVerification(reordered).status, "FAIL");
  batch.results[0].locale = "zh";
  assert.equal(summarizeBenchmarkVerification(batch).status, "FAIL");
});

function stored(mode: "BASELINE" | "DRAFT_VERIFIER") {
  const draft = mode === "DRAFT_VERIFIER";
  const conversation = Array.from({ length: 10 }, (_, i) => "private-prompt-" + i);
  return {
    id: mode, name: "Saved task", createdAt: new Date(0), startedAt: null, finishedAt: null,
    storage: draft ? "file" as const : "database" as const,
    status: "SUCCEEDED", agentConfig: { mode },
    benchmarkTask: { slug: "task-v1", category: "travel-planning", difficulty: 3 },
    input: {
      locale: "en", taskId: taskIds[0], provider: "openai", benchmarkId: "batch-a",
      modelProfile, conversation, providerConfig: { apiKey: "private-credential" },
    },
    summary: { expectedRunCount: 2, plannedTaskIds: [taskIds[0]], plannedModes: ["baseline", "draft_verifier"] },
    metrics: {
      turnCount: conversation.length, latencyMs: draft ? 90 : 120, taskSuccessScore: draft ? 0.82 : 0.8,
      toolCallCount: 1, toolErrorCount: 0, workflowFallbacks: [], evaluationMethod: "llm_judge",
      evaluationExplanation: "private-explanation",
    },
    output: {
      outputText: "private-reply",
      turnTraces: conversation.map((userPrompt, i) => ({
        turnNumber: i + 1, userPrompt, status: "succeeded", assistantResponse: "private-reply",
        verifierEscalated: draft && i !== 1, draftAccepted: draft && i !== 2,
      })),
    },
  };
}

function pair() {
  return [normalizeDbRun(stored("BASELINE"))!, normalizeDbRun(stored("DRAFT_VERIFIER"))!];
}

test("saved capability runs expose unresolved turn numbers without leaking rejected answers", () => {
  const rows = (["BASELINE", "DRAFT_VERIFIER"] as const).map(mode => {
    const saved = stored(mode);
    Object.assign(saved.input, { taskId: "external-id", capabilityRouting: true, routingPolicy: "difficulty", qualityGate: true });
    saved.summary.plannedTaskIds = ["external-id"];
    if (mode === "DRAFT_VERIFIER") {
      for (const [i, turn] of saved.output.turnTraces.entries()) {
        Object.assign(turn, {
          routing: { route: "large", reason: "fixture" },
          qualityCheck: {
            reasons: i ? [] : ["amount_mismatch"], finalReasons: i ? [] : ["duration_mismatch"],
            candidate: "private-candidate", escalated: i === 0, candidateMs: 2, checkedMs: 0.2, rescueMs: i ? 0 : 60,
          },
        });
      }
    }
    return normalizeDbRun(saved)!;
  });
  const data = buildDashboardPayload(rows, "file");
  assert.equal(data.selected?.capabilityRouting, true);
  const p = data.pairs[0];
  assert.equal(p.retestable, false);
  assert.equal(p.matched, true);
  const draft = p.runs.find(r => r.mode === "draft_verifier")!;
  assert.deepEqual(draft.finalRiskTurns, [1]);
  assert.equal(draft.qualityChecks, 10);
  assert.equal(draft.rescueMs, 60);
  assert.equal(draft.routes[0], "rescue");
  assert.doesNotMatch(JSON.stringify(data), /private-|duration_mismatch/);
  const mixed = buildDashboardPayload([rows[0], { ...rows[1], capabilityRouting: false }], "file");
  assert.equal(mixed.verification.status, "FAIL");
  assert.equal(mixed.pairs[0].matched, false);
});

test("batch and provider links recover a historical pair without exposing transcripts in the report", () => {
  const [base, draft] = pair();
  assert.equal(base.prompts?.[0], "private-prompt-0");
  const history = [
    base, draft,
    { ...draft, id: "other-provider", provider: "lab_sim" },
    { ...base, id: "latest", benchmarkId: "batch-b", createdAt: new Date(200).toISOString() },
  ];
  const data = buildDashboardPayload(history, "database", "zh", { batch: "batch-a", provider: "openai" });
  assert.equal(data.selected?.href, "/dashboard?batch=batch-a&provider=openai");
  assert.equal(data.source, "mixed");
  assert.equal(data.verification.status, "PASS");
  assert.equal(data.comparable, true);
  assert.equal(data.overview.totalRuns, 2);
  assert.equal(data.pairs[0].scoreDelta, 0.02);
  assert.equal(data.pairs[0].latencyDeltaMs, -30);
  assert.equal(data.scoreEffect?.interval95, null);
  assert.deepEqual(draft.routes.slice(0, 3), ["accepted", "direct", "rewrite"]);
  assert.doesNotMatch(JSON.stringify(data), /private-|"(prompts|turnTraces|conversation|providerConfig|apiKey)":/);
  assert.equal(buildDashboardPayload(history, "database").selected?.benchmarkId, "batch-b");
  for (const query of [{ batch: "missing" }, { batch: "batch-a" }, { batch: "batch-a", provider: "wrong" }]) {
    const missing = buildDashboardPayload(history, "database", "en", query);
    assert.equal(missing.missing, true);
    assert.equal(missing.selected, undefined);
    assert.equal(missing.overview.totalRuns, 0);
  }
});

test("dashboard distinguishes a planned single workflow from an interrupted paired batch", () => {
  const [base, draft] = pair();
  const single = buildDashboardPayload([{ ...base, expectedRunCount: 1, plannedModes: ["baseline"] }], "database");
  assert.equal(single.singleMode, true);
  assert.equal(single.comparison.draft_verifier, null);
  assert.equal(single.comparable, false);
  assert.deepEqual(single.pairs[0].issues, []);
  const partial = buildDashboardPayload([base], "database");
  assert.equal(partial.singleMode, false);
  assert.equal(partial.scoreEffect, null);
  assert.equal(partial.pairs[0].scoreDelta, null);
  assert.deepEqual(partial.pairs[0].issues, ["missing"]);
  const missingTask = buildDashboardPayload([base, draft].map(row => ({
    ...row, expectedRunCount: 4, plannedTaskIds: taskIds,
  })), "database");
  assert.equal(missingTask.verification.status, "FAIL");
  assert.equal(missingTask.pairs[1].taskId, taskIds[1]);
  assert.deepEqual(missingTask.pairs[1].issues, ["missing"]);
});

test("score changes resample paired tasks and report regressions even if the batch mean improves", () => {
  const originals = pair();
  const rows = taskIds.flatMap((taskId, i) => originals.map(row => ({
    ...row, taskId, id: row.id + i, expectedRunCount: 4, plannedTaskIds: taskIds,
    taskSuccessScore: row.mode === "baseline" ? 0.5 : i === 0 ? 0.7 : 0.4,
  })));
  const data = buildDashboardPayload(rows, "file");
  assert.deepEqual(data.scoreEffect, {
    mean: 0.05, interval95: [-0.1, 0.2], improved: 1, declined: 1, unchanged: 0,
  });
  assert.equal(buildDashboardPayload(rows.slice(1), "file").scoreEffect, null);
});

test("saved comparisons suppress score deltas for incompatible tasks, failures and mixed scoring", () => {
  const [base, draft] = pair();
  const truncated = stored("DRAFT_VERIFIER");
  truncated.output.turnTraces.pop();
  truncated.metrics.turnCount--;
  for (const other of [
    normalizeDbRun(truncated)!,
    { ...draft, taskVersion: "task-v2" },
    { ...draft, locale: "zh" as const },
    { ...draft, failed: true },
    { ...draft, method: "fallback" },
    { ...draft, method: "heuristic" },
    { ...draft, modelProfile: { ...modelProfile, judge: "another-judge" } },
  ]) {
    const data = buildDashboardPayload([base, other], "file");
    assert.notEqual(data.verification.status, "PASS");
    assert.equal(data.comparable, false);
    assert.equal(data.pairs[0].scoreDelta, null);
  }
  const duplicate = buildDashboardPayload([base, draft, { ...draft, id: "duplicate" }], "file");
  assert.equal(duplicate.verification.status, "FAIL");
  assert.deepEqual(duplicate.pairs[0].issues, ["duplicate"]);
});
