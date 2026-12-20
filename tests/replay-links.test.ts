import assert from "node:assert/strict";
import test from "node:test";
import { fromBoard, rankingHref, recordingHref, replayHref } from "../src/lib/replay/links";
import { parseQuery, resolveReplay } from "../src/lib/replay/resolve";
import { differences, price } from "../src/lib/replay/metrics";

const url = (path: string) => new URL(path, "https://example.org");

test("board, paired view and recording preserve the two model IDs and the exact decision", async () => {
  const path = fromBoard(
    "graded",
    new URLSearchParams("tasks=en&level=L2&board=teams"),
    "Qwen3.8-Flash+Qwen3.8-Max",
  );
  const params = Object.fromEntries(url(path).searchParams);
  assert.equal(params.team, "Qwen3.8-Flash+Qwen3.8-Max");
  const data = await resolveReplay(params, "zh");
  assert.ok(data);
  const n = data.turns[0].turn;
  const detail = url(recordingHref(data.query, "team", n));
  assert.equal(detail.searchParams.get("side"), "team");
  const back = parseQuery(Object.fromEntries(detail.searchParams));
  assert.deepEqual(JSON.parse(JSON.stringify(back)), data.query);
  assert.equal(detail.hash, url(replayHref(data.query, n)).hash);
  assert.equal(
    rankingHref(data.query, true),
    "/leaderboard?run=graded&board=teams&tasks=en&level=L2",
  );
  assert.equal(rankingHref({ run: "core" }, false), "/leaderboard?run=challenge&weights=core");
});

test("invalid, ambiguous or unsupported selection never silently changes the requested pair", async () => {
  for (const params of [
    { run: ["core", "hidden"] },
    { run: "other" },
    { task: "" },
    { team: ["a", "b"] },
    { lang: "xx" },
    { level: "L4" },
    { repeat: "0" },
    { repeat: "1.0" },
    { repeat: "-1" },
    { anchor: "a".repeat(257) },
  ])
    assert.equal(parseQuery(params), null);
  assert.equal(await resolveReplay({ run: "hybrid", task: "H004", lang: "en" }, "zh"), null);
  assert.equal(await resolveReplay({ run: "core", repeat: "2" }, "en"), null);
});

test("team changes use both complete totals once, keeping fine cost differences and withheld data", async () => {
  const data = await resolveReplay({ run: "core", task: "holdout-03", lang: "zh" }, "en");
  assert.ok(data);
  const turn = data.turns.find((t) => t.turn === 10)!;
  assert.deepEqual(differences(turn, "usd", "zh"), [
    "仅单模型答对",
    "慢 1.089 s",
    "多花 $0.0000195",
  ]);
  assert.deepEqual(
    turn.team?.calls?.map((call) => call.pass),
    [true, false],
  );
  const hybrid = await resolveReplay(
    { run: "hybrid", task: "H004", lang: "zh", repeat: "2" },
    "zh",
  );
  assert.deepEqual(
    hybrid?.turns[0].team?.calls?.map((call) => call.pass),
    [false, true],
  );
  assert.equal(price(null, "usd"), "—");
  assert.equal(price(0, "usd"), "$0.000000");
  assert.equal(price(1, "none"), "—");
  assert.deepEqual(differences({ ...turn, team: null }, "usd", "zh"), []);
  assert.deepEqual(
    differences(
      { ...turn, team: { ...turn.team!, pass: null, ms: null, cost: null, tokens: null } },
      "usd",
      "zh",
    ),
    [],
  );
  assert.deepEqual(
    differences({ ...turn, team: { ...turn.team!, failed: true } }, "usd", "zh"),
    [],
  );
});
