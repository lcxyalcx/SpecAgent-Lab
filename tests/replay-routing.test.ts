import assert from "node:assert/strict";
import test from "node:test";
import { routingReplay } from "../src/lib/replay/routing";
import hybrid from "../public/benchmark/hybrid.json";
import observations from "../public/benchmark/hybrid-observations.json";
import questions from "../public/benchmark/hybrid-tasks.json";

test("Hybrid replays the final user request and the exact same repeat for both arms", async () => {
  const task = questions.tasks.find((q) => q.id === "H004")!;
  for (const repeat of [1, 2, 3]) {
    const replay = await routingReplay({ run: "hybrid", task: task.id, repeat }, "en");
    assert.ok(replay);
    assert.equal(replay.query.lang, task.lang);
    assert.equal(replay.query.repeat, repeat);
    assert.deepEqual(replay.repeats, [1, 2, 3]);
    assert.equal(replay.turns.length, 1);
    const [turn] = replay.turns;
    assert.equal(turn.turn, 8);
    assert.equal(turn.prompt, task.messages.at(-1)!.content);
    assert.deepEqual(
      turn.history,
      task.messages.slice(0, -1).map((m) => m.content),
    );
    assert.equal(turn.gold, task.answer);
    for (const arm of ["single", "team"] as const) {
      const side = turn[arm]!;
      const armId: string = replay.query[arm];
      const d = observations.decisions.find(
        (row) => row.task === task.id && row.repeat === repeat && row.arm === armId,
      )!;
      const [first, retry] = d.calls;
      const final = retry ?? first;
      assert.equal(side.answer, final.answer);
      assert.equal(side.pass, final.finish === "stop" && final.answer === turn.gold);
      assert.equal(
        side.ms,
        d.calls.reduce((sum, c) => sum + c.ms, d.localMs),
      );
      assert.equal(side.checkMs, d.checkMs);
      assert.equal(side.fallbackMs, retry?.ms ?? 0);
      assert.equal(side.fallback, !!retry);
      assert.equal(side.calls?.[0].answer, first.answer);
      assert.equal(
        side.tokens,
        d.calls.reduce((sum, c) => sum + c.input + c.output, 0),
      );
      if (retry) {
        assert.equal(retry.model, "Qwen3.8-Max");
        const { input, output } = questions.settings.prices["Qwen3.8-Max"];
        assert.equal(side.fallbackCost, (input * retry.input + output * retry.output) / 1_000_000);
        assert.equal(side.cost, side.calls![0].cost! + side.fallbackCost!);
      }
    }
  }
});

test("Hybrid totals including retries reconcile with the published team leaderboard", async () => {
  const row = hybrid.reports.all.all.rows.find((r) => r.id === "hybrid")!;
  let n = 0,
    pass = 0,
    ms = 0,
    cost = 0,
    fallbackMs = 0,
    fallbackCost = 0,
    fallback = 0;
  for (const task of questions.tasks) {
    for (let repeat = 1; repeat <= hybrid.repeats; repeat++) {
      const replay = await routingReplay(
        { run: "hybrid", task: task.id, repeat, team: row.id },
        "zh",
      );
      const side = replay!.turns[0].team!;
      n++;
      pass += Number(side.pass);
      ms += side.ms!;
      cost += side.cost!;
      fallback += Number(side.fallback);
      fallbackMs += side.fallbackMs!;
      fallbackCost += side.fallbackCost!;
    }
  }
  assert.equal(Number(((100 * pass) / n).toFixed(2)), row.score);
  assert.equal(Number((ms / n).toFixed(2)), row.mean);
  assert.equal(Number(((1000 * cost) / n).toFixed(6)), row.cost);
  assert.equal(Number(((100 * fallback) / n).toFixed(2)), row.escalation);
  assert.equal(Number((fallbackMs / n).toFixed(2)), row.fallbackMs);
  assert.equal(Number(((1000 * fallbackCost) / n).toFixed(6)), row.fallbackCost);
});

test("Route and Graded use explicit language, level and model filters without estimating missing prices", async () => {
  for (const run of ["adaptive", "graded"] as const) {
    for (const [level, turn] of [
      ["L1", 3],
      ["L2", 6],
      ["L3", 8],
    ] as const) {
      const replay = await routingReplay(
        { run, lang: "en", level, team: "GLM-4.5-AirX+GLM-5.2", single: "Qwen3.8-Max" },
        "zh",
      );
      assert.ok(replay);
      assert.equal(replay.tasks.length, 20);
      assert.equal(replay.query.lang, "en");
      assert.equal(replay.query.level, level);
      assert.equal(replay.turns[0].turn, turn);
      assert.equal(replay.turns[0].single?.calls?.[0].model, "Qwen3.8-Max");
      assert.equal(replay.turns[0].team?.calls?.[0].model, "GLM-4.5-AirX");
      assert.equal(replay.turns[0].team?.checkMs, null);
      assert.equal(replay.unit, run === "adaptive" ? "usd" : "none");
      assert.equal(replay.turns[0].team?.cost === null, run === "graded");
      assert.equal(replay.turns[0].team?.fallbackCost === null, run === "graded");
    }
  }
});

test("Frontier 100 never includes a prompt, gold, answer or draft, even with mixed price coverage", async () => {
  const replay = await routingReplay(
    { run: "hidden", task: "H001", repeat: 1, single: "gpt-6.2-sol", team: "GLM-4.5-AirX+GLM-5.2" },
    "zh",
  );
  assert.ok(replay);
  assert.equal(replay.tasks.length, 50);
  assert.equal(replay.turns.length, 1);
  const [turn] = replay.turns;
  assert.equal(turn.turn, 10);
  assert.equal(turn.prompt, null);
  assert.equal(turn.gold, null);
  assert.equal(turn.history, undefined);
  for (const side of [turn.single, turn.team]) {
    assert.ok(side);
    assert.equal(side.answer, null);
    assert.equal(typeof side.pass, "boolean");
    assert.ok(side.calls?.every((c) => c.answer === null));
  }
  assert.equal(turn.team?.fallback, true);
  assert.equal(turn.team?.fallbackMs, 1279);
  assert.equal(turn.team?.cost, null);
  assert.equal(turn.team?.fallbackCost, null);
  assert.ok(turn.single!.cost! > 0);
  assert.equal(replay.unit, "usd");
});

test("Invalid or incompatible selections never silently switch question, arm, level or repeat", async () => {
  for (const selection of [
    { task: "missing" },
    { single: "hybrid" },
    { team: "GLM-5.2" },
    { task: "H004", lang: "en" },
    { task: "H004", level: "L1" },
    { repeat: 0 },
    { repeat: 4 },
  ] as const) {
    assert.equal(await routingReplay({ run: "hybrid", ...selection }, "zh"), null);
  }
  assert.equal(await routingReplay({ run: "hidden", level: "L1" }, "zh"), null);
});

test("Every published arm opens a paired replay in either language", async () => {
  for (const run of ["adaptive", "hybrid", "graded", "hidden"] as const) {
    for (const lang of ["en", "zh"] as const) {
      const replay = await routingReplay({ run, lang }, "zh");
      assert.ok(replay);
      assert.equal(replay.query.lang, lang);
      assert.equal(replay.tasks.length, run === "hidden" ? 50 : 60);
      assert.equal(replay.turns[0].team?.fallback, true);
      for (const { id } of replay.singles) {
        const row = await routingReplay({ run, lang, single: id }, "zh");
        assert.equal(row?.query.single, id);
        assert.ok(row?.turns[0].team);
      }
      for (const { id } of replay.teams) {
        const row = await routingReplay({ run, lang, team: id }, "zh");
        assert.equal(row?.query.team, id);
        assert.ok(row?.turns[0].single);
      }
    }
  }
});
