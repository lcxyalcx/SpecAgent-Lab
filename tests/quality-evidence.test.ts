import assert from "node:assert/strict";
import test from "node:test";
import evidence from "../docs/zh/quality-routing-measurements.json";
import answers from "../docs/zh/quality-routing-answers.json";
import { gpuEnergy } from "../src/lib/benchmark/gpu-energy";
import { pairedInterval, percentile } from "../src/lib/paired-stats";

const arms = ["baseline", "difficulty", "quality"] as const;
const sum = (numbers: number[]) => numbers.reduce((s, x) => s + x, 0);

test("published routing trial reconciles with individual generations, turns and GPU samples", () => {
  const { series, metrics, windows, power, rescue } = evidence;
  const energy = gpuEnergy(windows, power.map(([at, watts]) => ({ at, watts })));
  assert.equal(series.length, Object.keys(answers).length);
  assert.equal(windows.length, series.length * arms.length);
  let retries = 0;
  for (const arm of arms) {
    const rows = series.map(s => s[arm]);
    const turns = rows.flatMap(r => r.turns);
    const calls = turns.flatMap(t => t.calls);
    const times = turns.map(t => t.ms).sort((a, b) => a - b);
    const m = metrics[arm];
    assert.equal(sum(times), m.ms);
    assert.equal(percentile(times, 0.95), m.p95);
    assert.equal(calls.length, m.calls);
    assert.equal(sum(calls.map(c => Number(c[1]))), m.steps);
    assert.equal(sum(calls.map(c => Number(c[2]))), m.input);
    assert.equal(sum(calls.map(c => Number(c[3]))), m.output);
    const units = sum(calls.map(([role, , input, output]) =>
      (role === "small_direct" || role === "draft" ? 0.2 : 1) * (Number(input) + 4 * Number(output))));
    assert.ok(Math.abs(units - m.units) < 1e-6);
    assert.equal(sum(rows.map(r => r.wh)), m.wh);
    for (const scenario of series) {
      const item = answers[scenario.id as keyof typeof answers];
      const r = scenario[arm];
      assert.equal(r.turns.length, item.user.length);
      assert.equal(r.turns.length, item[arm].answers.length);
      assert.equal(r.wh, energy.tasks.find(w => w.taskId === scenario.id && w.mode === arm)?.wh);
      for (const [index, t] of r.turns.entries()) {
        const check = arm === "quality" ? item.checks.find(c => c.turn === index + 1) : undefined;
        const retry = t.calls.filter(c => c[0] === "large_fallback");
        assert.equal(retry.length, check?.escalated ? 1 : 0);
        if (retry.length) {
          assert.ok(t.calls.length >= 2);
          assert.equal(t.calls.at(-1)?.[0], "large_fallback");
          retries++;
        }
      }
    }
  }
  assert.equal(retries, rescue.escalatedTurns);
  assert.equal(sum(arms.map(a => metrics[a].calls)), evidence.comparison.inference.calls);
});

test("reported blind review deltas use one paired observation per task", () => {
  const { grades, qualityDiff } = evidence.review;
  assert.equal(grades.length, evidence.series.length);
  for (const item of grades) {
    for (const arm of arms) {
      const mean = sum(item.reviewers.map(r => sum(r[arm]))) / item.reviewers.length;
      assert.equal(mean, item.points[arm]);
    }
  }
  for (const arm of ["baseline", "difficulty"] as const) {
    const diffs = grades.map(g => g.points.quality - g.points[arm]);
    assert.deepEqual(pairedInterval(diffs), qualityDiff[arm].ci);
    assert.equal(sum(diffs) / diffs.length, qualityDiff[arm].mean);
  }
});
