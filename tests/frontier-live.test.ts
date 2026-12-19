import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { frontierReport } from "../scripts/report-frontier";
import { prices } from "../src/lib/suite/current";
import { readFrontier, type FrontierFile } from "../src/lib/suite/current-record";
import { frontierGap } from "../src/lib/suite/frontier-gap";
import { frontierWeights } from "../src/lib/suite/leaderboard";
import { goldRow, inputRow } from "../src/lib/suite/protocol";

for (const locale of ["zh", "en"] as const) {
  test(
    "published Frontier prompts, references, calls, gaps and billing agree · " + locale,
    async () => {
      const base = "public/benchmark/frontier-";
      const file: FrontierFile = JSON.parse(await readFile(base + locale + ".json", "utf8"));
      const runs = await readFrontier(file, locale);
      const report = await frontierReport(file, locale);
      const probes = runs[0].pairs.map((p) => p.probe);
      for (const [name, rows] of [
        ["inputs", probes.map((p) => inputRow(p, locale))],
        ["gold", probes.map(goldRow)],
      ] as const) {
        assert.equal(
          await readFile(base + name + "-" + locale + ".jsonl", "utf8"),
          rows.map((x) => JSON.stringify(x)).join("\n") + "\n",
        );
      }
      const find = (id: string) => runs.find((r) => r.live.id === id)!;
      for (const board of [report.singles, report.teams]) {
        const { id, reference, raw, weightedTasks } = board.topTwo;
        const gap = frontierGap(find(id).pairs, find(reference).pairs, frontierWeights);
        assert.deepEqual(gap.interval, weightedTasks.paired95Points);
        assert.equal(gap.splits.length, raw.split);
        assert.equal(gap.wins, raw.wins);
        for (const row of board.results) {
          const { pairs, live } = find(row.id);
          const recorded = file.runs.find((r) => r.id === row.id)!;
          const calls = recorded.rows.flatMap((d) => d.calls);
          assert.equal(row.decisions, 128);
          assert.equal(
            row.rawPasses + Object.values(row.failures).reduce((sum, x) => sum + x, 0),
            128,
          );
          assert.equal(row.calls, calls.length);
          assert.equal(live.calls, calls.length / 128);
          assert.equal(row.truncatedFinals, live.truncated);
          assert.equal(row.truncatedFinals, row.failures.truncated);
          const dollars = calls.reduce(
            (sum, c) =>
              sum +
              (prices[c.model].input * c.inputTokens + prices[c.model].output * c.outputTokens) /
                1e6,
            0,
          );
          assert.ok(Math.abs((dollars * 1000) / 128 - live.cost) < 1e-9);
          assert.ok(Math.abs(live.cost - row.usdPerThousand) < 1e-9);
          const times = recorded.rows.map((d) => d.ms).sort((a, b) => a - b);
          assert.equal(row.p95Ms, times[121]);
          assert.equal(row.meanMs, times.reduce((a, b) => a + b) / 128);
          const pass = (i: number) => pairs[i].large.pass;
          let points = 0;
          for (let i = 0; i < 128; i += 4)
            points +=
              20 * Number(pass(i)) +
              30 * Number(pass(i + 1)) +
              50 * Number(pass(i + 2) && pass(i + 3));
          assert.equal(row.points, points / 32);
          if (live.kind === "team") {
            const luna = new Map(
              file.runs
                .find((r) => r.id === live.models[0])!
                .rows.map((r) => [r.id, r.calls[0].ms]),
            );
            assert.ok(recorded.rows.some((r) => r.calls[0].ms !== luna.get(r.id)));
            assert.ok(row.escalations >= 96);
          }
        }
      }
    },
  );
}
