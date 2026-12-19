import assert from "node:assert/strict";
import { test } from "node:test";
import { frontierReport } from "../scripts/report-frontier";
import { arms, models, policyVersion } from "../src/lib/suite/current";
import { readFrontier, type FrontierFile } from "../src/lib/suite/current-record";
import { frontierGap } from "../src/lib/suite/frontier-gap";
import { getFrontier } from "../src/lib/suite/frontier";
import {
  applyWeights,
  buildCurrentLeaderboard,
  buildFrontierLeaderboard,
  rankRows,
  valueFor,
} from "../src/lib/suite/leaderboard";
import { datasetFingerprint } from "../src/lib/suite/protocol";
import { currentFixture } from "./current-fixture";

async function fixture(locale: "en" | "zh"): Promise<FrontierFile> {
  const probes = getFrontier(locale);
  return {
    locale,
    datasetVersion: "frontier-32-v1",
    protocolVersion: "bundle-low-v1",
    datasetHash: await datasetFingerprint(probes, locale),
    policyVersion,
    reasoning: "low",
    maxTokens: 1536,
    createdAt: "2026-12-20T00:00:00.000Z",
    runs: arms.map(({ id, models }) => ({
      id,
      models: [...models],
      rows: probes.map((p) => {
        const contrast = p.variant === "contrast";
        const answer = p.validSkus[0] ?? "NONE";
        const sequence = p.turn === 4 && answer !== "NONE" ? models.slice(0, 1) : models;
        return {
          id: p.id,
          ms: contrast ? 90 : 30,
          calls: sequence.map((model, i) => ({
            model,
            answer: i === sequence.length - 1 ? answer : "NONE",
            ms: 10,
            inputTokens: contrast ? 1000 : 100,
            outputTokens: contrast ? 600 : 20,
            finish: "stop" as const,
          })),
        };
      }),
    })),
  };
}

test("Frontier weighs one joint outcome per task and displays all four raw turn rates", async () => {
  const file = await fixture("en");
  const [a, b, c] = file.runs;
  for (const row of a.rows.slice(0, 4)) row.calls[0].answer = "invalid";
  b.rows[2].calls[0].finish = "length";
  b.rows[3].calls[0].answer = "invalid";
  c.rows[3].calls[0].answer = "invalid";
  file.runs.reverse().forEach((run) => run.rows.reverse());
  const rows = (await buildFrontierLeaderboard(file, "en")).slice(0, 4);
  assert.deepEqual(
    rows.map((r) => r.model),
    [...models],
  );
  const first = rows[0];
  assert.equal(first.cohort, "frontier");
  assert.equal(first.file, "frontier-en.json");
  assert.deepEqual(first.trajectory, Array(4).fill(31 / 32));
  assert.equal(first.score, 100 - 100 / 32);
  assert.equal(first.categories.laptop, 0.75);
  assert.equal(Object.keys(first.categories).length, 8);
  assert.equal(valueFor(rows[1], "paired"), 31 / 32);
  assert.equal(valueFor(rows[1], "raw"), 126 / 128);
  assert.equal(valueFor(rows[2], "raw"), 127 / 128);
  assert.equal(valueFor(rows[2], "t10"), 1);
  assert.equal(valueFor(rows[2], "contrast"), 31 / 32);
  assert.deepEqual(
    rankRows(rows, "score").map((r) => r.rank),
    [1, 2, 2, 4],
  );
  assert.deepEqual(
    rankRows(rows, "raw").map((r) => r.rank),
    [1, 2, 3, 4],
  );
  assert.throws(() => valueFor(first, "advanced"), /metric/);
});

test("custom Frontier weights leave the 128-decision pool, costs and raw rates intact", async () => {
  const file = await fixture("zh");
  const team = file.runs[4];
  team.rows[1].calls[0].finish = "length"; // discarded draft
  team.rows[3].calls[1].finish = "length"; // final contrast
  const rows = await buildFrontierLeaderboard(file, "zh");
  const snapshot = structuredClone(rows);
  const row = rows[4];
  assert.equal(row.live?.truncated, 1);
  assert.equal(row.live?.calls, 224 / 128);
  assert.equal(row.live?.escalation, 96 / 128);
  assert.equal(row.live?.cost, 1.215);
  assert.equal(rows[0].live?.cost, 0.115);
  assert.equal(row.latency, 45);
  assert.equal(row.p95, 90);
  assert.equal(row.score, 100 - 50 / 32);
  assert.equal(valueFor(row, "t7"), 1);
  assert.equal(row.categories.laptop, 0.875);
  const onlyT4 = applyWeights(rows, { overall: 1, advanced: 0, paired: 0 });
  assert.equal(onlyT4[4].score, 100);
  assert.equal(onlyT4[4].categories.laptop, 1);
  const onlyJoint = applyWeights(onlyT4, { overall: 0, advanced: 0, paired: 1 });
  assert.equal(onlyJoint[4].score, 100 - 100 / 32);
  assert.equal(onlyJoint[4].categories.laptop, 0.75);
  assert.equal(onlyJoint[4].overall, 127 / 128);
  assert.deepEqual(onlyJoint[4].live, row.live);
  assert.deepEqual(applyWeights(onlyJoint, "frontier"), snapshot);
  assert.deepEqual(rows, snapshot);
});

test("Frontier cannot rank across languages, batches, or single and team cohorts", async () => {
  const file = await fixture("en");
  const rows = await buildFrontierLeaderboard(file, "en");
  const [older] = await buildCurrentLeaderboard(await currentFixture("en"), "en");
  const [zh] = await buildFrontierLeaderboard(await fixture("zh"), "zh");
  const later = { ...rows[1], createdAt: "2026-12-21T00:00:00.000Z" };
  for (const other of [older, zh, later, rows[4]]) {
    assert.throws(() => rankRows([rows[0], other], "overall"), /separately/);
  }
  await assert.rejects(buildFrontierLeaderboard(file, "zh"), /language/);
  await assert.rejects(buildFrontierLeaderboard(await currentFixture("en"), "en"));
});

test("offline report pairs whole tasks and separates prior contenders from actual leaders", async () => {
  const file = await fixture("en");
  const terra = file.runs.find((r) => r.id === "gpt-6.1-terra")!;
  const astra = file.runs.find((r) => r.id === "gpt-6.3-astra")!;
  const teamTerra = file.runs.find((r) => r.id === "luna+" + terra.id)!;
  for (let i = 0; i < 128; i += 4) {
    astra.rows[i].calls[0].answer = "invalid";
    terra.rows[i + 1].calls[0].answer = "invalid";
    teamTerra.rows[i + 3].calls[1].answer = "invalid";
  }
  const { singles, teams, collection } = await frontierReport(file, "en");
  const prior = singles.astraVsTerra;
  assert.equal(prior.id, astra.id);
  assert.equal(prior.reference, terra.id);
  assert.equal(prior.weightedTasks.wins, 32);
  assert.deepEqual(prior.weightedTasks.paired95Points, [10, 10]);
  assert.equal(prior.raw.split, 64);
  assert.equal(prior.raw.wins, 32);
  assert.equal(prior.raw.losses, 32);
  assert.deepEqual(singles.results.find((r) => r.id === terra.id)!.failures, {
    truncated: 0,
    format: 32,
    falseRefusal: 0,
    infeasible: 0,
    suboptimal: 0,
  });
  assert.deepEqual(
    prior.tiers.map(({ size, total, split }) => [size, total, split]),
    [
      [27, 32, 16],
      [64, 32, 16],
      [256, 32, 16],
      [625, 32, 16],
    ],
  );
  assert.equal(prior.raw.winIds[0], terra.rows[1].id);
  assert.equal(prior.raw.lossIds[0], astra.rows[0].id);
  assert.deepEqual(prior.raw.paired95PP, [0, 0]);
  assert.equal(singles.topTwo.id, models[0]);
  assert.equal(singles.topTwo.reference, models[2]);
  assert.equal(teams.astraVsTerra.paired.wins, 32);
  assert.equal(teams.astraVsTerra.raw.deltaPP, 25);
  assert.equal(teams.astraVsTerra.weightedTasks.deltaPoints, 50);
  assert.equal(teams.versusSecondModel?.length, 3);
  assert.equal(collection.decisions, 896);
  assert.equal(collection.calls, 1184);
  assert.ok(collection.estimatedUSD > 0);
});

test("leader comparison aligns shuffled decisions and follows custom weights", async () => {
  const runs = await readFrontier(await fixture("zh"), "zh");
  const a = runs[0].pairs;
  const b = runs[1].pairs.reverse();
  for (const pair of b) {
    if (pair.probe.variant === "contrast") pair.large.pass = false;
  }
  const joint = { overall: 0, advanced: 0, paired: 1 };
  const result = frontierGap(a, b, joint);
  assert.equal(result.splits.length, 32);
  assert.equal(result.wins, 32);
  assert.deepEqual(result.interval, [100, 100]);
  assert.deepEqual(frontierGap(a, b, { overall: 1, advanced: 0, paired: 0 }).interval, [0, 0]);
  assert.throws(() => frontierGap(a, [...b, b[0]], joint));
  assert.throws(() => frontierGap(a, b.slice(1), joint));
});
