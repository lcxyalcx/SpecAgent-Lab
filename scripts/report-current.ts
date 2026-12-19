import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { pairedInterval } from "../src/lib/paired-stats";
import { prices } from "../src/lib/suite/current";
import { readCurrent, type CurrentFile } from "../src/lib/suite/current-record";
import { buildCurrentLeaderboard, rankRows } from "../src/lib/suite/leaderboard";

const { values } = parseArgs({
  options: {
    directory: { type: "string", default: "public/benchmark" },
    locale: { type: "string", default: "both" },
  },
});

async function summary(locale: "en" | "zh") {
  const file: CurrentFile = JSON.parse(
    await readFile(join(values.directory, "current-" + locale + ".json"), "utf8"),
  );
  const arms = await readCurrent(file, locale);
  const rows = await buildCurrentLeaderboard(file, locale);
  const calls = file.runs.flatMap((run) => run.rows.flatMap((row) => row.calls));
  const estimatedUSD = calls.reduce(
    (sum, c) =>
      sum + (prices[c.model].input * c.inputTokens + prices[c.model].output * c.outputTokens) / 1e6,
    0,
  );
  const rankings = (kind: "single" | "team") =>
    rankRows(
      rows.filter((r) => r.live?.kind === kind),
      "overall",
    ).map((r) => {
      const run = arms.find((a) => a.live.id === r.model)!;
      const main = run.pairs.filter((p) => p.probe.variant === "main");
      const result = {
        rank: r.rank,
        id: r.model,
        passes: Math.round(r.overall * 300),
        joint: Math.round(r.joint * 30),
        mainCalls: Math.round(run.live.calls * 300),
        truncated: run.live.truncated,
        meanMs: r.latency,
        p95Ms: r.p95,
        usdPerThousand: run.live.cost,
      };
      if (kind === "single") return result;
      const ref = arms.find((a) => a.live.id === run.live.models[1])!;
      const refRow = rows.find((row) => row.model === ref.live.id)!;
      const prior = new Map(ref.pairs.map((p) => [p.probe.id, p.large]));
      const tasks = new Map<string, number[]>();
      let fixes = 0,
        regressions = 0;
      for (const pair of main) {
        const dif = Number(pair.large.pass) - Number(prior.get(pair.probe.id)!.pass);
        fixes += Number(dif > 0);
        regressions += Number(dif < 0);
        const task = tasks.get(pair.probe.taskId) ?? [];
        task.push(dif);
        tasks.set(pair.probe.taskId, task);
      }
      const byTask = Array.from(tasks.values(), (ds) => ds.reduce((a, b) => a + b, 0) / ds.length);
      const ci = pairedInterval(byTask);
      return {
        ...result,
        baseline: ref.live.id,
        fixes,
        regressions,
        deltaPP: (r.overall - refRow.overall) * 100,
        paired95PP: ci.map((v) => v * 100),
        latencyDeltaPct: (r.latency / refRow.latency - 1) * 100,
        costDeltaPct: (r.live!.cost / ref.live.cost - 1) * 100,
      };
    });
  return {
    locale,
    createdAt: file.createdAt,
    protocol: file.protocolVersion,
    estimatedUSD,
    calls: calls.length,
    singles: rankings("single"),
    teams: rankings("team"),
  };
}

async function main() {
  if (!["en", "zh", "both"].includes(values.locale)) throw new Error("Expected en, zh or both");
  const output = [];
  for (const locale of ["zh", "en"] as const) {
    if (values.locale === locale || values.locale === "both") output.push(await summary(locale));
  }
  console.log(JSON.stringify(output, null, 2));
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
