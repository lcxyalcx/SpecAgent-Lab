import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import { arms, blindAnswers, reviewOrder, scoreBlindReview, visibleAnswers } from "../src/lib/benchmark/blind-review";
import { parseHoldout } from "../src/lib/benchmark/holdout";
import { gpuEnergy, type InferenceWindow, type PowerSample } from "../src/lib/benchmark/gpu-energy";
import type { BenchmarkRunnerResult, BenchmarkRunRow } from "../src/lib/benchmark/runner";
import { summarizeLiveBenchmark } from "../src/lib/benchmark/live-report";
import { modelSize } from "../src/lib/benchmark/live-cost";
import { pairedInterval } from "../src/lib/paired-stats";

const { values } = parseArgs({ options: {
  evidence: { type: "string" }, holdout: { type: "string" }, packets: { type: "string" },
  ballots: { type: "string" }, output: { type: "string" },
} });
if (!values.evidence || !values.holdout || !values.packets && !values.output) {
  throw new Error("Supply --evidence, --holdout and --packets or --output.");
}

const read = (path: string) => readFileSync(path, "utf8");
const save = (path: string, data: unknown) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
const source = read(values.holdout);
const hash = createHash("sha256").update(source).digest("hex");
const data = JSON.parse(read(values.evidence)) as {
  datasetSha256: string; result: BenchmarkRunnerResult; difficultyResults: BenchmarkRunRow[];
  windows: InferenceWindow[]; gpuSamples?: PowerSample[]; startedAt: string; finishedAt: string;
  controls: { passed: boolean; good: { taskSuccessScore: number }; bad: { taskSuccessScore: number } };
  summary: { comparison: { arms: Record<string, string>; measured: boolean; scenarios: unknown } };
};
assert.equal(hash, data.datasetSha256);
const raw = JSON.parse(source.replace(/^\uFEFF/, ""));
const items = parseHoldout(raw, hash.slice(0, 12));
const batch = data.result;
assert.equal(batch.capabilityRouting, true);
assert.equal(data.summary.comparison.arms.difficulty, "quality-v1");
assert.deepEqual(batch.plannedTaskIds, items.map(t => t.id));
assert.equal(batch.results.length, 2 * items.length);
assert.equal(data.difficultyResults.length, items.length);
assert.equal(data.windows.length, 3 * items.length);
const energy = gpuEnergy(data.windows, data.gpuSamples ?? []);
const key = { baseline: "baseline", previous: "difficulty", capability: "quality" };
const find = (rows: BenchmarkRunRow[], id: string, mode: BenchmarkRunRow["mode"]) => {
  const row = rows.find(r => r.taskId === id && r.mode === mode);
  assert.ok(row && row.benchmarkId === batch.benchmarkId && row.status === "succeeded");
  assert.equal(row.turnTraces.length, 10);
  return row;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
function mapArms<T>(fn: (arm: typeof arms[number]) => T) {
  return Object.fromEntries(arms.map(arm => [arm, fn(arm)])) as Record<typeof arms[number], T>;
}

const tasks = items.map((item, i) => {
  const id = item.id;
  const rows = {
    baseline: find(batch.results, id, "baseline"),
    previous: find(data.difficultyResults, id, "draft_verifier"),
    capability: find(batch.results, id, "draft_verifier"),
  };
  const answers = mapArms(a => visibleAnswers(rows[a]));
  const timing = mapArms(a => {
    const traces = rows[a].turnTraces;
    assert.deepEqual(traces.map(t => t.userPrompt), raw[i].turns);
    assert.ok(traces.every((t, j) => t.turnNumber === j + 1 && t.status === "succeeded" && t.assistantResponse.trim()));
    const ms = sum(traces.map(t => t.latencyMs));
    assert.equal(ms, rows[a].metrics.latencyMs);
    const windows = energy.tasks.filter(w => w.mode === key[a] && w.taskId === id);
    assert.equal(windows.length, 1);
    const calls = traces.flatMap(t => t.modelCalls ?? []);
    const weighted = data.summary.comparison.measured ? sum(calls.map(c =>
      (c.inputTokens! + 4 * c.outputTokens!) * (modelSize(c.role) === "small" ? 0.2 : 1))) : null;
    return { ms, wh: windows[0].wh, weighted,
      turns: traces.map(t => ({
        ms: t.latencyMs, route: t.routing, check: t.qualityCheck && {
          ...t.qualityCheck, candidate: t.qualityCheck.escalated ? t.qualityCheck.candidate : undefined,
        },
        calls: t.modelCalls?.map(c => [c.role, c.stepCount, c.inputTokens, c.outputTokens, c.latencyMs, c.success, !!c.truncated]),
      })) };
  });
  return { id, title: item.title, order: data.windows.filter(w => w.taskId === id).map(w => data.summary.comparison.arms[w.mode]),
    answers, timing };
});

if (values.packets) {
  for (const j of [0, 1] as const) {
    const packet = tasks.map(({ id, answers }, i) => ({
      index: i + 1, ...raw[i], ...blindAnswers(answers, reviewOrder(id, j)),
    }));
    save(values.packets + (j + 1) + ".json", packet);
  }
}
if (values.output) {
  const ballots = values.ballots ? z.array(z.array(z.string())).parse(JSON.parse(read(values.ballots))) : undefined;
  const review = ballots && scoreBlindReview(tasks, ballots);
  const current = summarizeLiveBenchmark(batch);
  const previous = summarizeLiveBenchmark({ ...batch, capabilityRouting: false,
    routerVersion: "turn-rules-v1+candidate-rules-v1",
    results: [...batch.results.filter(r => r.mode === "baseline"), ...data.difficultyResults] });
  assert.ok(current.paired && previous.paired);
  const summaries = { baseline: current.baseline, previous: previous.draftVerifier, capability: current.draftVerifier };
  const metrics = mapArms(a => {
    const rows = tasks.map(t => t.timing[a]);
    const summary = summaries[a];
    const { usage, qualityGate, ...counts } = summary;
    assert.equal(sum(rows.map(r => r.ms)), counts.latencyMs);
    return {
      ...counts, qualityGate, active: usage?.active,
      wh: rows.every(r => r.wh !== null) ? sum(rows.map(r => r.wh!)) : null,
      weighted: rows.every(r => r.weighted !== null) ? sum(rows.map(r => r.weighted!)) : null,
    };
  });
  const intervals = Object.fromEntries(arms.slice(0, 2).map(a => [a, {
    taskMs: pairedInterval(tasks.map(t => t.timing.capability.ms - t.timing[a].ms)),
    weighted: data.summary.comparison.measured ? pairedInterval(tasks.map(t =>
      t.timing.capability.weighted! - t.timing[a].weighted!)) : null,
  }]));
  const { controls } = data;
  save(values.output, {
    batch: batch.benchmarkId, datasetSha256: hash, router: batch.routerVersion, models: batch.modelProfile,
    start: data.startedAt, finish: data.finishedAt,
    controls: { passed: controls.passed, positive: controls.good.taskSuccessScore, negative: controls.bad.taskSuccessScore },
    fields: { calls: ["role", "completedSteps", "inputTokens", "outputTokens", "ms", "success", "truncated"],
      power: ["unixMs", "watts"], weighted: "largeIn + 4*largeOut + 0.2*(smallIn + 4*smallOut)",
      review: ["task", "continuity", "accuracy", "actionability", "responsiveness", "checkpoint1", "checkpoint2"] },
    metrics, intervals, comparison: data.summary.comparison, review, tasks,
    windows: data.windows, power: data.gpuSamples?.map(p => [p.at, p.watts]),
  });
  console.log({ batch: batch.benchmarkId, scores: review?.summary, deltas: review?.deltas });
}
