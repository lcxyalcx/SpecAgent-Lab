import { pairedInterval, percentile } from "../paired-stats";
import type { Observation, Pair, Probe, SuiteRun } from "./types";

export type Side = keyof SuiteRun["models"];
export const sides = ["small", "large"] as const;

/** Relative token weights used for planning only. Missing usage must never look free. */
export function relativeCost(result: Observation, side: Side) {
  const { inputTokens, outputTokens } = result;
  if (inputTokens === null || outputTokens === null || inputTokens <= 0 || outputTokens < 0)
    return null;
  return (inputTokens + 4 * outputTokens) * (side === "small" ? 0.2 : 1);
}

function metered(result: Observation, side: Side) {
  return !result.issues.includes("runtime") && result.ms > 0 && relativeCost(result, side) !== null;
}

function groupTasks<T extends { probe: Probe }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = row.probe.taskId;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(row);
  }
  return groups;
}

/** The core release protocol fixes the denominator. Subset reruns are diagnostic only. */
export function completeCore(pairs: Pair[]) {
  if (pairs.length !== 330 || new Set(pairs.map((p) => p.probe.id)).size !== pairs.length)
    return false;
  const groups = groupTasks(pairs);
  return (
    groups.size === 30 &&
    [...groups.values()].every((group) => {
      const turns = new Set(
        group.filter((p) => p.probe.variant === "main").map((p) => p.probe.turn),
      );
      return (
        group.length === 11 &&
        Array.from({ length: 10 }, (_, i) => i + 1).every((n) => turns.has(n)) &&
        group.some((p) => p.probe.variant === "contrast" && p.probe.turn === 10)
      );
    })
  );
}

export function passRate(pairs: Pair[], side: Side) {
  return pairs.length ? pairs.filter((p) => p[side].pass).length / pairs.length : null;
}

function rate(n: number, total: number) {
  return { n, total, value: total ? n / total : null };
}

/** Keep direct checks separate from overlapping skill tags. A refusal cannot
 * satisfy a check that only applies when the model actually picked an item. */
export function checkRates(selected: Pair[], side: Side, history = selected) {
  const main = new Map(
    history
      .filter((p) => p.probe.variant === "main")
      .map(({ probe }) => [probe.taskId + "/" + probe.turn, probe]),
  );
  const completed = selected.filter(
    (p) => p.probe.variant === "main" && !p[side].issues.includes("runtime"),
  );
  const known = completed.filter((p) => p[side].choice !== null && p[side].choice !== "NONE");
  const unknown = completed.filter((p) => p[side].issues.includes("unknown_sku")).length;
  const refusals = completed.filter((p) => p[side].choice === "NONE");
  const solvable = completed.filter((p) => p.probe.validSkus.length > 0).length;
  const changed = completed.filter(({ probe }) => {
    const previous = main.get(probe.taskId + "/" + (probe.turn - 1));
    return (
      previous &&
      (previous.validSkus.length !== probe.validSkus.length ||
        previous.validSkus.some((sku) => !probe.validSkus.includes(sku)))
    );
  });
  return {
    format: rate(known.length + unknown + refusals.length, completed.length),
    catalog: rate(known.length, known.length + unknown),
    none: rate(refusals.length, completed.length),
    falseRefusal: rate(refusals.filter((p) => p.probe.validSkus.length > 0).length, solvable),
    falseAccept: rate(
      known.filter((p) => !p.probe.validSkus.length).length,
      completed.length - solvable,
    ),
    budget: rate(known.filter((p) => !p[side].issues.includes("over_budget")).length, known.length),
    tags: rate(known.filter((p) => !p[side].issues.includes("missing_tag")).length, known.length),
    stale: rate(
      changed.filter((p) => p[side].issues.includes("stale_constraint")).length,
      changed.length,
    ),
  };
}

export function contrastScores(pairs: Pair[], side: Side) {
  const summary = { both: 0, loss: 0, recovery: 0, neither: 0, unmatched: 0, count: 0 };
  for (const group of groupTasks(pairs).values()) {
    for (const { probe, [side]: variant } of group.filter((p) => p.probe.variant === "contrast")) {
      const anchor = group.find((p) => p.probe.variant === "main" && p.probe.turn === probe.turn);
      if (!anchor) {
        summary.unmatched++;
        continue;
      }
      summary.count++;
      if (anchor[side].pass) summary[variant.pass ? "both" : "loss"]++;
      else summary[variant.pass ? "recovery" : "neither"]++;
    }
  }
  return summary;
}

export type Point = { pass: number; latency: number; cost: number };
export function dominates(a: Point, b: Point) {
  return (
    a.pass >= b.pass &&
    a.latency <= b.latency &&
    a.cost <= b.cost &&
    (a.pass > b.pass || a.latency < b.latency || a.cost < b.cost)
  );
}

function mean(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Select an already measured call using only the number of prior user turns.
 * No outcome-dependent switch and no extra model invocation. */
export function frontier(pairs: Pair[]) {
  const main = pairs.filter((p) => p.probe.variant === "main");
  if (!main.length || !main.every((p) => sides.every((side) => metered(p[side], side)))) return [];
  const policies = [10, 7, 5, 3, 0].map((through) => {
    const rows = main.map((pair) => {
      const side = pair.probe.turn <= through ? "small" : "large";
      return { ...pair[side], cost: relativeCost(pair[side], side)! };
    });
    const durations = rows.map((r) => r.ms).sort((a, b) => a - b);
    return {
      through,
      pass: rows.filter((r) => r.pass).length / rows.length,
      latency: mean(durations),
      p95: percentile(durations, 0.95),
      cost: mean(rows.map((r) => r.cost)),
    };
  });
  return policies.map((p) => ({ ...p, efficient: !policies.some((other) => dominates(other, p)) }));
}

export type Change = "regression" | "fix" | "persistent" | "stable";
export type Difference = {
  probe: Probe;
  before: Observation;
  after: Observation;
  change: Change;
  newFalseAccept: boolean;
};

function compareRows(run: SuiteRun, side: Side, baseline: SuiteRun, ref: Side) {
  const reference = new Map(baseline.pairs.map((pair) => [pair.probe.id, pair]));
  const rows: Difference[] = [];
  for (const pair of run.pairs) {
    const prior = reference.get(pair.probe.id);
    if (!prior) continue;
    const before = prior[ref];
    const after = pair[side];
    rows.push({
      probe: pair.probe,
      before,
      after,
      change: before.pass
        ? after.pass
          ? "stable"
          : "regression"
        : after.pass
          ? "fix"
          : "persistent",
      newFalseAccept:
        !before.issues.includes("false_accept") && after.issues.includes("false_accept"),
    });
  }
  return rows;
}

function pairedSummary(main: Difference[], side: Side, ref: Side) {
  // The full run has ten main turns per task. Sorting makes the seeded
  // resamples invariant to row order in imported files.
  const tasks = [...groupTasks(main)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const summarize = (metric: (r: Observation, model: Side) => number) => {
    const before = mean(main.map((row) => metric(row.before, ref)));
    const after = mean(main.map((row) => metric(row.after, side)));
    const deltas = tasks.map(([, rows]) =>
      mean(rows.map((row) => metric(row.after, side) - metric(row.before, ref))),
    );
    return { before, after, delta: mean(deltas), ci: pairedInterval(deltas) };
  };
  const clean = main.every((r) => metered(r.before, ref) && metered(r.after, side));
  return {
    pass: summarize((r) => Number(r.pass)),
    latency: clean ? summarize((r) => r.ms) : null,
    cost: clean ? summarize((r, model) => relativeCost(r, model)!) : null,
  };
}

export function compareRuns(run: SuiteRun, side: Side, baseline: SuiteRun, ref: Side) {
  const mismatch = (["datasetVersion", "datasetHash", "protocolVersion", "locale"] as const).filter(
    (k) => !run[k] || run[k] !== baseline[k],
  );
  const rows = mismatch.length ? [] : compareRows(run, side, baseline, ref);
  const complete = completeCore(run.pairs) && completeCore(baseline.pairs) && rows.length === 330;
  const measured = complete && rows.every((r) => metered(r.before, ref) && metered(r.after, side));
  const stats = complete
    ? pairedSummary(
        rows.filter((r) => r.probe.variant === "main"),
        side,
        ref,
      )
    : null;
  const newFalseAccepts = rows.filter((r) => r.newFalseAccept).length;
  const bothBefore = contrastScores(baseline.pairs, ref).both;
  const bothAfter = contrastScores(run.pairs, side).both;
  const gates = {
    complete,
    measured,
    quality: !!stats && stats.pass.ci[0] >= 0,
    contrasts: complete && bothAfter >= bothBefore,
    falseAccepts: complete && newFalseAccepts === 0,
    latency: !!stats?.latency && stats.latency.delta < 0,
    cost: !!stats?.cost && stats.cost.delta < 0,
  };
  const verdict: "blocked" | "pilot" | "hold" = !measured
    ? "blocked"
    : Object.values(gates).every(Boolean)
      ? "pilot"
      : "hold";
  return { rows, mismatch, stats, gates, bothBefore, bothAfter, newFalseAccepts, verdict };
}

export type Edit =
  "initial" | "contrast" | "replace" | "tighten" | "relax" | "repeat" | "unavailable";
function editKind(probe: Probe, previous?: Probe): Edit {
  if (probe.variant === "contrast") return "contrast";
  if (probe.turn === 1) return "initial";
  if (!previous) return "unavailable";
  const now = probe.target;
  const then = previous.target;
  const added = now.maxPrice < then.maxPrice || now.tags.some((t) => !then.tags.includes(t));
  const removed = now.maxPrice > then.maxPrice || then.tags.some((t) => !now.tags.includes(t));
  return added ? (removed ? "replace" : "tighten") : removed ? "relax" : "repeat";
}

const precedence = [
  "runtime",
  "illegal_format",
  "unknown_sku",
  "false_accept",
  "false_refusal",
  "stale_constraint",
  "over_budget",
  "missing_tag",
];

/** Deterministic clusters. Every failed item belongs to one cluster. All
 * secondary labels remain visible and can be filtered independently. */
export function failureGroups(pairs: Pair[], side: Side) {
  const incidents = [...groupTasks(pairs).values()].flatMap((group) => {
    const prior = new Map(
      group.filter((p) => p.probe.variant === "main").map((p) => [p.probe.turn, p.probe]),
    );
    return group
      .filter((pair) => !pair[side].pass)
      .map((pair) => {
        const { probe } = pair;
        const previous = prior.get(probe.turn - (probe.variant === "contrast" ? 0 : 1));
        const edit = editKind(probe, previous);
        const issues = pair[side].issues;
        const primary = precedence.find((label) => issues.includes(label)) ?? issues[0] ?? "other";
        return { pair, previous, primary, edit, key: primary + "/" + edit };
      });
  });
  const clusters = new Map<string, typeof incidents>();
  for (const row of incidents) {
    if (!clusters.has(row.key)) clusters.set(row.key, []);
    clusters.get(row.key)!.push(row);
  }
  return {
    incidents,
    clusters: [...clusters.values()].sort((a, b) => b.length - a.length),
  };
}
