import { z } from "zod";
import { percentile } from "../paired-stats";
import { arms as openaiArms } from "./current";
import type {
  Arm,
  GradeRecord,
  GradeReport,
  GradeReports,
  GradeRow,
  Language,
} from "./graded-types";

const levels = ["L1", "L2", "L3"] as const;
const languages = ["en", "zh"] as const;
const repeats = 3;
const draws = 20_000;
const record = z.object({
  task: z.string().trim().min(1),
  lang: z.enum(languages),
  level: z.enum(levels),
  noSolution: z.boolean(),
  arm: z.string(),
  repeat: z.number().int().min(1).max(repeats),
  pass: z.boolean(),
  escalated: z.boolean(),
  ms: z.number().finite().nonnegative(),
  tokens: z.number().int().nonnegative(),
  truncated: z.boolean(),
});

type Task = Pick<GradeRecord, "lang" | "level" | "noSolution"> & {
  trials: GradeRecord[][];
  hits: number[];
};

function validateArms(arms: Arm[]) {
  const singles = arms.filter((a) => a.models.length === 1);
  const teams = arms.filter((a) => a.models.length === 2);
  const models = new Set(singles.map((a) => a.models[0]));
  const drafts = new Set(teams.map((a) => a.models[0]));
  const fallbacks = new Set(teams.map((a) => a.models[1]));
  if (
    arms.length !== 8 ||
    singles.length !== 4 ||
    teams.length !== 4 ||
    new Set(arms.map((a) => a.id)).size !== arms.length ||
    new Set(arms.map((a) => JSON.stringify(a.models))).size !== arms.length ||
    drafts.size !== 2 ||
    fallbacks.size !== 2 ||
    new Set([...drafts, ...fallbacks]).size !== 4 ||
    arms.some(
      (a) => !a.id.trim() || !a.name.trim() || a.models.some((m) => !m.trim() || !models.has(m)),
    )
  )
    throw new Error("Expected four single models and their complete 2×2 team roster");
}

function panel(observations: GradeRecord[], arms: Arm[]) {
  if (observations.length !== 120 * arms.length * repeats)
    throw new Error("Incomplete Graded 120 panel");
  const indices = new Map(arms.map(({ id }, a) => [id, a]));
  const tasks = new Map<string, Task>();
  for (const raw of observations) {
    const trial = record.parse(raw);
    const { task, lang, level, noSolution, repeat } = trial;
    const a = indices.get(trial.arm);
    if (a === undefined) throw new Error("Unexpected arm");
    if ((trial.escalated && arms[a].models.length === 1) || (trial.truncated && trial.pass))
      throw new Error("Inconsistent decision status");
    let t = tasks.get(task);
    if (!t) {
      t = { lang, level, noSolution, trials: arms.map(() => []), hits: arms.map(() => 0) };
      tasks.set(task, t);
    }
    if (t.lang !== lang || t.level !== level || t.noSolution !== noSolution)
      throw new Error("Inconsistent task metadata");
    if (t.trials[a][repeat - 1]) throw new Error("Duplicate task, arm and repeat");
    t.trials[a][repeat - 1] = trial;
    if (trial.pass) t.hits[a]++;
  }

  // With bounded slots and no duplicates, these counts imply a complete panel.
  if (tasks.size !== 120) throw new Error("Expected 120 distinct tasks");
  const ordered = [...tasks.keys()].sort().map((id) => tasks.get(id)!);
  let seed = 0x18c64;
  return levels.flatMap((level) =>
    languages.map((lang) => {
      const cell = ordered.filter((t) => t.level === level && t.lang === lang);
      if (cell.length !== 20 || cell.filter((t) => t.noSolution).length !== 2)
        throw new Error("Expected 20 tasks including two infeasible per level and language");
      // All arms, repeats and views share a draw. Each cell contributes its
      // original number of tasks even when aggregating languages or levels.
      const samples = arms.map(() => new Int16Array(draws));
      for (let i = 0; i < draws; i++) {
        for (let j = 0; j < cell.length; j++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const { hits } = cell[Math.floor((seed / 4294967296) * cell.length)];
          for (let a = 0; a < arms.length; a++) samples[a][i] += hits[a];
        }
      }
      return { lang, level, tasks: cell, samples };
    }),
  );
}

type Cells = ReturnType<typeof panel>;
const mean = (sum: number, n: number) =>
  (Math.sign(sum) * Math.round((Math.abs(sum) * 100) / n)) / 100 || 0;
const percent = (sum: number, n: number) => mean(100 * sum, n);

function interval(hits: Int16Array, n: number, baseline?: Int16Array): [number, number] {
  // Subtract unsorted counts from the same draw before taking percentiles.
  const sorted = (baseline ? hits.map((v, i) => v - baseline[i]) : hits.slice()).sort();
  const at = (p: number) => percent(sorted[Math.ceil(draws * p) - 1], n);
  return [at(0.025), at(0.975)];
}

function report(cells: Cells, arms: Arm[], scores: GradeRow["levels"][]): GradeReport {
  const tasks = cells.flatMap((cell) => cell.tasks);
  const n = tasks.length;
  const noSolution = tasks.filter((t) => t.noSolution).length;
  const count = n * repeats;
  const totals = arms.map(({ id, name, models }, a) => {
    const samples = new Int16Array(draws);
    for (const cell of cells) {
      const local = cell.samples[a];
      for (let i = 0; i < draws; i++) samples[i] += local[i];
    }
    const trials = tasks.flatMap((t) => t.trials[a]);
    return {
      id,
      name,
      models,
      a,
      samples,
      trials,
      hits: tasks.reduce((sum, t) => sum + t.hits[a], 0),
      ms: trials.reduce((sum, t) => sum + t.ms, 0),
      tokens: trials.reduce((sum, t) => sum + t.tokens, 0),
    };
  });
  const singles = totals.filter((r) => r.models.length === 1);
  const teams = totals.filter((r) => r.models.length === 2);
  const mixed = tasks.filter((t) => {
    const passes = singles.filter((r) => t.hits[r.a] >= 2).length;
    return passes > 0 && passes < singles.length;
  }).length;
  const rows: GradeRow[] = [];
  for (const board of [singles, teams]) {
    board.sort((a, b) => b.hits - a.hits);
    for (const r of board) {
      const { trials } = r;
      const correctNone = trials.filter((d) => d.noSolution && d.pass).length;
      const solo = singles.find((s) => s.models[0] === r.models[1]);
      rows.push({
        id: r.id,
        name: r.name,
        team: r.models.length === 2,
        rank: board.findIndex((other) => other.hits === r.hits) + 1,
        score: percent(r.hits, count),
        ci: interval(r.samples, count),
        feasibleScore: percent(r.hits - correctNone, (n - noSolution) * repeats),
        correctNone,
        mean: mean(r.ms, count),
        p95: percentile(
          trials.map((d) => d.ms).sort((a, b) => a - b),
          0.95,
        ),
        tokens: mean(r.tokens, count),
        escalation: percent(trials.filter((d) => d.escalated).length, count),
        truncated: trials.filter((d) => d.truncated).length,
        levels: scores[r.a],
        vsSolo: solo
          ? {
              id: solo.id,
              score: percent(r.hits - solo.hits, count),
              ci: interval(r.samples, count, solo.samples),
              mean: mean(r.ms - solo.ms, count),
              tokens: mean(r.tokens - solo.tokens, count),
            }
          : null,
      });
    }
  }
  return { n, noSolution, mixed, rows };
}

export function analyzeGraded(observations: GradeRecord[], arms: Arm[]): GradeReports {
  validateArms(arms);
  return summarize(observations, arms);
}

export function analyzeExpandedGraded(
  observations: GradeRecord[],
  original: Arm[],
  supplement: Arm[],
): GradeReports {
  // The balanced vendor comparison still requires the entire original crossover.
  validateArms(original);
  const arms = [...original, ...supplement];
  if (
    supplement.length !== openaiArms.length ||
    new Set(arms.map((a) => a.id)).size !== arms.length ||
    new Set(arms.map((a) => JSON.stringify(a.models))).size !== arms.length ||
    supplement.some((a) => {
      const registered = openaiArms.find((r) => r.id === a.id);
      return (
        !a.name.trim() ||
        !registered ||
        registered.models.length !== a.models.length ||
        registered.models.some((m, i) => m !== a.models[i])
      );
    })
  )
    throw new Error("Expected the complete Graded OpenAI roster");
  return summarize(observations, arms);
}

function summarize(observations: GradeRecord[], arms: Arm[]): GradeReports {
  const cells = panel(observations, arms);
  function byLanguage(lang: Language | "all") {
    const selected = cells.filter((c) => lang === "all" || c.lang === lang);
    const group = (level: Task["level"]) => selected.filter((c) => c.level === level);
    const scores = arms.map((_, a) => {
      const score = (level: Task["level"]) => {
        const tasks = group(level).flatMap((c) => c.tasks);
        return percent(
          tasks.reduce((sum, t) => sum + t.hits[a], 0),
          tasks.length * repeats,
        );
      };
      return { L1: score("L1"), L2: score("L2"), L3: score("L3") };
    });
    return {
      all: report(selected, arms, scores),
      L1: report(group("L1"), arms, scores),
      L2: report(group("L2"), arms, scores),
      L3: report(group("L3"), arms, scores),
    };
  }
  return { all: byLanguage("all"), en: byLanguage("en"), zh: byLanguage("zh") };
}
