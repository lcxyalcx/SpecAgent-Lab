import type { AgentTurnTrace } from "@/lib/agents/conversation";
import { percentile, pairedInterval } from "@/lib/paired-stats";
import { estimateDraftBreakEven, hasMeasuredUsage, modelSize, summarizeLiveCalls, type LivePrices } from "./live-cost";
import type { BenchmarkMode, BenchmarkRunnerResult } from "./runner";
import { auditRouting } from "./routing-audit";
import { incidentCounts, modelRoleConflicts, summarizeBenchmarkVerification } from "./verification";

function followsRoutingDecision(turn: AgentTurnTrace) {
  const calls = turn.modelCalls;
  if (!calls?.length) return false;
  switch (turn.routing?.route) {
    case "small": return calls[0].role === "small_direct";
    case "large": return calls[0].role === "large_direct";
    case "review": return calls[0].role === "draft" &&
      calls.some(c => c.role === "verifier" || c.role === "rewrite");
    default: return false;
  }
}

// A planned rescue is a second generation on top of the original candidate.
// A missing candidate, duplicate rescue or lost rescue must not look cheaper.
function matchesQualityCheck(turn: AgentTurnTrace, enabled: boolean, capability: boolean) {
  const calls = turn.modelCalls ?? [];
  const rescues = calls.filter(c => c.role === "large_fallback").length;
  const check = turn.qualityCheck;
  const requiresCheck = enabled && (capability || turn.routing?.route === "small" ||
    (turn.routing?.route === "review" && !calls.some(c => c.role === "rewrite")));
  if (!check) return !requiresCheck && rescues === 0;
  if (!requiresCheck || typeof check.candidate !== "string" || typeof check.escalated !== "boolean" ||
      !Array.isArray(check.reasons) || ![check.candidateMs, check.checkedMs, check.rescueMs].every(
    ms => Number.isFinite(ms) && ms >= 0,
  )) return false;
  // A direct generation may contain several tool steps, but the capability
  // policy allows just one generation followed by at most one large retry.
  if (capability && (turn.routing?.route === "review" ||
      calls.length !== 1 + Number(check.escalated) || !Array.isArray(check.finalReasons) ||
      (!check.escalated && check.finalReasons.length > 0))) return false;
  if (!check.escalated) return rescues === 0 && check.rescueMs === 0 && !check.reasons.length;
  return check.reasons.length > 0 && rescues === 1 && calls.length > 1 &&
    calls.at(-1)?.role === "large_fallback";
}

function countReasons(groups: string[][]) {
  const counts = new Map<string, number>();
  for (const group of groups) {
    for (const name of new Set(group)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return Object.fromEntries(counts);
}

function summarizeQualityChecks(turns: AgentTurnTrace[], metered: boolean, capability: boolean, prices?: LivePrices) {
  const checks = turns.flatMap(t => t.qualityCheck ?? []);
  const escalated = turns.filter(t => t.qualityCheck?.escalated);
  const rejectedCalls = escalated.flatMap(t => t.modelCalls?.slice(0, -1) ?? []);
  const risky = checks.filter(c => c.finalReasons?.length);
  function initialModel(route: "small" | "large") {
    const group = turns.filter(t => t.routing?.route === route && t.qualityCheck);
    const retries = group.filter(t => t.qualityCheck?.escalated);
    return {
      checkedTurns: group.length,
      escalatedTurns: retries.length,
      finalRiskTurns: group.filter(t => t.qualityCheck?.finalReasons?.length).length,
      rescueMs: retries.reduce((sum, t) => sum + t.qualityCheck!.rescueMs, 0),
      rejectedUsage: metered && retries.length
        ? summarizeLiveCalls(retries.map(t => t.modelCalls![0]), prices).active : null,
      rescueUsage: metered && retries.length
        ? summarizeLiveCalls(retries.map(t => t.modelCalls![1]), prices).active : null,
    };
  }
  return {
    checkedTurns: checks.length,
    escalatedTurns: escalated.length,
    reasons: countReasons(checks.map(c => c.reasons ?? [])),
    ...(capability && {
      byInitialModel: { small: initialModel("small"), large: initialModel("large") },
      recheckedTurns: escalated.filter(t => Array.isArray(t.qualityCheck?.finalReasons)).length,
      finalRiskTurns: risky.length,
      finalReasons: countReasons(risky.map(c => c.finalReasons!)),
    }),
    checkedMs: checks.reduce((sum, check) => sum + check.checkedMs, 0),
    rejectedCandidateMs: checks.reduce((sum, check) => sum + (check.escalated ? check.candidateMs : 0), 0),
    rescueMs: checks.reduce((sum, check) => sum + check.rescueMs, 0),
    escalatedTurnMs: escalated.reduce((sum, t) => sum + t.latencyMs, 0),
    // A diagnostic subset of active usage. This includes any verifier that accepted the draft.
    rejectedUsage: metered && escalated.length ? summarizeLiveCalls(rejectedCalls, prices).active : null,
  };
}

/** Task-level paired analysis. Keep controls, judge calls and agent inference separate. */
export function summarizeLiveBenchmark(batch: BenchmarkRunnerResult, prices?: LivePrices) {
  const verification = summarizeBenchmarkVerification(batch);
  function workflow(mode: BenchmarkMode) {
    const rows = batch.results.filter(row => row.mode === mode);
    const turns = rows.flatMap(r => r.turnTraces);
    const calls = turns.flatMap(t => t.modelCalls ?? []);
    const times = turns.map(t => t.latencyMs).sort((a, b) => a - b);
    const latencyMs = times.reduce((s, x) => s + x, 0);
    const incidents = rows.map(r => incidentCounts(r.turnTraces, r.toolErrorCount, r.metrics.workflowFallbacks.length));
    const routesMatch = mode === "baseline" || batch.routingPolicy !== "difficulty" || turns.every(followsRoutingDecision);
    const guarded = mode === "draft_verifier" && batch.qualityGate === true;
    const capability = mode === "draft_verifier" && batch.capabilityRouting === true;
    const checksMatch = (!capability || guarded) && (!guarded || batch.routingPolicy === "difficulty") &&
      turns.every(t => matchesQualityCheck(t, guarded, capability));
    const metered = routesMatch && checksMatch && turns.length > 0 && turns.every(t => t.modelCalls?.length) && calls.every(c => {
      if (mode === "baseline") return c.role === "baseline" && hasMeasuredUsage(c, batch.modelProfile.baseline);
      const size = modelSize(c.role);
      return c.role !== "baseline" && size !== null &&
        hasMeasuredUsage(c, size === "small" ? batch.modelProfile.draft : batch.modelProfile.verifier);
    });
    return {
      calls,
      data: {
        tasks: rows.length,
        turns: turns.length,
        failedTurns: turns.filter(t => t.status !== "succeeded").length,
        failedCalls: calls.filter(c => !c.success).length,
        truncated: calls.filter(c => c.truncated).length,
        fallbacks: incidents.reduce((s, r) => s + (r.workflowFallbacks ?? 0), 0),
        tools: rows.reduce((s, r) => s + r.toolCallCount, 0),
        toolErrors: incidents.reduce((s, r) => s + (r.toolErrorCount ?? 0), 0),
        latencyMs,
        meanTurnMs: turns.length ? latencyMs / turns.length : null,
        p95TurnMs: times.length ? percentile(times, 0.95) : null,
        // Route counts describe the first attempt. Model involvement also
        // includes later calls, e.g. a small answer escalated to the large model.
        smallDirectTurns: turns.filter(t => t.modelCalls?.[0]?.role === "small_direct").length,
        largeDirectTurns: turns.filter(t => t.modelCalls?.[0]?.role === "large_direct").length,
        draftTurns: turns.filter(t => t.modelCalls?.[0]?.role === "draft").length,
        smallTurns: turns.filter(t => t.modelCalls?.some(c => modelSize(c.role) === "small")).length,
        largeTurns: turns.filter(t => t.modelCalls?.some(c => modelSize(c.role) === "large")).length,
        rewrites: turns.filter(t => t.modelCalls?.some(c => c.role === "rewrite")).length,
        qualityGate: summarizeQualityChecks(turns, metered, capability, prices),
        metered,
        usage: metered ? summarizeLiveCalls(calls, prices) : null,
      },
    };
  }
  const a = workflow("baseline");
  const b = workflow("draft_verifier");
  const judges = batch.results.flatMap(r => r.metrics.judgeCall ?? []);
  const paired = verification.status !== "FAIL" && batch.provider !== "lab_sim" &&
    !Object.values(modelRoleConflicts(batch.modelProfile, true)).some(Boolean);
  const calibrated = paired && batch.results.every(r => r.metrics.judgeControlsPassed === true &&
    r.metrics.evaluationMethod === "llm_judge" && !r.metrics.evaluationFallback &&
    r.metrics.judgeCall?.success && !r.metrics.judgeCall.truncated && r.metrics.judgeCall.role === "judge" &&
    r.metrics.judgeCall.requestedModel === batch.modelProfile.judge &&
    r.metrics.judgeCall.responseModel === batch.modelProfile.judge);
  const differences = paired ? batch.plannedTaskIds.map(id => {
    const rows = batch.results.filter(r => r.taskId === id);
    const baseline = rows.find(r => r.mode === "baseline")!.metrics;
    const draft = rows.find(r => r.mode === "draft_verifier")!.metrics;
    return {
      id, latencyDeltaMs: draft.latencyMs - baseline.latencyMs,
      qualityDelta: calibrated ? draft.taskSuccessScore - baseline.taskSuccessScore : null,
    };
  }) : [];
  const quality = differences.flatMap(r => r.qualityDelta ?? []);
  const aCost = a.data.usage?.active.costUsd;
  const bCost = b.data.usage?.active.costUsd;
  const measured = paired && a.data.metered && b.data.metered;
  const latencySaving = paired && a.data.latencyMs > 0 ? 1 - b.data.latencyMs / a.data.latencyMs : null;
  const costSaving = measured && aCost && bCost != null ? 1 - bCost / aCost : null;
  const qualityDelta = quality.length ? quality.reduce((s, x) => s + Math.round(1000 * x), 0) / (quality.length * 1000) : null;
  const clean = measured && [a.data, b.data].every(r =>
    !r.failedCalls && !r.toolErrors && !r.fallbacks && !r.truncated);
  const targets = {
    quality: clean && qualityDelta !== null ? qualityDelta >= -0.03 : null,
    latency: latencySaving !== null ? latencySaving >= 0.25 : null,
    estimatedCost: costSaving !== null ? costSaving >= 0.35 : null,
  };
  return {
    baseline: a.data, draftVerifier: b.data, judges: summarizeLiveCalls(judges, prices).judge,
    paired, calibrated, clean, differences, latencySaving, costSaving, qualityDelta,
    routing: paired ? auditRouting(batch) : null,
    qualityDeltaInterval: quality.length >= 2 ? pairedInterval(quality) : null,
    targets,
    sampleMeetsTargets: Object.values(targets).includes(false) ? false
      : Object.values(targets).includes(null) ? null : true,
    sensitivity: measured ? [1, 2, 4].map(m => estimateDraftBreakEven(a.calls, b.calls, m)) : null,
  };
}
