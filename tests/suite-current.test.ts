import assert from "node:assert/strict";
import { test } from "node:test";
import { models } from "../src/lib/suite/current";
import {
  buildCurrentLeaderboard,
  lowerIsBetter,
  rankRows,
  valueFor,
} from "../src/lib/suite/leaderboard";
import { currentFixture } from "./current-fixture";

test("current boards regrade both languages with separate single and team denominators", async () => {
  for (const locale of ["en", "zh"] as const) {
    const recording = await currentFixture(locale);
    recording.runs.reverse().forEach((run) => run.rows.reverse());
    const rows = await buildCurrentLeaderboard(recording, locale);
    assert.deepEqual(rows.map((r) => r.model), [
      ...models,
      ...models.slice(1).map((model) => "luna+" + model),
    ]);
    const singles = rows.filter((r) => r.live?.kind === "single");
    const teams = rows.filter((r) => r.live?.kind === "team");
    assert.equal(singles.length, 4);
    assert.equal(teams.length, 3);
    for (const row of rows) {
      assert.equal(row.live?.id, row.model);
      assert.equal(row.file, `current-${locale}.json`);
      assert.equal(row.joint, 1);
      assert.equal(row.trajectory.length, 10);
      assert.equal(Object.keys(row.categories).length, 8);
    }
    assert.equal(singles[0].overall, 1);
    assert.equal(singles[0].latency, 17);
    assert.equal(singles[0].live?.cost, 0.02);
    assert.equal(singles[0].live?.calls, 1);
    assert.equal(singles[0].live?.escalation, 0);
    const team = teams[0];
    assert.equal(team.overall, 292 / 300);
    assert.equal(team.early, 142 / 150);
    assert.equal(team.late, 1);
    assert.equal(team.abstain, 11 / 19);
    assert.equal(team.latency, 27);
    assert.equal(team.p95, 37);
    assert.equal(team.live?.label, "GPT-6 Luna → GPT-6.1 Terra");
    assert.equal(valueFor(team, "cost"), 0.12);
    assert.equal(valueFor(team, "calls"), 1.5);
    assert.equal(valueFor(team, "escalation"), 0.5);
    assert.throws(() => rankRows(rows, "overall"), /separately/);
    assert.throws(() => valueFor({ ...team, live: undefined }, "cost"), /metric/);
  }
});

test("only the final answer can pass, and truncated anchors and contrasts fail joint scoring", async () => {
  const file = await currentFixture("en");
  const single = file.runs[0].rows;
  single[9].calls[0].finish = "length"; // task 1 anchor
  single[21].calls[0].finish = "length"; // task 2 contrast
  const team = file.runs[4].rows;
  team[5].calls[0].finish = "length"; // replaced, still charged
  team[5].calls[0].answer = "";
  team[8].calls[1].finish = "length";
  team[9].calls[1].answer = "invalid"; // correct draft cannot rescue the final answer
  const rows = await buildCurrentLeaderboard(file, "en");
  assert.equal(rows[0].overall, 299 / 300);
  assert.equal(rows[0].joint, 28 / 30);
  assert.equal(rows[0].live?.truncated, 1);
  assert.equal(rows[4].overall, 290 / 300);
  assert.equal(rows[4].joint, 29 / 30);
  assert.equal(rows[4].live?.truncated, 1);
  assert.equal(rows[4].live?.cost, 0.12);
  assert.equal(rows[4].trajectory[5], 1);
});

test("early escalations use the recorded draft and rank lower usage first", async () => {
  const file = await currentFixture("zh");
  const team = file.runs[4];
  for (const [i, answer] of ["NONE", "prod-unknown", ""].entries()) {
    const row = team.rows[i];
    row.calls.push({ ...row.calls[0], model: team.models[1] });
    row.calls[0].answer = answer;
    row.ms = 30;
  }
  const teams = (await buildCurrentLeaderboard(file, "zh")).filter((r) => r.live?.kind === "team");
  assert.equal(teams[0].live?.calls, 453 / 300);
  assert.equal(teams[0].live?.escalation, 153 / 300);
  assert.equal(teams[0].overall, 292 / 300);
  for (const metric of ["calls", "escalation"] as const) {
    assert.ok(lowerIsBetter(metric));
    assert.deepEqual(rankRows(teams, metric).map((row) => row.rank), [1, 1, 3]);
  }
  assert.equal(rankRows([...teams].reverse(), "cost")[0].model, team.id);
});

test("a current recording must match the local protocol, full roster and complete probe set", async () => {
  const file = await currentFixture("en");
  await assert.rejects(buildCurrentLeaderboard(file, "zh"), /language/);
  for (const invalid of [
    { datasetHash: "0".repeat(64) },
    { datasetVersion: "other" },
    { protocolVersion: "sku-replay-v1" },
    { policyVersion: "other" },
    { maxTokens: 511 },
    { reasoning: "none" },
    { runs: file.runs.slice(1) },
    { runs: [...file.runs.slice(1), file.runs[1]] },
  ]) {
    await assert.rejects(buildCurrentLeaderboard({ ...file, ...invalid }, "en"));
  }
  const [first, ...rest] = file.runs;
  for (const invalid of [
    { models: [models[2]] },
    { rows: first.rows.slice(1) },
    { rows: [...first.rows.slice(1), first.rows[1]] },
    { rows: [...first.rows.slice(1), { ...first.rows[0], id: "unknown" }] },
  ]) {
    const runs = [{ ...first, ...invalid }, ...rest];
    await assert.rejects(buildCurrentLeaderboard({ ...file, runs }, "en"));
  }
});

test("strict metering and call order apply to singles, teams and contrasts", async () => {
  const file = await currentFixture("en");
  const team = file.runs[4];
  const [first, second] = team.rows[5].calls;
  const checks = [
    { run: file.runs[0], index: 5, calls: [first, second] },
    { run: team, index: 0, calls: [first, second] },
    { run: team, index: 0, calls: [{ ...first, answer: "NONE" }] },
    { run: team, index: 5, calls: [second, first] },
    { run: team, index: 5, calls: [first, { ...second, model: models[3] }] },
    { run: team, index: 5, calls: [first, second], ms: 29.999 },
    { run: team, index: 10, calls: [first] },
    ...[
      { inputTokens: null }, { outputTokens: -1 }, { outputTokens: 513 },
      { ms: 0 }, { ms: Infinity }, { finish: "error" }, { pass: true },
    ].map((overrides) => ({ run: team, index: 5, calls: [{ ...first, ...overrides }, second] })),
  ];
  for (const check of checks) {
    const row = check.run.rows[check.index];
    const original = { ...row };
    Object.assign(row, { calls: check.calls, ms: "ms" in check ? check.ms : 37 });
    await assert.rejects(buildCurrentLeaderboard(file, "en"));
    Object.assign(row, original);
  }
});
