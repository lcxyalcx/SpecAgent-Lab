import test from "node:test";
import assert from "node:assert/strict";
import { buildTraceReport, linkedSelection, planWorkload } from "../src/components/benchmark/batch-plan";
import { runBenchmark } from "../src/lib/benchmark/runner";
import { getBenchmarkTasks } from "../src/lib/benchmark/tasks";
import { MAX_BENCHMARK_TASKS } from "../src/lib/benchmark/task-categories";

const library = getBenchmarkTasks();
const id = "travel-japan-family-rail";
const secondId = "prd-self-service-returns";

test("task links respect single, category and cross-category retest selections", () => {
  assert.equal(linkedSelection(), null);
  assert.deepEqual(linkedSelection(id)?.ids, [id]);
  assert.deepEqual(
    linkedSelection(undefined, "travel-planning")?.ids,
    library.filter((task) => task.category === "travel-planning").map((task) => task.id),
  );
  const ids = [id, secondId];
  const params = new URLSearchParams({ tasks: ids.join(",") });
  const selected = linkedSelection(undefined, undefined, new URLSearchParams(params.toString()).get("tasks")!);
  assert.deepEqual(selected, { ids, tag: "", category: "" });
});

test("bad or ambiguous links do not preselect tasks, even when some IDs are valid", () => {
  const overLimit = library.slice(0, MAX_BENCHMARK_TASKS + 1).map((task) => task.id);
  for (const value of ["", id + ",", id + ",unknown", [id, id].join(","), overLimit.join(",")]) {
    assert.deepEqual(linkedSelection(undefined, undefined, value)?.ids, []);
  }
  assert.deepEqual(linkedSelection(id, undefined, secondId)?.ids, []);
  assert.deepEqual(linkedSelection("", "travel-planning")?.ids, []);
  assert.deepEqual(linkedSelection(undefined, "")?.ids, []);
  const full = overLimit.slice(0, MAX_BENCHMARK_TASKS);
  assert.deepEqual(linkedSelection(undefined, undefined, full.join(","))?.ids, full);
});

test("batch planning counts prompts, first-turn reviews and judgments separately", () => {
  const prompts = [{ followUpTurns: [] }, { followUpTurns: ["question", "revision"] }];
  assert.deepEqual(planWorkload(prompts, ["baseline", "draft_verifier"], "openai", true), {
    runs: 4, turns: 8, judgments: 4, useJudge: true, baseCalls: 14,
  });
  assert.equal(planWorkload(prompts, ["baseline"], "siliconflow", false).baseCalls, 4);
  assert.equal(planWorkload(prompts, ["draft_verifier"], "siliconflow", false).baseCalls, 6);
  assert.equal(planWorkload(prompts, [], "openai", true).baseCalls, 0);
  assert.deepEqual(
    planWorkload(getBenchmarkTasks("zh").slice(0, 3), ["baseline", "draft_verifier"], "lab_sim", true),
    { runs: 6, turns: 60, judgments: 0, useJudge: false, baseCalls: 0 },
  );
});

test("traces are downloadable without persistence and omit raw service errors", async () => {
  const batch = await runBenchmark({
    taskIds: [id],
    modes: ["baseline"],
    providerConfig: { provider: "lab_sim", apiKey: "sensitive-test-token" },
    persistRuns: false,
  });
  batch.persistenceIssue = "sensitive-test-token";
  batch.results[0].error = "sensitive-test-token";
  for (const tool of batch.results[0].toolCalls) tool.error = "sensitive-test-token";
  const report = buildTraceReport(batch);
  assert.equal(report.verification, null);
  assert.equal(report.results[0].turnTraces.length, 10);
  assert.deepEqual(report.plannedTaskIds, [id]);
  assert.doesNotMatch(JSON.stringify(report), /sensitive-test-token/);
});
