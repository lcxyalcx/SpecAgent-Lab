import { createHash } from "node:crypto";
import { pairedInterval } from "@/lib/paired-stats";
import type { BenchmarkRunRow } from "./runner";

export const arms = ["baseline", "previous", "capability"] as const;
type Arm = typeof arms[number];
export const labels = ["A", "B", "C"] as const;
export type BlindTask = Record<Arm, ReturnType<typeof visibleAnswers>>;

export function visibleAnswers(row: BenchmarkRunRow) {
  return {
    answers: row.turnTraces.map(t => t.assistantResponse),
    tools: row.toolCalls.filter(t => !t.rejectedCandidate).map(t => ({
      turn: t.turnNumber, name: t.toolName, input: t.input, output: t.output,
    })),
  };
}

// Assign labels before seeing the scores. Rotate every task for the second
// reviewer, so no workflow gets the same position in both packets.
export function reviewOrder(id: string, reviewer: 0 | 1) {
  const seed = createHash("sha256").update(id).digest();
  const variants = ["012", "021", "102", "120", "201", "210"];
  const order = variants[seed[0] % variants.length];
  return labels.map((_, i) => arms[Number(order[(i + reviewer) % 3])]);
}

export function blindAnswers(task: BlindTask, order: Arm[]) {
  return Object.fromEntries(order.map((arm, i) => {
    const first = order.findIndex(a => JSON.stringify(task[a]) === JSON.stringify(task[arm]));
    return [labels[i], first < i ? "与" + labels[first] + "完全相同" : task[arm]];
  }));
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: number[]) => sum(xs) / xs.length;

export function scoreBlindReview(
  tasks: { id: string; answers: BlindTask }[],
  ballots: string[][],
) {
  if (!tasks.length || ballots.length !== 2 || ballots.some(b => b.length !== tasks.length)) {
    throw new Error("Two complete ballots are required.");
  }
  const grades = tasks.map(({ id, answers }, i) => {
    const reviews = ballots.map((rows, reviewer) => {
      const order = reviewOrder(id, reviewer as 0 | 1);
      const groups = rows[i].trim().split(/\s+/);
      if (groups.length !== 3 || groups.some(s => !/^[012]{7}$/.test(s))) {
        throw new Error("Expected five dimensions and two checkpoints for A, B and C in " + id);
      }
      for (const [j, arm] of order.entries()) {
        const same = order.findIndex(a => JSON.stringify(answers[a]) === JSON.stringify(answers[arm]));
        if (groups[same] !== groups[j]) throw new Error("Inconsistent ratings for identical evidence in " + id);
      }
      return { order, scores: Object.fromEntries(order.map((a, k) => [a, Array.from(groups[k], Number)])) };
    });
    const points = Object.fromEntries(arms.map(a => [a, mean(reviews.map(r => sum(r.scores[a].slice(0, 5))))]));
    return { id, reviews, points };
  });
  const summary = Object.fromEntries(arms.map(arm => {
    const checkpoints = grades.flatMap(g => [5, 6].map(k => g.reviews.map(r => r.scores[arm][k])));
    return [arm, {
      mean: mean(grades.map(g => g.points[arm])),
      reviewerTotals: [0, 1].map(j => sum(grades.map(g => sum(g.reviews[j].scores[arm].slice(0, 5))))),
      checkpoints: checkpoints.length, fullByBoth: checkpoints.filter(p => p.every(v => v === 2)).length,
      partialOrBetterByBoth: checkpoints.filter(p => p.every(v => v > 0)).length,
      checkpointMean: mean(checkpoints.flat()),
    }];
  }));
  const deltas = Object.fromEntries(arms.slice(0, 2).map(arm => {
    const diffs = grades.map(g => g.points.capability - g.points[arm]);
    return [arm, { mean: mean(diffs), interval: diffs.length > 1 ? pairedInterval(diffs) : null,
      better: diffs.filter(d => d > 0).length, worse: diffs.filter(d => d < 0).length }];
  }));
  return { grades, summary, deltas };
}
