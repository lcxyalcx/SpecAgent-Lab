import assert from "node:assert/strict";
import test from "node:test";
import {
  checkRates,
  compareRuns,
  completeCore,
  contrastScores,
  dominates,
  failureGroups,
  frontier,
  passRate,
  relativeCost,
} from "../src/lib/suite/analysis";
import { getProbes } from "../src/lib/suite/dataset";
import { grade } from "../src/lib/suite/protocol";
import type { Observation, SuiteRun } from "../src/lib/suite/types";

function reading(ms: number): Observation {
  return {
    answer: "NONE",
    choice: "NONE",
    ms,
    pass: true,
    inputTokens: 100,
    outputTokens: 10,
    issues: [],
  };
}

function example(): SuiteRun {
  return {
    id: "demo",
    models: { small: "a", large: "b" },
    locale: "en",
    datasetHash: "fingerprint",
    createdAt: "",
    datasetVersion: "core",
    protocolVersion: "sku",
    pairs: getProbes("en").map((probe) => ({ probe, small: reading(5), large: reading(10) })),
  };
}

function fail(answer: Observation, ...issues: string[]) {
  answer.pass = false;
  answer.issues.push(...issues);
}

test("direct checks isolate NONE, invalid responses, unmatched SKUs and runtime failures", () => {
  const main = example().pairs.filter((p) => p.probe.variant === "main");
  const solvable = main.find((p) => p.probe.validSkus.length)!;
  const noMatch = main.find((p) => !p.probe.validSkus.length)!;
  const answer = (pair: typeof solvable, answer: string, runtime = false) => ({
    ...pair,
    small: grade(pair.probe, { ...reading(5), answer, runtime }),
  });
  const rates = checkRates(
    [
      answer(solvable, "NONE"),
      answer(noMatch, "NONE"),
      answer(solvable, "prod-unknown"),
      answer(solvable, solvable.probe.validSkus[0]),
      answer(noMatch, noMatch.probe.catalog[0].sku),
      answer(noMatch, "not an id"),
      answer(noMatch, "", true),
    ],
    "small",
  );
  assert.equal(rates.none.value, 2 / 6);
  assert.equal(rates.falseRefusal.value, 1 / 3);
  assert.equal(rates.falseAccept.value, 1 / 3);
  assert.equal(rates.format.value, 5 / 6);
  assert.equal(rates.catalog.value, 2 / 3);
  assert.equal(rates.budget.total, 2);
  assert.equal(rates.tags.total, 2);
  assert.equal(checkRates([answer(noMatch, "NONE")], "small").tags.value, null);
});

test("stale response check retains the prior reference across turn filters", () => {
  const original = example().pairs[0];
  const next = example().pairs[1];
  next.probe.validSkus = [];
  original.probe.validSkus = ["prod-example"];
  fail(next.small, "false_accept", "stale_constraint");
  assert.equal(checkRates([next], "small").stale.value, null);
  assert.equal(checkRates([next], "small", [original, next]).stale.value, 1);
});

test("core profiles use distinct matched contrasts, main turns and entire tasks", () => {
  const run = example();
  const anchor = run.pairs[9];
  const variant = run.pairs[10];
  fail(variant.small, "false_accept");
  fail(anchor.large, "over_budget");
  assert.equal(completeCore(run.pairs), true);
  assert.equal(passRate([], "small"), null);
  assert.equal(passRate(run.pairs.slice(0, 10), "small"), 1);
  assert.deepEqual(contrastScores([variant, anchor], "small"), {
    both: 0,
    neither: 0,
    loss: 1,
    recovery: 0,
    unmatched: 0,
    count: 1,
  });
  assert.equal(contrastScores([variant, anchor], "large").recovery, 1);
  assert.equal(contrastScores([variant], "large").unmatched, 1);
  assert.equal(contrastScores(run.pairs, "small").both, 29);
  const report = compareRuns(run, "small", run, "large");
  assert.equal(report.stats!.pass.after, 1);
  assert.equal(report.gates.falseAccepts, false);
  assert.equal(report.gates.contrasts, true);
  assert.equal(report.rows.filter((r) => r.change === "regression").length, 1);
  assert.equal(report.rows.filter((r) => r.change === "fix").length, 1);
  assert.equal(report.verdict, "hold");
});

test("release pairs by ID, resamples whole tasks and requires both time and cost reductions", () => {
  const baseline = example();
  const candidate = example();
  baseline.pairs.reverse();
  assert.equal(compareRuns(candidate, "small", baseline, "large").verdict, "pilot");
  assert.equal(compareRuns(candidate, "large", baseline, "large").verdict, "hold");
  for (const pair of candidate.pairs.slice(0, 10)) fail(pair.small, "illegal_format");
  const change = compareRuns(candidate, "small", baseline, "large");
  assert.equal(change.stats!.pass.delta, -1 / 30);
  assert.equal(change.stats!.pass.ci[1], 0);
  assert.ok(change.stats!.pass.ci[0] <= -2 / 30);
  assert.equal(change.gates.contrasts, false);
  assert.equal(change.gates.quality, false);
  assert.equal(change.stats!.latency!.delta, -5);
  assert.equal(change.stats!.cost!.delta, -112);
  assert.equal(change.verdict, "hold");
});

test("no release on incompatible, duplicated, missing, unmetered or runtime records", () => {
  const run = example();
  for (const key of ["datasetHash", "protocolVersion", "datasetVersion", "locale"]) {
    const report = compareRuns(run, "small", { ...run, [key]: "other" }, "large");
    assert.equal(report.verdict, "blocked");
    assert.equal(report.rows.length, 0);
    assert.deepEqual(report.mismatch, [key]);
  }
  const duplicate = example();
  duplicate.pairs[1] = duplicate.pairs[0];
  assert.equal(completeCore(duplicate.pairs), false);
  const subset = { ...run, pairs: run.pairs.slice(17) };
  assert.equal(compareRuns(subset, "small", run, "large").verdict, "blocked");
  const incomplete = example();
  incomplete.pairs[10].small.outputTokens = null;
  assert.equal(relativeCost(incomplete.pairs[10].small, "small"), null);
  assert.equal(compareRuns(incomplete, "small", run, "large").verdict, "blocked");
  fail(run.pairs[0].small, "runtime");
  const report = compareRuns(run, "small", run, "large");
  assert.equal(report.stats!.cost, null);
  assert.equal(report.verdict, "blocked");
  assert.deepEqual(frontier(run.pairs), []);
});

test("Pareto labels use all three criteria, with measured rows selected by prior turn count", () => {
  const { pairs } = example();
  const point = { pass: 1, latency: 1, cost: 1 };
  assert.equal(dominates(point, point), false);
  assert.equal(dominates(point, { ...point, latency: 3 }), true);
  assert.equal(dominates(point, { ...point, latency: 3, cost: 0.5 }), false);
  assert.deepEqual(
    frontier(pairs)
      .filter((r) => r.efficient)
      .map((r) => r.through),
    [10],
  );
  for (const { probe, small } of pairs) if (probe.turn > 5) fail(small, "missing_tag");
  const replay = frontier(pairs).find((r) => r.through === 5)!;
  assert.equal(replay.pass, 1);
  assert.equal(replay.cost, 84);
  assert.equal(replay.latency, 7.5);
  assert.equal(replay.p95, 10);
  assert.equal(replay.efficient, true);
});

test("failure clusters count cases once, retain secondary evidence and identify the contrast anchor", () => {
  const { pairs } = example();
  for (const i of [10, 21]) fail(pairs[i].small, "missing_tag", "false_accept", "stale_constraint");
  const { clusters, incidents } = failureGroups(pairs, "small");
  assert.equal(clusters.length, 1);
  assert.equal(incidents.length, 2);
  assert.equal(incidents[0].key, "false_accept/contrast");
  assert.equal(incidents[0].previous, pairs[9].probe);
  assert.equal(incidents[0].pair.small.issues.length, 3);
  assert.deepEqual(failureGroups(pairs, "large").clusters, []);
});
