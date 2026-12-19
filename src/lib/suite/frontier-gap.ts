import { pairedInterval } from "../paired-stats";
import { frontierScore, type ScoreWeights } from "./leaderboard";
import type { Pair } from "./types";

// Align by decision ID. The unit of resampling is the original task, never the
// edited follow-up or an individual turn. Each pair contributes one outcome.
export function frontierGap(left: Pair[], right: Pair[], weights: ScoreWeights) {
  const byId = new Map(right.map((p) => [p.probe.id, p.large]));
  const tasks = new Map<string, { a: boolean[]; b: boolean[] }>();
  const rows = left.map(({ probe, large: a }) => {
    const b = byId.get(probe.id);
    if (!b || !byId.delete(probe.id)) throw new Error("Mismatched decisions");
    const j = probe.variant === "contrast" ? 3 : [4, 7, 10].indexOf(probe.turn);
    const task = tasks.get(probe.taskId) ?? { a: [], b: [] };
    if (j < 0 || task.a[j] !== undefined) throw new Error("Unexpected Frontier turn");
    task.a[j] = a.pass;
    task.b[j] = b.pass;
    tasks.set(probe.taskId, task);
    return { probe, a, b };
  });
  if (byId.size || tasks.size !== 32 || rows.length !== 128 || right.length !== 128)
    throw new Error("Incomplete Frontier results");
  const score = (p: boolean[]) => frontierScore(weights, +p[0], +p[1], Number(p[2] && p[3]));
  const deltas = [...tasks.keys()].sort().map((id) => {
    const task = tasks.get(id)!;
    return score(task.a) - score(task.b);
  });
  const splits = rows.filter((r) => r.a.pass !== r.b.pass);
  const wins = splits.filter((r) => r.a.pass).length;
  const sizes = [...new Set(rows.map((r) => r.probe.catalog.length))].sort((a, b) => a - b);
  return {
    interval: pairedInterval(deltas),
    splits,
    wins,
    tiers: sizes.map((size) => {
      const group = rows.filter((r) => r.probe.catalog.length === size);
      return {
        size,
        total: group.length,
        first: group.filter((r) => r.a.pass).length,
        second: group.filter((r) => r.b.pass).length,
        split: group.filter((r) => r.a.pass !== r.b.pass).length,
      };
    }),
  };
}
