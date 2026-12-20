import test from "node:test";
import assert from "node:assert/strict";
import { buildDashboardPayload, normalizeDbRun } from "../src/lib/dashboard/build-payload";
import { loadDemoRows, loadDemoRun } from "../src/lib/runs/demo";

test("every sample score and turn opens the matching Lab Sim conversation", async () => {
  for (const locale of ["zh", "en"] as const) {
    const rows = (await loadDemoRows(locale)).map(normalizeDbRun).filter(row => row !== null);
    const dashboard = buildDashboardPayload(rows, "demo", locale);
    assert.equal(dashboard.pairs.length, 3);
    assert.equal(dashboard.comparable, true);
    assert.equal(new Set(rows.map(row => row.id)).size, 6);
    for (const pair of dashboard.pairs) {
      for (const run of pair.runs) {
        const detail = await loadDemoRun(locale, run.id);
        assert.equal(detail.id, run.id);
        assert.equal(detail.benchmarkMeta.provider, "lab_sim");
        assert.equal(detail.benchmarkMeta.locale, locale);
        assert.equal(detail.benchmarkMeta.taskId, pair.taskId);
        assert.equal(detail.workflowMode, run.mode);
        assert.equal(detail.taskSuccessScore, run.taskSuccessScore);
        assert.equal(detail.latencyMs, run.latencyMs);
        assert.equal(detail.costUsd, run.costUsd);
        assert.equal(detail.turnTraces.length, 10);
        if (run.mode === "draft_verifier") {
          assert.equal(detail.draftVerifier?.confidenceScore, detail.turnTraces.at(-1)?.confidenceScore);
        }
        for (const trace of detail.turnTraces) {
          const calls = detail.toolCalls.filter(call => call.turnNumber === trace.turnNumber);
          assert.equal(calls.length, trace.toolCallCount);
          if (run.mode === "draft_verifier") {
            const route = !trace.verifierEscalated ? "direct" : trace.draftAccepted ? "accepted" : "rewrite";
            assert.equal(route, run.routes[trace.turnNumber - 1]);
          }
        }
      }
    }
  }
});

test("missing or invalid sample IDs use the draft and verify rail example", async () => {
  for (const id of [undefined, "sample-6", "sample-01", "another-run"]) {
    const detail = await loadDemoRun("en", id);
    assert.equal(detail.id, "sample-1");
    assert.equal(detail.benchmarkMeta.taskId, "travel-japan-family-rail");
    assert.equal(detail.workflowMode, "draft_verifier");
    assert.equal(detail.dashboardHref, "/dashboard");
    assert.equal(detail.rerunHref, "/benchmark?task=travel-japan-family-rail");
  }
});
