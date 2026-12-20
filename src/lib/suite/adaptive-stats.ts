import { z } from "zod";
import { percentile } from "../paired-stats";
import type {
  Contrast,
  RouteArm,
  RouteContrast,
  RouteRecord,
  RouteReport,
  RouteReports,
  RouteRow,
} from "./adaptive-types";
import type { Grade, Language } from "./graded-types";

const levels = ["L1", "L2", "L3"] as const;
const languages = ["en", "zh"] as const;
const repeats = 3;
const draws = 20_000;
const id = z.string().trim().min(1);
const quantity = z.number().finite().nonnegative();
const decision = z.object({
  task: id,
  level: z.enum(levels),
  lang: z.enum(languages),
  arm: id,
  repeat: z.number().int().min(1).max(repeats),
  pass: z.boolean(),
  ms: quantity,
  localMs: quantity,
  tokens: quantity.int(),
  cost: quantity,
  escalated: z.boolean(),
  first: id,
  truncated: z.boolean(),
  noSolution: z.boolean(),
});

type Task = Pick<RouteRecord, "lang" | "level" | "noSolution"> & { trials: RouteRecord[][] };
type Metrics<T> = { score: T; mean: T; tokens: T; cost: T };

function panel(records: RouteRecord[], arms: RouteArm[]) {
  const indices = new Map(arms.map((a, i) => [a.id, i]));
  if (!arms.length || indices.size !== arms.length) throw Error("Empty or duplicate roster");
  for (const arm of arms) {
    if (
      !arm.id.trim() ||
      !arm.name.trim() ||
      !["single", "v1", "direct", "v2"].includes(arm.kind) ||
      typeof arm.compact !== "boolean" ||
      !arm.models.length ||
      arm.models.some((m) => !m.trim()) ||
      new Set(arm.models).size !== arm.models.length ||
      (arm.kind === "single" && arm.models.length !== 1)
    )
      throw Error("Invalid route arm");
  }
  if (records.length !== 120 * arms.length * repeats) throw Error("Incomplete routing panel");
  const tasks = new Map<string, Task>();
  for (const raw of records) {
    const trial = decision.parse(raw);
    const { task, lang, level, noSolution, repeat } = trial;
    const a = indices.get(trial.arm);
    if (a === undefined) throw Error("Unexpected route arm");
    const { models, kind } = arms[a];
    if (
      !models.includes(trial.first) ||
      (trial.escalated && (kind === "single" || kind === "direct")) ||
      (trial.truncated && trial.pass) ||
      trial.localMs > trial.ms
    )
      throw Error("Inconsistent route outcome");
    let t = tasks.get(task);
    if (!t) {
      t = { lang, level, noSolution, trials: arms.map(() => []) };
      tasks.set(task, t);
    }
    if (t.lang !== lang || t.level !== level || t.noSolution !== noSolution)
      throw Error("Inconsistent task metadata");
    if (t.trials[a][repeat - 1]) throw Error("Duplicate routing decision");
    t.trials[a][repeat - 1] = trial;
  }
  // Exactly 120 tasks with unique, bounded arm × repeat slots imply a full panel.
  if (tasks.size !== 120) throw Error("Expected 120 distinct routing tasks");
  return [...tasks.keys()].sort().map((key) => tasks.get(key)!);
}

// Per-decision ms already includes local work, and cost is expressed per 1,000
// decisions. Keep unrounded sums until both arms of a contrast have been paired.
function totals(trials: RouteRecord[]): Metrics<number> {
  const sum = { score: 0, mean: 0, tokens: 0, cost: 0 };
  for (const t of trials) {
    sum.score += t.pass ? 100 : 0;
    sum.mean += t.ms;
    sum.tokens += t.tokens;
    sum.cost += t.cost;
  }
  return sum;
}

function emptyDraws(): Metrics<Float64Array> {
  return {
    score: new Float64Array(draws),
    mean: new Float64Array(draws),
    tokens: new Float64Array(draws),
    cost: new Float64Array(draws),
  };
}

function bootstrap(tasks: Task[], arms: RouteArm[]) {
  let seed = 0x18c64;
  return levels.flatMap((level) =>
    languages.map((lang) => {
      const cell = tasks.filter((t) => t.level === level && t.lang === lang);
      if (cell.length !== 20 || cell.filter((t) => t.noSolution).length !== 2)
        throw Error("Expected 20 tasks including two infeasible per level and language");
      const grouped = cell.map((t) => t.trials.map(totals));
      const samples = arms.map(emptyDraws);
      // Draw a whole task once for all arms and all four metrics together.
      for (let i = 0; i < draws; i++) {
        for (let j = 0; j < cell.length; j++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const d = grouped[Math.floor((seed / 4294967296) * grouped.length)];
          for (let a = 0; a < arms.length; a++) {
            const s = samples[a];
            s.score[i] += d[a].score;
            s.mean[i] += d[a].mean;
            s.tokens[i] += d[a].tokens;
            s.cost[i] += d[a].cost;
          }
        }
      }
      return { lang, level, tasks: cell, samples };
    }),
  );
}

type Cells = ReturnType<typeof bootstrap>;
type Metric = keyof Metrics<number>;

function pool(cells: Cells, a: number) {
  if (cells.length === 1) return cells[0].samples[a];
  const sum = emptyDraws();
  for (const cell of cells) {
    const s = cell.samples[a];
    for (let i = 0; i < draws; i++) {
      sum.score[i] += s.score[i];
      sum.mean[i] += s.mean[i];
      sum.tokens[i] += s.tokens[i];
      sum.cost[i] += s.cost[i];
    }
  }
  return sum;
}

function average(total: number, n: number, digits = 2) {
  const k = 10 ** digits;
  const rounded = (Math.sign(total) * Math.round((Math.abs(total) * k) / n)) / k;
  // Keep the direction of small effects, even below the usual display unit.
  return rounded || Number((total / n).toPrecision(3)) || 0;
}

function difference(a: number, b: number) {
  // Ignore floating-point noise from adding the same values in different orders.
  const diff = a - b;
  return Math.abs(diff) <= 128 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b)) ? 0 : diff;
}

function interval(
  values: Float64Array,
  n: number,
  digits = 2,
  base?: Float64Array,
): [number, number] {
  // Sorting the original draw vectors would destroy pairing for later contrasts.
  const sorted = (base ? values.map((v, i) => difference(v, base[i])) : values.slice()).sort();
  const at = (p: number) => average(sorted[Math.ceil(draws * p) - 1], n, digits);
  return [at(0.025), at(0.975)];
}

function report(cells: Cells, arms: RouteArm[], levelsByArm: RouteRow["levels"][]): RouteReport {
  const tasks = cells.flatMap((c) => c.tasks);
  const n = tasks.length;
  const count = n * repeats;
  const results = arms.map((arm, a) => {
    const trials = tasks.flatMap((t) => t.trials[a]);
    return { a, arm, trials, total: totals(trials), samples: pool(cells, a) };
  });
  const rows: RouteRow[] = [];
  for (const team of [false, true]) {
    const board = results.filter((r) => (r.arm.kind !== "single") === team);
    board.sort((a, b) => b.total.score - a.total.score);
    for (const { a, arm, trials, total, samples } of board) {
      rows.push({
        ...arm,
        team,
        rank: board.findIndex((r) => r.total.score === total.score) + 1,
        score: average(total.score, count),
        ci: interval(samples.score, count),
        mean: average(total.mean, count),
        p95: percentile(
          trials.map((r) => r.ms).sort((x, y) => x - y),
          0.95,
        ),
        tokens: average(total.tokens, count),
        cost: average(total.cost, count, 6),
        escalation: average(100 * trials.filter((r) => r.escalated).length, count),
        localMs: average(
          trials.reduce((s, r) => s + r.localMs, 0),
          count,
          4,
        ),
        truncated: trials.filter((r) => r.truncated).length,
        first: Object.fromEntries(
          arm.models.map((m) => [m, trials.filter((r) => r.first === m).length]),
        ),
        levels: levelsByArm[a],
      });
    }
  }
  const pairs: RouteContrast[] = [];
  for (const a of results.filter((r) => r.arm.kind === "v2")) {
    for (const b of results) {
      if (a === b) continue;
      const contrast = (key: Metric, digits = 2): Contrast => ({
        gap: average(difference(a.total[key], b.total[key]), count, digits),
        ci: interval(a.samples[key], count, digits, b.samples[key]),
      });
      pairs.push({
        a: a.arm.id,
        b: b.arm.id,
        score: contrast("score"),
        mean: contrast("mean"),
        tokens: contrast("tokens"),
        cost: contrast("cost", 6),
      });
    }
  }
  return { n, rows, pairs };
}

export function analyzeRoutes(records: RouteRecord[], arms: RouteArm[]): RouteReports {
  const cells = bootstrap(panel(records, arms), arms);
  function byLanguage(lang: Language | "all") {
    const selected = cells.filter((c) => lang === "all" || c.lang === lang);
    const group = (level: Grade) => selected.filter((c) => c.level === level);
    const levelsByArm = arms.map((_, a) => {
      const accuracy = (level: Grade) => {
        const trials = group(level).flatMap((c) => c.tasks.flatMap((t) => t.trials[a]));
        return average(totals(trials).score, trials.length);
      };
      return { L1: accuracy("L1"), L2: accuracy("L2"), L3: accuracy("L3") };
    });
    return {
      all: report(selected, arms, levelsByArm),
      L1: report(group("L1"), arms, levelsByArm),
      L2: report(group("L2"), arms, levelsByArm),
      L3: report(group("L3"), arms, levelsByArm),
    };
  }
  return { all: byLanguage("all"), en: byLanguage("en"), zh: byLanguage("zh") };
}
