import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { pairedInterval } from "../src/lib/paired-stats";
import { prices } from "../src/lib/suite/current";
import { readFrontier, type FrontierFile } from "../src/lib/suite/current-record";
import { frontierGap } from "../src/lib/suite/frontier-gap";
import {
  buildFrontierLeaderboard,
  frontierScore,
  frontierWeights,
  rankRows,
} from "../src/lib/suite/leaderboard";
import type { Pair } from "../src/lib/suite/types";

const steps = ["t4", "t7", "t10", "contrast"] as const;
type Outcome = { id: string; pass: boolean };

// One observable outcome per decision. Keep truncation separate from the
// formatting errors an empty or partial response may also trigger.
function failureCounts(pairs: Pair[]) {
  const counts = { truncated: 0, format: 0, falseRefusal: 0, infeasible: 0, suboptimal: 0 };
  for (const { large: final } of pairs) {
    if (final.pass) continue;
    if (final.issues.includes("truncated")) counts.truncated++;
    else if (final.choice === null) counts.format++;
    else if (final.choice === "NONE") counts.falseRefusal++;
    else if (final.issues.includes("suboptimal_choice")) counts.suboptimal++;
    else counts.infeasible++;
  }
  return counts;
}

function groupTasks(pairs: Pair[]) {
  const groups = new Map<string, Pair[]>();
  for (const pair of pairs) {
    const id = pair.probe.taskId;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(pair);
  }
  return [...groups.keys()].sort().map((id) => {
    const read = (turn: number, variant: "main" | "contrast" = "main") => {
      const { probe, large } = groups
        .get(id)!
        .find((r) => r.probe.turn === turn && r.probe.variant === variant)!;
      return { id: probe.id, pass: large.pass, answer: large.answer.trim() };
    };
    const t4 = read(4);
    const t7 = read(7);
    const t10 = read(10);
    const contrast = read(10, "contrast");
    const paired = { id, pass: t10.pass && contrast.pass };
    const points = frontierScore(frontierWeights, +t4.pass, +t7.pass, +paired.pass);
    return { id, t4, t7, t10, contrast, paired, points };
  });
}
type Task = ReturnType<typeof groupTasks>[number];

function summarizeDeltas(a: Task[], b: Task[]) {
  const deltas = a.map((task, i) => task.points - b[i].points);
  const winIds = a.filter((_, i) => deltas[i] > 0).map((task) => task.id);
  const lossIds = a.filter((_, i) => deltas[i] < 0).map((task) => task.id);
  return {
    wins: winIds.length,
    losses: lossIds.length,
    winIds,
    lossIds,
    ties: deltas.filter((v) => v === 0).length,
    deltaPoints: deltas.reduce((sum, v) => sum + v, 0) / deltas.length,
    paired95Points: pairedInterval(deltas),
  };
}

function compareTasks(a: Task[], b: Task[]) {
  // A row of the bootstrap is a whole task even for the 128-decision raw rate.
  const outcomes = (slice: (task: Task) => Outcome[]) => {
    const wins: string[] = [];
    const losses: string[] = [];
    let bothCorrect = 0;
    let bothWrong = 0;
    const deltas = a.map((task, i) => {
      const current = slice(task);
      const reference = slice(b[i]);
      let gap = 0;
      for (const [j, row] of current.entries()) {
        const prior = reference[j];
        if (row.id !== prior.id) throw new Error("Mismatched Frontier comparisons");
        if (row.pass !== prior.pass) (row.pass ? wins : losses).push(row.id);
        else if (row.pass) bothCorrect++;
        else bothWrong++;
        gap += +row.pass - +prior.pass;
      }
      return (gap * 100) / current.length;
    });
    const split = wins.length + losses.length;
    const total = split + bothCorrect + bothWrong;
    return {
      total,
      split,
      wins: wins.length,
      losses: losses.length,
      bothCorrect,
      bothWrong,
      winIds: wins,
      lossIds: losses,
      rate: (wins.length + bothCorrect) / total,
      referenceRate: (losses.length + bothCorrect) / total,
      deltaPP: ((wins.length - losses.length) * 100) / total,
      paired95PP: pairedInterval(deltas),
    };
  };
  return {
    weightedTasks: summarizeDeltas(a, b),
    t4: outcomes((t) => [t.t4]),
    t7: outcomes((t) => [t.t7]),
    paired: outcomes((t) => [t.paired]),
    t10: outcomes((t) => [t.t10]),
    contrast: outcomes((t) => [t.contrast]),
    raw: outcomes((t) => steps.map((key) => t[key])),
    differentAnswers: a.reduce(
      (n, t, i) => n + steps.filter((key) => t[key].answer !== b[i][key].answer).length,
      0,
    ),
  };
}

function usage(rows: FrontierFile["runs"][number]["rows"]) {
  const calls = rows.flatMap((r) => r.calls);
  return {
    decisions: rows.length,
    calls: calls.length,
    escalations: calls.length - rows.length,
    inputTokens: calls.reduce((sum, c) => sum + c.inputTokens, 0),
    outputTokens: calls.reduce((sum, c) => sum + c.outputTokens, 0),
    truncatedCalls: calls.filter((c) => c.finish === "length").length,
    truncatedFinals: rows.filter((r) => r.calls.at(-1)!.finish === "length").length,
    estimatedUSD: calls.reduce(
      (sum, c) =>
        sum +
        (prices[c.model].input * c.inputTokens + prices[c.model].output * c.outputTokens) / 1e6,
      0,
    ),
  };
}

export async function frontierReport(file: FrontierFile, locale: "en" | "zh") {
  const rows = await buildFrontierLeaderboard(file, locale);
  const runs = await readFrontier(file, locale);
  const tasks = new Map(runs.map((r) => [r.live.id, groupTasks(r.pairs)]));
  const pairs = new Map(runs.map((r) => [r.live.id, r.pairs]));
  const compare = (id: string, reference: string) => ({
    id,
    reference,
    ...compareTasks(tasks.get(id)!, tasks.get(reference)!),
    tiers: frontierGap(pairs.get(id)!, pairs.get(reference)!, frontierWeights).tiers,
  });
  const cohort = (kind: "single" | "team") => {
    const ranked = rankRows(
      rows.filter((r) => r.live?.kind === kind),
      "score",
    );
    const findModel = (model: string) => ranked.find((r) => r.live!.models.at(-1) === model)!.model;
    const results = ranked.map((row) => {
      const f = row.frontier!;
      const raw = file.runs.find((r) => r.id === row.model)!;
      return {
        id: row.model,
        rank: row.rank,
        points: row.score,
        t4Passes: f.t4 * 32,
        t7Passes: f.t7 * 32,
        jointPasses: f.paired * 32,
        t10Passes: f.t10 * 32,
        contrastPasses: f.contrast * 32,
        rawPasses: f.raw * 128,
        rawRate: f.raw,
        failures: failureCounts(pairs.get(row.model)!),
        meanMs: row.latency,
        p95Ms: row.p95,
        usdPerThousand: row.live!.cost,
        meanCalls: row.live!.calls,
        escalation: row.live!.escalation,
        ...usage(raw.rows),
      };
    });
    return {
      results,
      astraVsTerra: compare(findModel("gpt-6.3-astra"), findModel("gpt-6.1-terra")),
      topTwo: compare(ranked[0].model, ranked[1].model),
      versusSecondModel:
        kind === "team" ? ranked.map((r) => compare(r.model, r.live!.models[1])) : undefined,
    };
  };
  return {
    locale,
    createdAt: file.createdAt,
    dataset: file.datasetVersion,
    protocol: file.protocolVersion,
    maxTokens: file.maxTokens,
    weights: {
      t4: frontierWeights.overall,
      t7: frontierWeights.advanced,
      paired: frontierWeights.paired,
    },
    resamples: 2000,
    tasks: 32,
    collection: usage(file.runs.flatMap((r) => r.rows)),
    singles: cohort("single"),
    teams: cohort("team"),
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      directory: { type: "string", default: "public/benchmark" },
      locale: { type: "string", default: "both" },
    },
  });
  if (!["en", "zh", "both"].includes(values.locale)) throw new Error("Expected en, zh or both");
  const output = [];
  for (const locale of ["zh", "en"] as const) {
    if (values.locale !== "both" && values.locale !== locale) continue;
    const path = join(values.directory, `frontier-${locale}.json`);
    output.push(await frontierReport(JSON.parse(await readFile(path, "utf8")), locale));
  }
  console.log(JSON.stringify(output, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
