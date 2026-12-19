import { z } from "zod";
import type { Observation } from "./hidden-analysis";

type GridRow = readonly [string, string];
/** Rows select the draft model, columns the fallback. The diagonal shares vendors. */
export type VendorGrid = readonly [GridRow, GridRow];
type Metrics<T = number> = { score: T; escalation: T; mean: T; tokens: T };
export type VendorReport<N extends number = 100 | 50> = {
  n: N;
  same: Metrics;
  cross: Metrics;
  delta: Metrics;
  ci: Metrics<[number, number]>;
  grid: VendorGrid;
};
export type VendorComparison = Record<"all" | "en" | "zh", VendorReport>;

const groups = ["budget", "priority", "capacity", "store", "rollback"] as const;
const selected = z.object({
  task: z.string().trim().min(1),
  lang: z.enum(["en", "zh"]),
  group: z.enum(groups),
  size: z.union([z.literal(625), z.literal(1024)]),
  repeat: z.number().int().min(1).max(3),
  pass: z.boolean(),
  escalated: z.boolean(),
  truncated: z.boolean(),
  ms: z.number().finite().nonnegative(),
  tokens: z.number().int().nonnegative(),
  cost: z.number().finite().nonnegative().nullable(),
});
type Trial = z.infer<typeof selected>;
type Totals = {
  same: Metrics;
  cross: Metrics;
  delta: Metrics;
};
type Task = Pick<Trial, "lang" | "group" | "size"> & Totals;

function metrics<T>(value: (key: keyof Metrics) => T): Metrics<T> {
  return {
    score: value("score"),
    escalation: value("escalation"),
    mean: value("mean"),
    tokens: value("tokens"),
  };
}

export function vendorArms(grid: VendorGrid) {
  const arms = grid.flat();
  if (
    grid.length !== 2 || grid.some((row) => row.length !== 2) ||
    arms.some((id) => typeof id !== "string" || !id.trim()) || new Set(arms).size !== 4
  ) throw new Error("Expected a 2×2 grid of distinct arm IDs");
  return arms;
}

/** Three successive repeats per arm, in row-major grid order. */
export function vendorTotals(slots: Pick<Trial, "pass" | "escalated" | "ms" | "tokens">[]): Totals {
  const same = metrics(() => 0);
  const cross = metrics(() => 0);
  for (let slot = 0; slot < 12; slot++) {
    const d = slots[slot];
    if (!d) throw new Error("Incomplete vendor comparison");
    const total = slot < 3 || slot >= 9 ? same : cross;
    total.score += d.pass ? 100 : 0;
    total.escalation += d.escalated ? 100 : 0;
    total.mean += d.ms;
    total.tokens += d.tokens;
  }
  return { same, cross, delta: metrics((k) => cross[k] - same[k]) };
}

function panel(observations: Observation[], grid: VendorGrid) {
  const arms = vendorArms(grid);
  const tasks = new Map<string, Trial[]>();
  for (const raw of observations) {
    const arm = arms.indexOf(raw.arm);
    if (arm < 0) continue;
    const trial = selected.parse(raw);
    if (trial.truncated && trial.pass) throw new Error("Truncated final answer cannot pass");
    const slots = tasks.get(trial.task) ?? [];
    const slot = arm * 3 + trial.repeat - 1;
    if (slots[slot]) throw new Error("Duplicate task, arm and repeat");
    slots[slot] = trial;
    tasks.set(trial.task, slots);
  }
  if (tasks.size !== 100) throw new Error("Expected 100 tasks in vendor comparison");

  // Each group has six decisions per task. Keep totals through resampling and
  // divide only once, after subtracting the unrounded matched totals.
  const ordered = [...tasks.keys()].sort().map((id): Task => {
    const slots = tasks.get(id)!;
    const totals = vendorTotals(slots);
    const { lang, group, size } = slots[0];
    if (slots.some((d) => d.lang !== lang || d.group !== group || d.size !== size))
      throw new Error("Inconsistent task metadata");
    return { lang, group, size, ...totals };
  });

  const strata = (lang: Trial["lang"]) =>
    groups.flatMap((group) =>
      [625, 1024].map((size) => {
        const cell = ordered.filter((t) => t.lang === lang && t.group === group && t.size === size);
        if (cell.length !== 5) throw new Error("Expected five tasks per stratum");
        return cell;
      }),
    );
  return { en: strata("en"), zh: strata("zh") };
}

const draws = 20_000;
type Samples = Metrics<Float64Array>;

/** All intervals describe cross minus same. Each draw keeps the twelve
 * decisions of every sampled task together across all four metrics. */
export function vendorComparison(observations: Observation[], grid: VendorGrid): VendorComparison {
  const { en, zh } = panel(observations, grid);
  return vendorReports(grid, en, zh, 100, 50);
}

/** Equal overall and language sample sizes denote the same task IDs, with
 * both language arrays ordered by ID. Replay the same draws for each copy. */
export function vendorReports<A extends number, L extends number>(
  grid: VendorGrid,
  en: Totals[][],
  zh: Totals[][],
  overallN: A,
  languageN: L,
) {
  if (en.flat().length !== languageN || zh.flat().length !== languageN)
    throw new Error("Invalid sample size");
  let state = 0x18c64;
  function sample(strata: Totals[][]) {
    const sums = metrics(() => new Float64Array(draws));
    for (const cell of strata) {
      for (let i = 0; i < draws; i++) {
        for (let j = 0; j < cell.length; j++) {
          state = (Math.imul(1664525, state) + 1013904223) >>> 0;
          const { delta } = cell[Math.floor((state / 4294967296) * cell.length)];
          sums.score[i] += delta.score;
          sums.escalation[i] += delta.escalation;
          sums.mean[i] += delta.mean;
          sums.tokens[i] += delta.tokens;
        }
      }
    }
    return sums;
  }

  function report<N extends number>(tasks: Totals[], samples: Samples, n: N): VendorReport<N> {
    const average = (sum: number) =>
      (Math.sign(sum) * Math.round((Math.abs(sum) * 100) / (6 * tasks.length))) / 100 || 0;
    const summarize = (group: "same" | "cross" | "delta") =>
      metrics((k) => average(tasks.reduce((s, t) => s + t[group][k], 0)));
    const ci = metrics<[number, number]>((k) => {
      const sorted = samples[k].sort();
      const at = (p: number) => average(sorted[Math.ceil(draws * p) - 1]);
      return [at(0.025), at(0.975)];
    });
    return { n, same: summarize("same"), cross: summarize("cross"), delta: summarize("delta"), ci, grid };
  }

  const enDraws = sample(en);
  if (Number(overallN) === languageN) state = 0x18c64;
  const zhDraws = sample(zh);
  const allDraws = metrics((k) => enDraws[k].map((v, i) => v + zhDraws[k][i]));
  return {
    all: report([...en, ...zh].flat(), allDraws, overallN),
    en: report(en.flat(), enDraws, languageN),
    zh: report(zh.flat(), zhDraws, languageN),
  };
}
