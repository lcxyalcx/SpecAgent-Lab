import { z } from "zod";
import { percentile } from "../paired-stats";
import { arms, labelFor } from "./current";

const groups = ["budget", "priority", "capacity", "store", "rollback"] as const;
const sizes = [625, 1024] as const;
const observation = z.object({
  task: z.string().trim().min(1),
  lang: z.enum(["zh", "en"]),
  group: z.enum(groups),
  size: z.union([z.literal(625), z.literal(1024)]),
  arm: z.string(),
  repeat: z.number().int().positive(),
  pass: z.boolean(),
  ms: z.number().finite().nonnegative(),
  cost: z.number().finite().nonnegative(),
  escalated: z.boolean(),
  truncated: z.boolean(),
});
export type Observation = z.infer<typeof observation>;

type Interval = [number, number];
type Slice = { name: string; score: number; n: number };
export type Row = {
  id: string;
  name: string;
  team: boolean;
  rank: number;
  score: number;
  ci: Interval;
  rounds: number[];
  stable: number;
  variable: number;
  groups: Slice[];
  sizes: Slice[];
  cost: number; // USD per 1,000 decisions, including discarded drafts
  mean: number;
  p95: number;
  escalation: number;
  truncated: number;
};
export type Pair = {
  a: string;
  b: string;
  gap: number;
  ci: Interval;
  adjusted: Interval;
  wins: number;
  losses: number;
  ties: number;
  // Sensitivity checks. Neither changes the scores or the primary interval.
  omitGroup: Slice[];
  permutationP: number;
  adjustedP: number;
};
export type Report = { n: number; rows: Row[]; pairs: Pair[] };

type Task = Pick<Observation, "lang" | "group" | "size"> & {
  trials: Observation[][]; // arm × repeat
  correct: number[]; // count per arm, kept intact when resampling
};

function stratify(observations: Observation[], repeats: number) {
  if (repeats !== 2 && repeats !== 3) throw new Error("Expected two or three repeats");
  if (observations.length !== 100 * arms.length * repeats)
    throw new Error("Incomplete Frontier 100 panel");

  const tasks = new Map<string, Task>();
  for (const raw of observations) {
    const trial = observation.parse(raw);
    const { task, lang, group, size, repeat } = trial;
    const a = arms.findIndex((arm) => arm.id === trial.arm);
    if (a < 0 || repeat > repeats) throw new Error("Unexpected arm or repeat");
    if ((trial.escalated && arms[a].models.length === 1) || (trial.truncated && trial.pass))
      throw new Error("Inconsistent decision status");
    let t = tasks.get(task);
    if (!t) {
      t = { lang, group, size, trials: arms.map(() => []), correct: arms.map(() => 0) };
      tasks.set(task, t);
    }
    if (t.lang !== lang || t.group !== group || t.size !== size)
      throw new Error("Inconsistent task metadata");
    if (t.trials[a][repeat - 1]) throw new Error("Duplicate task, arm and repeat");
    t.trials[a][repeat - 1] = trial;
    if (trial.pass) t.correct[a]++;
  }

  // With fixed panel length and unique in-range cells, 100 task IDs imply
  // complete coverage. Canonical order keeps draws independent of request order.
  if (tasks.size !== 100) throw new Error("Expected 100 distinct tasks");
  const ordered = [...tasks.keys()].sort().map((id) => tasks.get(id)!);
  const strata = (lang: Observation["lang"]) =>
    groups.flatMap((group) =>
      sizes.map((size) => {
        const subset = ordered.filter(
          (t) => t.lang === lang && t.group === group && t.size === size,
        );
        if (subset.length !== 5) throw new Error("Expected five tasks per stratum");
        return subset;
      }),
    );
  return { en: strata("en"), zh: strata("zh") };
}

const draws = 20_000;
function bootstrap(strata: Task[][]) {
  const samples = () => arms.map(() => new Int16Array(draws));
  const sums = { all: samples(), en: samples(), zh: samples() };
  let state = 0x18c64;
  for (const stratum of strata) {
    const local = sums[stratum[0].lang];
    for (let i = 0; i < draws; i++) {
      for (let j = 0; j < stratum.length; j++) {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        const { correct } = stratum[Math.floor((state / 4294967296) * stratum.length)];
        // Share each sampled task across every model, team and language view.
        for (let a = 0; a < arms.length; a++) {
          local[a][i] += correct[a];
          sums.all[a][i] += correct[a];
        }
      }
    }
  }
  return sums;
}

const points = (count: number, total: number) => Math.round((count * 10_000) / total) / 100;

// If the two labels are exchangeable within each task, exchanging a task's
// complete repeat vectors negates its hit-count difference. Convolution gives
// the two-sided tail over every such assignment without treating repeats as
// independent draws. The index is the sum assigned to the positive side.
export function swapTail(differences: number[]) {
  const observed = Math.abs(differences.reduce((s, d) => s + d, 0));
  if (observed === 0) return 1;
  const width = differences.reduce((s, d) => s + Math.abs(d), 0);
  const distribution = new Float64Array(width + 1);
  distribution[0] = 1;
  let end = 0;
  for (const d of differences) {
    const weight = Math.abs(d);
    if (!weight) continue;
    for (let i = end; i >= 0; i--) {
      distribution[i] /= 2;
      distribution[i + weight] += distribution[i];
    }
    end += weight;
  }
  return Math.min(
    1,
    distribution.reduce(
      (s, probability, i) => s + (Math.abs(2 * i - width) >= observed ? probability : 0),
      0,
    ),
  );
}

// Nearest-rank percentile endpoints. Keep integer counts until the final division.
function interval(sorted: Int16Array, total: number, comparisons = 1): Interval {
  const tail = 0.025 / comparisons;
  const at = (p: number) => points(sorted[Math.ceil(p * sorted.length) - 1], total);
  return [at(tail), at(1 - tail)];
}

function report(tasks: Task[], repeats: number, samples: Int16Array[]): Report {
  const n = tasks.length;
  const count = n * repeats;
  const hits = (a: number, subset: Task[]) => subset.reduce((sum, t) => sum + t.correct[a], 0);
  const totals = arms.map((_, a) => hits(a, tasks));
  const boards = [1, 2].map((length) =>
    arms
      .map((_, i) => i)
      .filter((i) => arms[i].models.length === length)
      .sort((a, b) => totals[b] - totals[a]),
  );
  const comparisons = boards.reduce((s, b) => s + (b.length * (b.length - 1)) / 2, 0);
  const rows: Row[] = [];
  const pairs: Pair[] = [];
  for (const board of boards) {
    for (const [i, a] of board.entries()) {
      const arm = arms[a];
      const decisions = tasks.flatMap((t) => t.trials[a]);
      const times = decisions.map((d) => d.ms).sort((x, y) => x - y);
      const slice = (name: string, subset: Task[]) => ({
        name,
        n: subset.length,
        score: points(hits(a, subset), subset.length * repeats),
      });
      rows.push({
        id: arm.id,
        name: arm.models.map(labelFor).join(" → "),
        team: arm.models.length === 2,
        rank: board.findIndex((b) => totals[b] === totals[a]) + 1,
        score: points(totals[a], count),
        ci: interval(samples[a].slice().sort(), count),
        rounds: Array.from({ length: repeats }, (_, r) =>
          points(tasks.filter((t) => t.trials[a][r].pass).length, n),
        ),
        stable: points(tasks.filter((t) => t.correct[a] === repeats).length, n),
        variable: points(tasks.filter((t) => t.correct[a] > 0 && t.correct[a] < repeats).length, n),
        groups: groups.map((g) =>
          slice(
            g,
            tasks.filter((t) => t.group === g),
          ),
        ),
        sizes: sizes.map((s) =>
          slice(
            String(s),
            tasks.filter((t) => t.size === s),
          ),
        ),
        cost: Number(((decisions.reduce((s, d) => s + d.cost, 0) * 1000) / count).toFixed(6)),
        mean: Number((times.reduce((s, ms) => s + ms, 0) / count).toFixed(3)),
        p95: Number(percentile(times, 0.95).toFixed(3)),
        escalation: points(decisions.filter((d) => d.escalated).length, count),
        truncated: decisions.filter((d) => d.truncated).length,
      });

      for (const b of board.slice(i + 1)) {
        const wins = tasks.filter((t) => t.correct[a] > t.correct[b]).length;
        const losses = tasks.filter((t) => t.correct[a] < t.correct[b]).length;
        // Difference before sorting preserves pairing, even for a tie in total score.
        const deltas = samples[a].map((v, j) => v - samples[b][j]).sort();
        const permutationP = swapTail(tasks.map((t) => t.correct[a] - t.correct[b]));
        pairs.push({
          a: arm.id,
          b: arms[b].id,
          gap: points(totals[a] - totals[b], count),
          ci: interval(deltas, count),
          adjusted: interval(deltas, count, comparisons),
          wins,
          losses,
          ties: n - wins - losses,
          omitGroup: groups.map((name) => {
            const kept = tasks.filter((t) => t.group !== name);
            return {
              name,
              score: points(hits(a, kept) - hits(b, kept), kept.length * repeats),
              n: kept.length,
            };
          }),
          permutationP,
          adjustedP: Math.min(1, comparisons * permutationP),
        });
      }
    }
  }
  return { n, rows, pairs };
}

export function analyzeHidden(observations: Observation[], repeats: number) {
  const { en, zh } = stratify(observations, repeats);
  const samples = bootstrap([...en, ...zh]);
  return {
    all: report([...en, ...zh].flat(), repeats, samples.all),
    en: report(en.flat(), repeats, samples.en),
    zh: report(zh.flat(), repeats, samples.zh),
  };
}
