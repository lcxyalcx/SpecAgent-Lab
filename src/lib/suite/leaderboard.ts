import { percentile } from "../paired-stats";
import { completeCore, contrastScores, passRate, sides, type Side } from "./analysis";
import { readCurrent, type LiveSummary } from "./current-record";
import { pinnedModels } from "./inference";
import { readRun } from "./record";
import type { Pair, SuiteRun } from "./types";

/** All rates are fractions. Times refer to main-turn requests in milliseconds. */
export type LeaderRow = {
  model: string;
  file: string;
  createdAt: string;
  size: string;
  live?: LiveSummary;
  overall: number;
  early: number;
  late: number;
  joint: number;
  solvable: number;
  abstain: number;
  latency: number;
  p95: number;
  categories: Record<string, number>;
  trajectory: number[];
};

type NumericColumn = {
  [K in keyof LeaderRow]-?: LeaderRow[K] extends number ? K : never;
}[keyof LeaderRow];
type LiveMetric = "cost" | "calls" | "escalation";
export type RankMetric = NumericColumn | LiveMetric | `category:${string}`;

function scores(pairs: Pair[], side: Side) {
  const main = pairs.filter(({ probe }) => probe.variant === "main");
  const rate = (subset: Pair[]) => {
    const value = passRate(subset, side);
    if (value === null) throw new Error("Empty leaderboard slice");
    return value;
  };
  const contrasts = contrastScores(pairs, side);
  const times = main.map((pair) => pair[side].ms).sort((a, b) => a - b);
  const categories = new Set(main.map(({ probe }) => probe.target.category));
  return {
    overall: rate(main),
    early: rate(main.filter(({ probe }) => probe.turn <= 5)),
    late: rate(main.filter(({ probe }) => probe.turn > 5)),
    joint: contrasts.both / contrasts.count,
    solvable: rate(main.filter(({ probe }) => probe.validSkus.length > 0)),
    abstain: rate(main.filter(({ probe }) => !probe.validSkus.length)),
    latency: times.reduce((sum, ms) => sum + ms, 0) / times.length,
    p95: percentile(times, 0.95),
    categories: Object.fromEntries(
      [...categories].map((key) => [
        key,
        rate(main.filter(({ probe }) => probe.target.category === key)),
      ]),
    ),
    trajectory: Array.from({ length: 10 }, (_, i) =>
      rate(main.filter(({ probe }) => probe.turn === i + 1)),
    ),
  };
}

function summarize(run: SuiteRun, side: Side, size: string, file: string): LeaderRow {
  return {
    model: run.models[side],
    file,
    createdAt: run.createdAt,
    size,
    ...scores(run.pairs, side),
  };
}

export async function buildCurrentLeaderboard(
  raw: unknown,
  locale: SuiteRun["locale"],
): Promise<LeaderRow[]> {
  const runs = await readCurrent(raw, locale);
  return runs.map(({ pairs, live, createdAt }) => ({
    model: live.id,
    size: live.id,
    file: `current-${locale}.json`,
    createdAt,
    live,
    ...scores(pairs, "large"),
  }));
}

export async function buildLeaderboard(
  primary: unknown,
  medium: unknown,
  locale: SuiteRun["locale"],
  cloud?: unknown,
): Promise<LeaderRow[]> {
  // readRun verifies the protocol and dataset fingerprint, then regrades every answer.
  const sources = cloud === undefined ? [primary, medium] : [primary, medium, cloud];
  const runs = await Promise.all(sources.map(readRun));
  const [first, second, remote] = runs;
  for (const run of runs) {
    if (run.locale !== locale || run.datasetHash !== first.datasetHash) {
      throw new Error("Leaderboard runs must use the same language and dataset");
    }
    if (!completeCore(run.pairs)) throw new Error("Expected 330 complete pairs for each run");
    if (
      run.pairs.some((pair) =>
        sides.some((side) => {
          const r = pair[side];
          return r.issues.includes("runtime") || r.inputTokens === null || r.outputTokens === null;
        }),
      )
    ) {
      throw new Error("Leaderboard requires successful calls with complete measurements");
    }
  }
  if (
    first.models.small !== pinnedModels.small ||
    second.models.small !== "Qwen3-1.7B-Q8_0" ||
    first.models.large !== pinnedModels.large ||
    second.models.large !== pinnedModels.large ||
    (remote &&
      (remote.models.small !== "gpt-5.4-nano-2026-03-17" ||
        remote.models.large !== "gpt-5.4-mini-2026-03-17"))
  ) {
    throw new Error("Unexpected leaderboard model identity");
  }
  // The second run repeats the 4B control. Always use its original recording,
  // so that improvements or regressions in a repeat cannot affect its rank.
  const rows = [
    summarize(first, "small", "0.6B", `qwen-${locale}.json`),
    summarize(second, "small", "1.7B", `qwen-17-${locale}.json`),
    summarize(first, "large", "4B", `qwen-${locale}.json`),
  ];
  if (remote) {
    rows.push(
      summarize(remote, "small", "nano", `openai-${locale}.json`),
      summarize(remote, "large", "mini", `openai-${locale}.json`),
    );
  }
  return rows;
}

function isLiveMetric(metric: RankMetric): metric is LiveMetric {
  return metric === "cost" || metric === "calls" || metric === "escalation";
}

export function lowerIsBetter(metric: RankMetric) {
  return metric === "latency" || metric === "p95" || isLiveMetric(metric);
}

export function valueFor(row: LeaderRow, metric: RankMetric): number {
  const value = isLiveMetric(metric)
    ? row.live?.[metric]
    : metric.startsWith("category:")
      ? row.categories[metric.slice("category:".length)]
      : row[metric as NumericColumn];
  if (value === undefined || !Number.isFinite(value)) {
    throw new Error("Unknown leaderboard metric: " + metric);
  }
  return value;
}

/** Competition ranking (1, 1, 3) uses unrounded measurements. Ties retain input order. */
export function rankRows(rows: readonly LeaderRow[], metric: RankMetric) {
  if (rows.some((row) => row.live?.kind !== rows[0].live?.kind)) {
    throw new Error("Rank individual models, teams and historical recordings separately");
  }
  const direction = lowerIsBetter(metric) ? 1 : -1;
  const ordered = rows
    .map((row) => ({ row, value: valueFor(row, metric) }))
    .sort((a, b) => direction * (a.value - b.value));
  let rank = 0;
  return ordered.map(({ row, value }, index) => {
    if (!index || ordered[index - 1].value !== value) rank = index + 1;
    return { ...row, rank };
  });
}
