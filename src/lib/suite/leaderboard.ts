import { percentile } from "../paired-stats";
import { completeCore, contrastScores, passRate, sides, type Side } from "./analysis";
import { prices } from "./current";
import {
  readChallenge,
  readCurrent,
  readFrontier,
  type ChallengeFile,
  type CurrentFile,
  type FrontierFile,
  type LiveSummary,
} from "./current-record";
import { pinnedModels } from "./inference";
import { readRun } from "./record";
import type { Pair, SuiteRun } from "./types";

export type WeightPreset = "standard" | "challenge" | "core";
export type ScoreWeights = { overall: number; advanced: number; paired: number };
export const weights: Record<WeightPreset, ScoreWeights> = {
  standard: { overall: 0.2, advanced: 0.5, paired: 0.3 },
  challenge: { overall: 0, advanced: 0.6, paired: 0.4 },
  core: { overall: 1, advanced: 0, paired: 0 },
};
/** Frontier uses the three controls for T4, T7 and the final pair, respectively. */
export const frontierWeights: ScoreWeights = { overall: 0.2, advanced: 0.3, paired: 0.5 };
type FrontierMetric = "t4" | "t7" | "paired" | "t10" | "contrast" | "raw";
type FrontierSummary = Record<FrontierMetric, number> & {
  t4Categories: Record<string, number>;
  t7Categories: Record<string, number>;
  pairedCategories: Record<string, number>;
};

type Measurements = {
  latency: number;
  p95: number;
  usage: Pick<LiveSummary, "calls" | "escalation" | "truncated" | "cost">;
};

type WeightedSummary = {
  file: string;
  createdAt: string;
  advanced: number;
  paired: number;
  advancedCategories: Record<string, number>;
  pairedCategories: Record<string, number>;
  coreCategories: Record<string, number>;
  categoryTasks: Record<string, number>;
  measurements: Record<WeightPreset, Measurements>;
};

/** Rates are fractions, scores are points out of 100, times are milliseconds per decision. */
export type LeaderRow = {
  model: string;
  file: string;
  createdAt: string;
  size: string;
  live?: LiveSummary;
  weighted?: WeightedSummary;
  cohort?: "frontier";
  frontier?: FrontierSummary;
  score?: number;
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
export type RankMetric =
  NumericColumn | LiveMetric | FrontierMetric | "score" | "advanced" | `category:${string}`;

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

type Decisions = CurrentFile["runs"][number]["rows"];

/** Pool wall times before taking the percentile. A replaced draft still incurs its full cost. */
function measure(decisions: Decisions): Measurements {
  const times = decisions.map((r) => r.ms).sort((a, b) => a - b);
  const count = decisions.length;
  let calls = 0;
  let truncated = 0;
  const usage = new Map<keyof typeof prices, { input: number; output: number }>();
  for (const row of decisions) {
    if (row.calls.at(-1)!.finish === "length") truncated++;
    for (const call of row.calls) {
      calls++;
      const tokens = usage.get(call.model) ?? { input: 0, output: 0 };
      tokens.input += call.inputTokens;
      tokens.output += call.outputTokens;
      usage.set(call.model, tokens);
    }
  }
  let cost = 0;
  for (const [model, tokens] of usage) {
    cost += tokens.input * prices[model].input + tokens.output * prices[model].output;
  }
  return {
    latency: times.reduce((sum, ms) => sum + ms, 0) / count,
    p95: percentile(times, 0.95),
    usage: {
      calls: calls / count,
      escalation: (calls - count) / count,
      truncated,
      cost: cost / (1000 * count),
    },
  };
}

function challengeRates(pairs: Pair[]) {
  const advanced = pairs.filter(
    ({ probe }) => probe.variant === "main" && [3, 5, 8].includes(probe.turn),
  );
  const { both, count, unmatched } = contrastScores(pairs, "large");
  if (!count || unmatched || advanced.length !== count * 3 || pairs.length !== count * 5) {
    throw new Error("Incomplete Challenge tasks");
  }
  return { advanced: passRate(advanced, "large")!, paired: both / count, count };
}

export async function buildCurrentLeaderboard(
  raw: unknown,
  locale: SuiteRun["locale"],
  challengeRaw?: unknown,
): Promise<LeaderRow[]> {
  const runs = await readCurrent(raw, locale);
  const challenges =
    challengeRaw === undefined ? undefined : await readChallenge(challengeRaw, locale);
  return runs.map(({ pairs, live, createdAt }) => {
    const row: LeaderRow = {
      model: live.id,
      size: live.id,
      file: `current-${locale}.json`,
      createdAt,
      live,
      ...scores(pairs, "large"),
    };
    if (!challenges) return row;
    const extra = challenges.find((r) => r.live.id === live.id);
    if (!extra) throw new Error("Missing Challenge recording for " + live.id);
    const { advanced, paired } = challengeRates(extra.pairs);
    // The readers above validate every decision. Match by ID even when files are reordered.
    const main = new Set(pairs.filter((p) => p.probe.variant === "main").map((p) => p.probe.id));
    const core = (raw as CurrentFile).runs
      .find((r) => r.id === live.id)!
      .rows.filter((r) => main.has(r.id));
    const challenge = (challengeRaw as ChallengeFile).runs.find((r) => r.id === live.id)!.rows;
    const { calls, cost, escalation, truncated } = live;
    const weighted: WeightedSummary = {
      file: `challenge-${locale}.json`,
      createdAt: extra.createdAt,
      advanced,
      paired,
      coreCategories: row.categories,
      advancedCategories: {},
      pairedCategories: {},
      categoryTasks: {},
      measurements: {
        core: { latency: row.latency, p95: row.p95, usage: { calls, cost, escalation, truncated } },
        challenge: measure(challenge),
        standard: measure([...core, ...challenge]),
      },
    };
    for (const name of Object.keys(row.categories)) {
      const rates = challengeRates(extra.pairs.filter((p) => p.probe.target.category === name));
      weighted.advancedCategories[name] = rates.advanced;
      weighted.pairedCategories[name] = rates.paired;
      weighted.categoryTasks[name] = rates.count;
    }
    return { ...row, weighted };
  });
}

function percent(fraction: number) {
  const rounded = Math.round(fraction * 100);
  return rounded / 100 === fraction ? rounded : fraction * 100;
}

function frontierRates(pairs: Pair[], expected: number): Record<FrontierMetric, number> {
  const end = contrastScores(pairs, "large");
  if (end.count !== expected || end.unmatched || pairs.length !== expected * 4) {
    throw new Error("Incomplete Frontier task set");
  }
  const rate = (turn: number, variant: "main" | "contrast" = "main") => {
    const part = pairs.filter(({ probe }) => probe.turn === turn && probe.variant === variant);
    if (part.length !== expected) throw new Error("Incomplete Frontier turn");
    return passRate(part, "large")!;
  };
  return {
    t4: rate(4),
    t7: rate(7),
    t10: rate(10),
    contrast: rate(10, "contrast"),
    paired: end.both / end.count,
    raw: passRate(pairs, "large")!,
  };
}

export function frontierScore(w: ScoreWeights, t4: number, t7: number, paired: number) {
  return t4 * percent(w.overall) + t7 * percent(w.advanced) + paired * percent(w.paired);
}

function frontierScores(f: FrontierSummary, w: ScoreWeights) {
  const categories = Object.fromEntries(
    Object.keys(f.t4Categories).map((key) => [
      key,
      frontierScore(w, f.t4Categories[key], f.t7Categories[key], f.pairedCategories[key]) / 100,
    ]),
  );
  return { score: frontierScore(w, f.t4, f.t7, f.paired), categories };
}

/** The two T10 decisions form one scored outcome but each counts towards raw accuracy
 * and resource use. Neither the Core nor the Challenge suite participates. */
export async function buildFrontierLeaderboard(
  raw: unknown,
  locale: SuiteRun["locale"],
): Promise<LeaderRow[]> {
  const runs = await readFrontier(raw, locale);
  return runs.map(({ pairs, live, createdAt }) => {
    const decisions = (raw as FrontierFile).runs.find((r) => r.id === live.id)!.rows;
    const { latency, p95, usage } = measure(decisions);
    const frontier: FrontierSummary = {
      ...frontierRates(pairs, 32),
      t4Categories: {},
      t7Categories: {},
      pairedCategories: {},
    };
    const categories = new Set(pairs.map((p) => p.probe.target.category));
    if (categories.size !== 8) throw new Error("Expected eight Frontier categories");
    for (const key of categories) {
      const rates = frontierRates(
        pairs.filter((p) => p.probe.target.category === key),
        4,
      );
      frontier.t4Categories[key] = rates.t4;
      frontier.t7Categories[key] = rates.t7;
      frontier.pairedCategories[key] = rates.paired;
    }
    const { t4, t7, t10, contrast, paired } = frontier;
    return {
      cohort: "frontier",
      model: live.id,
      size: live.id,
      file: `frontier-${locale}.json`,
      createdAt,
      live: { ...live, ...usage },
      frontier,
      ...frontierScores(frontier, frontierWeights),
      overall: frontier.raw,
      early: t4,
      late: t7,
      joint: paired,
      solvable:
        passRate(
          pairs.filter((p) => p.probe.validSkus.length),
          "large",
        ) ?? 0,
      abstain:
        passRate(
          pairs.filter((p) => !p.probe.validSkus.length),
          "large",
        ) ?? 0,
      trajectory: [t4, t7, t10, contrast],
      latency,
      p95,
    };
  });
}

/** Each corpus contains the same number of tasks. Use a common denominator for
 * the 10 Core turns, 3 advanced turns and one joint outcome so ties survive sorting. */
export function weightedScore(w: ScoreWeights, rates: ScoreWeights, tasks = 30) {
  const core = Math.round(rates.overall * tasks * 10);
  const advanced = Math.round(rates.advanced * tasks * 3);
  const paired = Math.round(rates.paired * tasks);
  return (
    (core * 3 * percent(w.overall) +
      advanced * 10 * percent(w.advanced) +
      paired * 30 * percent(w.paired)) /
    (30 * tasks)
  );
}

export function applyWeights(
  rows: LeaderRow[],
  preset: WeightPreset | "frontier" | ScoreWeights,
): LeaderRow[] {
  const w =
    preset === "frontier" ? frontierWeights : typeof preset === "string" ? weights[preset] : preset;
  if (
    !w ||
    ![w.overall, w.advanced, w.paired].every((x) => Number.isFinite(x) && x >= 0 && x <= 1) ||
    Math.abs(w.overall + w.advanced + w.paired - 1) > 1e-10
  ) {
    throw new Error("Weights must be nonnegative fractions summing to one");
  }
  const scope = w.overall === 1 ? "core" : w.overall === 0 ? "challenge" : "standard";
  return rows.map((row) => {
    if (row.frontier) {
      const selected = typeof preset === "string" ? frontierWeights : w;
      return { ...row, ...frontierScores(row.frontier, selected) };
    }
    if (preset === "frontier") return row;
    if (!row.live || !row.weighted || (scope === "core" && row.score === undefined)) return row;
    const { weighted, live } = row;
    const { usage, latency, p95 } = weighted.measurements[scope];
    const next = { ...row, live: { ...live, ...usage }, latency, p95 };
    if (scope === "core") {
      delete next.score;
      next.categories = weighted.coreCategories;
      return next;
    }
    const { advanced, paired, coreCategories, advancedCategories, pairedCategories } = weighted;
    next.score = weightedScore(w, { overall: row.overall, advanced, paired });
    next.categories = Object.fromEntries(
      Object.entries(coreCategories).map(([key, overall]) => {
        const rates = { overall, advanced: advancedCategories[key], paired: pairedCategories[key] };
        return [key, weightedScore(w, rates, weighted.categoryTasks[key]) / 100];
      }),
    );
    return next;
  });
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
  let value: number | undefined;
  if (isLiveMetric(metric)) value = row.live?.[metric];
  else if (metric === "paired") value = row.frontier?.paired ?? row.weighted?.paired;
  else if (metric === "advanced") value = row.weighted?.advanced;
  else if (
    metric === "t4" ||
    metric === "t7" ||
    metric === "t10" ||
    metric === "contrast" ||
    metric === "raw"
  )
    value = row.frontier?.[metric];
  else if (metric.startsWith("category:")) value = row.categories[metric.slice("category:".length)];
  else value = row[metric as NumericColumn | "score"];
  if (value === undefined || !Number.isFinite(value)) {
    throw new Error("Unknown leaderboard metric: " + metric);
  }
  return value;
}

/** Competition ranking (1, 1, 3) uses unrounded measurements. Ties retain input order. */
export function rankRows(rows: readonly LeaderRow[], metric: RankMetric) {
  if (
    rows.some(
      (row) =>
        row.cohort !== rows[0].cohort ||
        (row.frontier && (row.file !== rows[0].file || row.createdAt !== rows[0].createdAt)),
    )
  ) {
    throw new Error("Rank each Frontier language and recording batch separately");
  }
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
