import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { models, prices } from "../src/lib/suite/current";
import type { CurrentFile } from "../src/lib/suite/current-record";
import { getProbes } from "../src/lib/suite/dataset";
import { buildCurrentLeaderboard } from "../src/lib/suite/leaderboard";

for (const locale of ["en", "zh"] as const) {
  test(`published ${locale} boards match the recorded calls, metering and final answers`, async () => {
    const file = `current-${locale}.json`;
    const raw: CurrentFile = JSON.parse(await readFile("public/benchmark/" + file, "utf8"));
    const rows = await buildCurrentLeaderboard(raw, locale);
    const probes = new Map(getProbes(locale).map((p) => [p.id, p]));
    assert.equal(new Set(rows.map((r) => r.model)).size, 7);
    assert.equal(rows.filter((r) => r.live?.kind === "single").length, 4);
    assert.equal(rows.filter((r) => r.live?.kind === "team").length, 3);
    const luna = raw.runs.find((run) => run.id === models[0])!;
    const baseline = new Map(luna.rows.map((r) => [r.id, r.calls[0]]));

    for (const row of rows) {
      const run = raw.runs.find((run) => run.id === row.model)!;
      const live = row.live!;
      const team = live.kind === "team";
      assert.equal(row.file, file);
      assert.equal(row.createdAt, raw.createdAt);
      assert.deepEqual(live.models, run.models);
      assert.deepEqual(new Set(run.rows.map((r) => r.id)), new Set(probes.keys()));
      const main = run.rows.filter((r) => probes.get(r.id)!.variant === "main");
      assert.equal(main.length, 300);
      assert.equal(run.rows.length - main.length, 30);
      if (team) {
        // A live team's first step must have its own measurements.
        assert.ok(main.some((r) => r.calls[0].ms !== baseline.get(r.id)!.ms));
        assert.ok(main.some((r) => r.calls.length === 1));
        assert.ok(main.some((r) => r.calls.length === 2));
      }
      let usd = 0;
      let passes = 0;
      let truncated = 0;
      for (const turn of main) {
        const probe = probes.get(turn.id)!;
        const draft = turn.calls[0].answer.trim();
        const listed = probe.catalog.some((item) => item.sku === draft);
        const required = team && (probe.turn > 5 || !listed);
        assert.equal(turn.calls.length, required ? 2 : 1);
        for (const call of turn.calls) {
          assert.ok(call.ms > 0 && call.inputTokens > 0 && call.outputTokens >= 0);
          const rates = prices[call.model];
          usd += (call.inputTokens * rates.input + call.outputTokens * rates.output) / 1e6;
        }
        const last = turn.calls.at(-1)!;
        const valid = probe.validSkus.length ? probe.validSkus : ["NONE"];
        if (last.finish === "length") truncated++;
        else if (valid.includes(last.answer.trim())) passes++;
      }
      const escalations = main.filter((r) => r.calls.length === 2).length;
      const times = main.map((r) => r.ms).sort((a, b) => a - b);
      assert.equal(row.overall, passes / 300);
      assert.equal(row.latency, times.reduce((sum, ms) => sum + ms, 0) / 300);
      assert.equal(row.p95, times[284]);
      assert.equal(live.truncated, truncated);
      assert.equal(live.escalation, escalations / 300);
      assert.equal(live.calls, (300 + escalations) / 300);
      assert.ok(live.cost > 0);
      assert.ok(Math.abs(live.cost - usd * 1000 / 300) < 1e-9);
    }
  });
}
