import assert from "node:assert/strict";
import { test } from "node:test";
import recording from "../public/benchmark/current-zh.json";
import { liveReplay } from "../src/lib/replay/live";
import { models, prices } from "../src/lib/suite/current";
import { readCurrent, type CurrentFile } from "../src/lib/suite/current-record";

test("live replays preserve measured turn numbers and keep each contrast independent", async () => {
  const turns = {
    core: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    challenge: [3, 5, 8, 10],
    frontier: [4, 7, 10],
  };
  for (const run of ["core", "challenge", "frontier"] as const) {
    for (const lang of ["zh", "en"] as const) {
      const replay = await liveReplay({ run }, lang);
      assert.ok(replay);
      assert.equal(replay.query.lang, lang);
      assert.equal(replay.tasks.length, run === "frontier" ? 64 : 60);
      assert.equal(new Set(replay.tasks.map((task) => task.label)).size, replay.tasks.length);
      assert.deepEqual(
        replay.turns.map((r) => r.turn),
        turns[run],
      );
      for (const turn of replay.turns) {
        assert.ok(turn.prompt && turn.gold);
        assert.equal(turn.history?.length, turn.turn - 1);
      }
      const focus = replay.turns.find((r) => r.turn === replay.focus);
      assert.ok(focus?.team?.fallback);
      assert.notEqual(focus.single?.pass, focus.team.pass);

      const edit = await liveReplay(
        { ...replay.query, task: replay.query.task + "-contrast" },
        lang,
      );
      assert.ok(edit);
      assert.deepEqual(
        edit.turns.map((r) => r.turn),
        [10],
      );
      assert.ok(edit.turns[0].label);
      assert.notEqual(edit.turns[0].prompt, replay.turns.at(-1)?.prompt);
      assert.equal(edit.turns[0].history?.at(-1), replay.turns.at(-1)?.prompt);
    }
  }
});

test("both sides use final grades, recorded wall time and all billed calls, including discarded drafts", async () => {
  const replay = await liveReplay({ run: "core", lang: "zh" }, "en");
  assert.ok(replay);
  assert.equal(replay.unit, "usd");
  const { query, turns } = replay;
  const graded = await readCurrent(recording, "zh");
  const cost = (call: CurrentFile["runs"][number]["rows"][number]["calls"][number]) =>
    (prices[call.model].input * call.inputTokens + prices[call.model].output * call.outputTokens) /
    1_000_000;
  for (const arm of ["single", "team"] as const) {
    const id = query[arm];
    const raw = (recording as CurrentFile).runs.find((r) => r.id === id)!;
    const pairs = graded
      .find((r) => r.live.id === id)!
      .pairs.filter(({ probe }) => probe.taskId === query.task && probe.variant === "main");
    assert.equal(turns.length, pairs.length);
    for (const { probe, large } of pairs) {
      const turn = turns.find((item) => item.turn === probe.turn)!;
      const { calls, ms } = raw.rows.find((r) => r.id === probe.id)!;
      const side = turn[arm]!;
      assert.equal(turn.prompt, probe.prompt);
      assert.equal(turn.gold, probe.validSkus.join(" / ") || "NONE");
      assert.equal(side.pass, large.pass);
      assert.equal(side.answer, calls.at(-1)!.answer);
      assert.deepEqual(
        side.calls?.map((c) => c.answer),
        calls.map((c) => c.answer),
      );
      assert.equal(side.ms, ms);
      assert.equal(
        side.cost,
        calls.reduce((sum, c) => sum + cost(c), 0),
      );
      assert.equal(
        side.tokens,
        calls.reduce((sum, c) => sum + c.inputTokens + c.outputTokens, 0),
      );
      assert.equal(side.fallback, calls.length === 2);
      assert.equal(side.fallbackMs, calls[1]?.ms ?? 0);
      assert.equal(side.fallbackCost, calls[1] ? cost(calls[1]) : 0);
    }
  }
});

test("live links preserve both leaderboard IDs and reject unknown or swapped arms", async () => {
  const request = { run: "core", task: "holdout-01" } as const;
  for (const big of models.slice(1)) {
    const team = "luna+" + big;
    const matched = await liveReplay({ ...request, team }, "zh");
    assert.equal(matched?.query.single, big);
    for (const single of models) {
      const selected = await liveReplay({ ...request, single, team }, "zh");
      assert.deepEqual(selected?.query, { ...request, single, team, lang: "zh" });
    }
  }
  for (const invalid of [
    { single: "luna+gpt-6.2-sol" },
    { team: "gpt-6.2-sol" },
    { single: "unknown" },
    { team: "unknown" },
    { task: "challenge-01" },
    { repeat: 2 },
    { anchor: "other-recording" },
  ]) {
    assert.equal(await liveReplay({ ...request, ...invalid }, "zh"), null);
  }
});
