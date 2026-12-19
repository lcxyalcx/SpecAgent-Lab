import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buildLeaderboard, rankRows, valueFor } from "../src/lib/suite/leaderboard";
import type { RunFile } from "../src/lib/suite/record";

async function recorded(name: string) {
  return JSON.parse(await readFile("public/benchmark/" + name + ".json", "utf8")) as RunFile;
}

test("published local and API rankings regrade the same 330 probes in each language", async () => {
  for (const locale of ["en", "zh"] as const) {
    const rows = await buildLeaderboard(
      await recorded("qwen-" + locale),
      await recorded("qwen-17-" + locale),
      locale,
      await recorded("openai-" + locale),
    );
    const expected = locale === "zh" ? [199, 183, 179, 130, 77] : [242, 222, 207, 202, 55];
    assert.equal(new Set(rows.map((row) => row.model)).size, 5);
    assert.deepEqual(
      rankRows(rows, "overall").map((row) => Math.round(row.overall * 300)),
      expected,
    );
    assert.equal(rankRows(rows, "joint")[0].joint, (locale === "zh" ? 9 : 15) / 30);
    for (const row of rows) {
      assert.equal(row.trajectory.length, 10);
      assert.ok(Math.abs(row.trajectory.reduce((sum, x) => sum + x, 0) / 10 - row.overall) < 1e-9);
    }
  }
});

test("both published boards regrade the supplemental model and preserve category denominators", async () => {
  for (const locale of ["en", "zh"] as const) {
    const rows = await buildLeaderboard(
      await recorded("qwen-" + locale),
      await recorded("qwen-17-" + locale),
      locale,
    );
    const [, medium] = rows;
    const zh = locale === "zh";
    assert.equal(medium.overall, (zh ? 183 : 207) / 300);
    assert.equal(medium.joint, (zh ? 1 : 2) / 30);
    assert.equal(medium.categories.laptop, (zh ? 19 : 25) / 40);
    assert.equal(medium.early, 107 / 150);
    assert.equal(medium.late, (zh ? 76 : 100) / 150);
    assert.equal(rankRows(rows, "overall")[0].size, zh ? "1.7B" : "4B");
    assert.equal(rankRows(rows, "category:laptop")[0].size, zh ? "4B" : "1.7B");
  }
});

// All abstentions should pass exactly the unsolvable main turns. No contrast
// shares a valid answer with its anchor. Extreme contrast times must be excluded.
function fixture(primary: RunFile) {
  const second = structuredClone(primary);
  second.models.small = "Qwen3-1.7B-Q8_0";
  let main = 0;
  for (const record of second.records) {
    record.small.answer = "NONE";
    record.small.ms = record.id.endsWith("-contrast") ? 10000 : ++main;
    record.large.answer = "invalid repeat";
  }
  return second;
}

test("leaderboard separates main and joint scores, main timings and the repeated control", async () => {
  const primary = await recorded("qwen-zh");
  const rows = await buildLeaderboard(primary, fixture(primary), "zh");
  assert.deepEqual(
    rows.map((row) => row.size),
    ["0.6B", "1.7B", "4B"],
  );
  assert.deepEqual(
    rows.map((row) => row.overall),
    [77 / 300, 19 / 300, 179 / 300],
  );
  assert.deepEqual(
    rows.map((row) => row.joint),
    [0, 0, 3 / 30],
  );
  const medium = rows[1];
  assert.equal(medium.abstain, 1);
  assert.equal(medium.solvable, 0);
  assert.equal(medium.latency, 150.5);
  assert.equal(medium.p95, 285);
  assert.equal(medium.file, "qwen-17-zh.json");
  assert.equal(rows[2].file, "qwen-zh.json");
  assert.equal(rows[2].createdAt, primary.createdAt);
  assert.equal(new Set(rows.map((row) => row.model)).size, 3);
  for (const row of rows) {
    assert.equal(row.trajectory.length, 10);
    assert.equal(Object.keys(row.categories).length, 8);
    assert.ok(Math.abs(row.overall - (row.early + row.late) / 2) < 1e-10);
    assert.ok(Math.abs(row.overall - row.trajectory.reduce((a, b) => a + b) / 10) < 1e-10);
    assert.ok(Math.abs(row.overall - (row.solvable * 281 + row.abstain * 19) / 300) < 1e-10);
  }
});

test("only matching complete metered records with declared model identities enter the board", async () => {
  const primary = await recorded("qwen-en");
  const second = fixture(primary);
  await assert.rejects(buildLeaderboard(primary, primary, "en"), /identity/);
  await assert.rejects(buildLeaderboard(primary, second, "zh"), /language/);
  await assert.rejects(
    buildLeaderboard(primary, fixture(await recorded("qwen-zh")), "en"),
    /language/,
  );
  await assert.rejects(buildLeaderboard(primary, { ...second, protocolVersion: "other" }, "en"));
  await assert.rejects(
    buildLeaderboard(primary, { ...second, datasetHash: "0".repeat(64) }, "en"),
    /fingerprint/,
  );
  await assert.rejects(
    buildLeaderboard(primary, { ...second, records: second.records.slice(1) }, "en"),
    /330/,
  );
  second.records[0].small.inputTokens = null;
  await assert.rejects(buildLeaderboard(primary, second, "en"), /measurements/);
  second.records[0].small = {
    ms: 10,
    runtime: true,
    inputTokens: null,
    outputTokens: null,
    answer: "",
  };
  await assert.rejects(buildLeaderboard(primary, second, "en"), /successful/);
});

test("optional cloud scores require the pinned models and matching, complete recordings", async () => {
  const primary = await recorded("qwen-en");
  const second = fixture(primary);
  const cloud = structuredClone(primary);
  cloud.models = {
    small: "gpt-5.4-nano-2026-03-17",
    large: "gpt-5.4-mini-2026-03-17",
  };
  const rows = await buildLeaderboard(primary, second, "en", cloud);
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.slice(3).map(({ model, size, file, overall }) => ({ model, size, file, overall })),
    [
      { model: cloud.models.small, size: "nano", file: "openai-en.json", overall: 55 / 300 },
      { model: cloud.models.large, size: "mini", file: "openai-en.json", overall: 222 / 300 },
    ],
  );
  await assert.rejects(
    buildLeaderboard(primary, second, "en", {
      ...cloud,
      models: { ...cloud.models, small: "gpt-5.4-nano" },
    }),
    /identity/,
  );
  await assert.rejects(
    buildLeaderboard(primary, second, "en", { ...cloud, records: cloud.records.slice(0, 300) }),
    /330/,
  );
  await assert.rejects(
    buildLeaderboard(primary, second, "en", { ...cloud, locale: "zh" }),
    /fingerprint/,
  );
  cloud.records[0].large.outputTokens = null;
  await assert.rejects(buildLeaderboard(primary, second, "en", cloud), /measurements/);
});

test("competition ranking uses raw scores, ranks lower latency first and preserves source order", async () => {
  const primary = await recorded("qwen-en");
  const [base] = await buildLeaderboard(primary, fixture(primary), "en");
  const rows = [2, 1, 1].map((x, i) => ({
    ...base,
    model: String(i),
    overall: 1 / x,
    latency: x,
    p95: 3 - x,
    categories: { laptop: x / 2 },
  }));
  const ranking = rankRows(rows, "overall");
  assert.deepEqual(
    ranking.map((row) => [row.model, row.rank]),
    [
      ["1", 1],
      ["2", 1],
      ["0", 3],
    ],
  );
  assert.deepEqual(
    rows.map((row) => row.model),
    ["0", "1", "2"],
  );
  assert.deepEqual(rankRows(rows, "latency"), ranking);
  assert.deepEqual(
    rankRows(rows, "p95").map((row) => row.rank),
    [1, 2, 2],
  );
  assert.equal(valueFor(rows[1], "category:laptop"), 0.5);
  assert.deepEqual(
    rankRows(rows, "category:laptop").map((row) => row.rank),
    [1, 2, 2],
  );
  assert.throws(() => rankRows(rows, "category:unknown"), /metric/);
});
