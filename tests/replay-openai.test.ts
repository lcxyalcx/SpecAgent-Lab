import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fromBoard } from "../src/lib/replay/links";
import { resolveReplay } from "../src/lib/replay/resolve";
import { routingReplay } from "../src/lib/replay/routing";
import { prices, labelFor, type CurrentModel } from "../src/lib/suite/current";
import { extension } from "../scripts/hybrid/openai-plan";

type Log = {
  decisions: {
    arm: string;
    task: string;
    repeat: number;
    localMs: number;
    checkMs: number;
    calls: {
      model: CurrentModel;
      input: number;
      output: number;
      answer: string | null;
      ms: number;
      finish: string;
    }[];
  }[];
};

for (const run of ["hybrid", "graded", "adaptive"] as const) {
  test(
    run + " OpenAI leaderboard and recording agree for every repeat, including retry charges",
    async () => {
      const plan = extension(run);
      const path = "public/benchmark/" + run;
      const report = JSON.parse(readFileSync(path + "-expanded.json", "utf8"));
      const log: Log = JSON.parse(readFileSync(path + "-openai-observations.json", "utf8"));
      let total = 0,
        calls = 0;
      for (const arm of plan.arms) {
        if (!report.openai.arms.includes(arm.id)) continue;
        const team = arm.models.length > 1;
        const slot = team ? "team" : "single";
        for (const lang of ["zh", "en"] as const) {
          const url = new URL(
            fromBoard(
              run,
              new URLSearchParams({ tasks: lang, board: team ? "teams" : "single" }),
              arm.id,
            ),
            "https://example.org",
          );
          const selected = await resolveReplay(Object.fromEntries(url.searchParams), lang);
          assert.ok(selected);
          assert.equal(selected.query[slot], arm.id);
          assert.ok(
            selected.query.single.startsWith("gpt-") && /^(gpt-|luna)/.test(selected.query.team),
          );
          assert.equal(selected.query.lang, lang);
        }
        let ms = 0,
          cost = 0,
          hits = 0,
          escalations = 0;
        const decisions = log.decisions.filter((d) => d.arm === arm.id);
        assert.equal(decisions.length, 360);
        for (const d of decisions) {
          const replay = await routingReplay(
            { run, [slot]: arm.id, task: d.task, repeat: d.repeat },
            "en",
          );
          assert.ok(replay);
          assert.equal(replay.unit, "usd");
          const turn = replay.turns[0];
          const actual = turn[slot]!;
          const final = d.calls.at(-1)!;
          assert.equal(actual.answer, final.answer);
          assert.equal(actual.pass, final.finish === "stop" && final.answer === turn.gold);
          assert.equal(actual.checkMs, d.checkMs);
          assert.equal(
            actual.ms,
            d.calls.reduce((s, c) => s + c.ms, d.localMs),
          );
          assert.equal(actual.fallback, d.calls.length === 2);
          assert.equal(actual.fallbackMs, d.calls[1]?.ms ?? 0);
          const costs = d.calls.map((c, i) => {
            assert.equal(actual.calls![i].model, labelFor(c.model));
            const price = prices[c.model];
            return (c.input * price.input + c.output * price.output) / 1e6;
          });
          assert.equal(actual.fallbackCost, costs[1] ?? 0);
          assert.equal(
            actual.cost,
            costs.reduce((a, b) => a + b, 0),
          );
          cost += actual.cost!;
          ms += actual.ms!;
          calls += d.calls.length;
          hits += Number(actual.pass);
          escalations += Number(actual.fallback);
        }
        const row = report.reports.all.all.rows.find((r: { id: string }) => r.id === arm.id);
        assert.equal(row.score, +((100 * hits) / 360).toFixed(2));
        assert.ok(Math.abs(row.mean - ms / 360) <= 0.005001);
        if (run !== "graded") assert.equal(row.cost, +((1000 * cost) / 360).toFixed(6));
        assert.equal(row.escalation, +((100 * escalations) / 360).toFixed(2));
        total += cost;
      }
      assert.equal(report.openai.calls, calls);
      assert.equal(report.openai.totalUsd, +total.toFixed(9));
    },
  );
}

test("Cross-provider views disclose batch differences, unknown Graded prices stay unavailable", async () => {
  const data = await routingReplay(
    { run: "graded", single: "GLM-5.2", team: "luna+gpt-6.2-sol" },
    "zh",
  );
  assert.ok(data);
  assert.equal(data.turns[0].single!.cost, null);
  assert.ok(data.turns[0].team!.cost! > 0);
  assert.match(data.note!, /批次/);
});

test("Chinese replay labels distinguish input preparation from routing and the final verdict", async () => {
  const team = "luna-hybrid";
  const l2 = await routingReplay({ run: "hybrid", task: "H002", team, repeat: 1 }, "zh");
  assert.ok(l2);
  assert.match(l2.turns[0].single!.reason!, /逐轮要求/);
  assert.match(l2.turns[0].team!.reason!, /最终条件/);
  const l3 = await routingReplay({ run: "hybrid", task: "H004", team, repeat: 2 }, "zh");
  assert.ok(l3);
  assert.match(l3.turns[0].team!.reason!, /逐轮要求.*未通过.*复核/);
  assert.equal(l3.turns[0].team!.pass, true);

  const route = await routingReplay(
    { run: "adaptive", single: "gpt-6.2-sol-compact", team: "gpt-direct" },
    "zh",
  );
  assert.ok(route);
  assert.match(route.turns[0].single!.reason!, /最终条件/);
  assert.match(route.turns[0].team!.reason!, /逐轮要求/);
  for (const options of [route.singles, route.teams]) {
    for (const option of options.filter((o) => o.id.endsWith("-compact"))) {
      assert.match(option.label, /最终条件/);
      const full = options.find((o) => o.id + "-compact" === option.id);
      assert.match(full!.label, /逐轮要求/);
    }
  }
});
