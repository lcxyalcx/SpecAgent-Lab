import { pairedInterval } from "@/lib/paired-stats";
import { modelSize, summarizeLiveCalls, type LivePrices } from "./live-cost";
import type { summarizeLiveBenchmark } from "./live-report";
import type { BenchmarkRunnerResult } from "./runner";

type Report = ReturnType<typeof summarizeLiveBenchmark>;

function saving(reference: number | null | undefined, actual: number | null | undefined) {
  return reference && reference > 0 && actual != null ? 1 - actual / reference : null;
}

/** Compare the two paired reports against each other. Baseline measurements
 * occur in both views but enter experiment totals exactly once. */
export function compareRouting(
  trial: { quality: BenchmarkRunnerResult; difficulty: BenchmarkRunnerResult },
  gated: Report, previous: Report, prices?: LivePrices,
) {
  const { quality, difficulty } = trial;
  const ids = quality.plannedTaskIds;
  // The first comparison holds routing fixed to isolate the candidate check.
  // Its successor compares two checked policies whose initial routes may differ.
  const capability = quality.capabilityRouting === true;
  if (!gated.paired || !previous.paired || quality.benchmarkId !== difficulty.benchmarkId ||
      !quality.qualityGate || difficulty.capabilityRouting || capability !== !!difficulty.qualityGate ||
      quality.routingPolicy !== "difficulty" || difficulty.routingPolicy !== "difficulty" ||
      quality.provider !== difficulty.provider || quality.locale !== difficulty.locale ||
      ids.length !== difficulty.plannedTaskIds.length ||
      (["baseline", "verifier", "draft", "judge"] as const).some(role =>
        quality.modelProfile[role] !== difficulty.modelProfile[role])) return null;
  const rows = ids.map(id => {
    const base = quality.results.find(r => r.taskId === id && r.mode === "baseline");
    const old = difficulty.results.find(r => r.taskId === id && r.mode === "draft_verifier");
    const current = quality.results.find(r => r.taskId === id && r.mode === "draft_verifier");
    if (!base || !old || !current || old.runId === current.runId ||
        !difficulty.results.some(r => r.taskId === id && r.mode === "baseline" && r.runId === base.runId) ||
        old.turnTraces.length !== current.turnTraces.length ||
        old.turnTraces.some((t, i) => t.userPrompt !== current.turnTraces[i].userPrompt ||
          (!capability && t.routing?.route !== current.turnTraces[i].routing?.route))) return null;
    return { base, old, current };
  });
  if (rows.some(r => r === null)) return null;
  const pairs = rows.filter(r => r !== null);
  const all = pairs.flatMap(({ base, old, current }) => [base, old, current]);
  const calls = all.flatMap(r => r.turnTraces.flatMap(t => t.modelCalls ?? []));
  const latency = pairs.map(({ old, current }) => current.metrics.latencyMs - old.metrics.latencyMs);
  const a = previous.draftVerifier;
  const b = gated.draftVerifier;
  const measured = gated.clean && previous.clean;
  const calibrated = measured && gated.calibrated && previous.calibrated;
  const qualityDelta = calibrated ? pairs.map(({ old, current }) =>
    current.metrics.taskSuccessScore - old.metrics.taskSuccessScore) : [];
  // Unit-price scenarios are relative, never a provider bill or a GPU estimate.
  const scenarios = measured ? [0, 0.2, 0.5].map(smallRate => {
    const units = (arm: "base" | "old" | "current") => pairs.flatMap(row =>
      row[arm].turnTraces.flatMap(t => t.modelCalls ?? [])).reduce((total, c) =>
      total + (modelSize(c.role) === "small" ? smallRate : 1) * (c.inputTokens! + 4 * c.outputTokens!), 0);
    const baseline = units("base"), difficulty = units("old"), quality = units("current");
    return { smallRate, outputMultiplier: 4, baseline, difficulty, quality,
      savingVsBaseline: saving(baseline, quality), savingVsDifficulty: saving(difficulty, quality) };
  }) : null;
  return {
    tasks: pairs.length, measured, calibrated,
    arms: { baseline: "baseline", difficulty: capability ? "quality-v1" : "difficulty",
      quality: capability ? "capability" : "quality-v1" },
    inference: summarizeLiveCalls(calls, prices).active,
    judges: summarizeLiveCalls(all.flatMap(r => r.metrics.judgeCall ?? []), prices).judge,
    vsDifficulty: {
      latencySaving: saving(a.latencyMs, b.latencyMs),
      latencyDeltaMsPerTaskInterval: pairs.length > 1 ? pairedInterval(latency) : null,
      costSaving: measured ? saving(a.usage?.active.costUsd, b.usage?.active.costUsd) : null,
      qualityDelta: calibrated ? qualityDelta.reduce((s, x) => s + x, 0) / pairs.length : null,
      qualityDeltaInterval: qualityDelta.length > 1 ? pairedInterval(qualityDelta) : null,
    },
    scenarios,
  };
}
