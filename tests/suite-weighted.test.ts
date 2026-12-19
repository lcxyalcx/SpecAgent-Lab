import assert from "node:assert/strict";
import { test } from "node:test";
import { weightedInterval, weightedReport } from "../scripts/report-weighted";
import { getChallenges } from "../src/lib/suite/challenge";
import { arms, cap, policyVersion } from "../src/lib/suite/current";
import type { ChallengeFile } from "../src/lib/suite/current-record";
import {
  applyWeights,
  buildCurrentLeaderboard,
  rankRows,
  valueFor,
  weights,
} from "../src/lib/suite/leaderboard";
import { datasetFingerprint } from "../src/lib/suite/protocol";
import { currentFixture } from "./current-fixture";

async function challengeFixture(locale: "en" | "zh"): Promise<ChallengeFile> {
  const probes = getChallenges(locale);
  return {
    datasetVersion: "challenge-30-v1",
    protocolVersion: "checkout-low-v1",
    datasetHash: await datasetFingerprint(probes, locale),
    locale,
    policyVersion,
    reasoning: "low",
    maxTokens: cap,
    createdAt: "2026-12-20T00:00:00.000Z",
    runs: arms.map(({ id, models }) => ({
      id,
      models: [...models],
      rows: probes.map((p, i) => ({
        id: p.id,
        // 15 high-latency cases affect Challenge p95 but not the pooled p95.
        ms: p.variant === "contrast" && i < 75 ? 250 : 70,
        calls: models.map((model, j) => ({
          model,
          ms: 10,
          answer: j === models.length - 1 ? (p.validSkus[0] ?? "NONE") : "NONE",
          inputTokens: p.variant === "contrast" ? 3000 : 1000,
          outputTokens: 20,
          finish: "stop" as const,
        })),
      })),
    })),
  };
}

test("weighted rankings count a final pair once, preserve exact ties and allow independent sorting", async () => {
  const core = await currentFixture("en");
  const extra = await challengeFixture("en");
  const single = extra.runs[0].rows;
  single[3].calls[0].finish = "length";
  single[4].calls[0].answer = "invalid";
  for (const row of core.runs[1].rows.slice(0, 16)) row.calls[0].answer = "invalid";
  extra.runs[2].rows[0].calls[0].answer = "invalid";
  extra.runs.reverse().forEach((run) => run.rows.reverse());
  const rows = (await buildCurrentLeaderboard(core, "en", extra)).slice(0, 4);
  const snapshot = structuredClone(rows);
  const [a, b, c] = rows;
  assert.equal(a.weighted?.file, "challenge-en.json");
  assert.equal(a.weighted?.createdAt, extra.createdAt);
  assert.equal(valueFor(a, "paired"), 29 / 30);
  assert.equal(valueFor(a, "advanced"), 1);
  assert.equal(valueFor(c, "advanced"), 89 / 90);
  assert.equal(b.overall, 285 / 300);
  const standard = applyWeights(rows, "standard");
  assert.equal(valueFor(standard[0], "score"), 99);
  assert.equal(valueFor(standard[1], "score"), 99);
  assert.equal(standard[0].categories.laptop, 0.925);
  assert.equal(standard[0].categories.software, 1);
  assert.deepEqual(
    rankRows(standard, "score").map((r) => r.rank),
    [1, 2, 3, 3],
  );
  assert.equal(rankRows(standard, "paired").at(-1)?.model, a.model);
  assert.equal(rankRows(standard, "advanced").at(-1)?.model, c.model);
  const hard = applyWeights(standard, "challenge");
  assert.equal(hard[0].categories.laptop, 0.9);
  assert.equal(hard[1].score, 100);
  assert.deepEqual(applyWeights(hard, "core"), snapshot);
  assert.deepEqual(rows, snapshot);
  assert.throws(() => valueFor(a, "score"), /metric/);
  assert.throws(() => applyWeights(rows, { overall: -1, advanced: 1, paired: 1 }), /Weights/);
  assert.throws(() => applyWeights(rows, { overall: 0, advanced: 0, paired: 0 }), /Weights/);
});

test("each preset meters the actual decision pool including every Challenge contrast and draft", async () => {
  const core = await currentFixture("zh");
  const extra = await challengeFixture("zh");
  extra.runs[4].rows[4].calls[1].finish = "length";
  extra.runs[4].rows[8].calls[0].finish = "length";
  const rows = await buildCurrentLeaderboard(core, "zh", extra);
  const standard = applyWeights(rows, "standard");
  const hard = applyWeights(rows, { overall: 0, advanced: 0.1, paired: 0.9 });
  const coreOnly = applyWeights(rows, weights.core);
  assert.equal(standard[0].latency, (300 * 17 + 135 * 70 + 15 * 250) / 450);
  assert.equal(standard[0].p95, 70);
  assert.equal(hard[0].p95, 250);
  assert.equal(coreOnly[0].p95, 17);
  assert.equal(standard[4].live?.calls, 750 / 450);
  assert.equal(standard[4].live?.escalation, 300 / 450);
  assert.equal(standard[4].live?.cost, 0.63);
  assert.equal(standard[4].live?.truncated, 1);
  assert.equal(hard[4].live?.calls, 2);
  assert.equal(hard[4].live?.cost, 1.65);
  assert.equal(hard[4].score, 97);
  assert.equal(coreOnly[4].live?.cost, 0.12);
  assert.equal(coreOnly[4].live?.truncated, 0);
  assert.equal(standard[4].file, "current-zh.json");
  assert.deepEqual(standard[4].trajectory, rows[4].trajectory);
  await assert.rejects(
    buildCurrentLeaderboard(core, "zh", await challengeFixture("en")),
    /language/,
  );
});

test("bootstrap samples the two corpora independently while keeping each advanced task intact", () => {
  function sample(invert: boolean) {
    const flag = Array.from({ length: 30 }, (_, i) => i < 15 !== invert);
    return {
      coreTasks: flag.map((yes) => (yes ? 10 : 0)),
      advancedTasks: flag.map((yes) => ({ advanced: yes ? 0 : 3, paired: Number(yes) })),
    };
  }
  const a = sample(true);
  const b = sample(false);
  const mixed = { overall: 0.5, advanced: 0.5, paired: 0 };
  const interval = weightedInterval(a, b, mixed);
  assert.ok(interval[0] < 0 && interval[1] > 0);
  assert.deepEqual(weightedInterval(a, b, mixed), interval);
  assert.deepEqual(weightedInterval(a, b, { overall: 0, advanced: 0.5, paired: 0.5 }), [0, 0]);
  assert.deepEqual(weightedInterval(a, a, weights.standard), [0, 0]);
});

test("offline reports distinguish scoring outcomes from measured calls and separate cohorts", async () => {
  const core = await currentFixture("zh");
  const extra = await challengeFixture("zh");
  extra.runs[0].rows[0].calls[0].answer = "invalid";
  extra.runs[0].rows[4].calls[0].finish = "length";
  extra.runs[4].rows[4].calls[0].finish = "length";
  const report = await weightedReport(core, extra, "zh");
  assert.equal(report.challengeCollection.calls, 1500);
  assert.equal(report.challengeCollection.truncatedCalls, 2);
  assert.equal(report.challengeCollection.truncatedFinals, 1);
  assert.ok(report.challengeCollection.estimatedUSD > 0);
  assert.deepEqual(report.singles.discriminating, {
    coreMain: { split: 0, total: 300 },
    advancedTurns: { split: 1, total: 90 },
    jointOutcomes: { split: 1, total: 30 },
    allChallengeDecisions: { split: 2, total: 150 },
  });
  const [base, standard] = report.singles.rankings;
  assert.equal(base.rangePoints, 0);
  assert.equal(standard.rangePoints, 14 / 9);
  assert.equal(standard.comparisons.length, 6);
  assert.equal(report.teams.rankings[1].versusSecondModel?.length, 3);
});
