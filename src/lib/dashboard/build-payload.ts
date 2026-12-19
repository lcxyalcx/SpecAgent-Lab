import type { AgentMode } from "@prisma/client";
import type { BenchmarkModelProfile } from "@/lib/benchmark/runner";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import { assessComparison, completeScript, incidentCounts, matchedTask } from "@/lib/benchmark/verification";
import { formatRunName } from "@/lib/runs/run-detail";
import { translate, type Locale } from "@/lib/locale";
import { pairedInterval } from "@/lib/paired-stats";
import { buildStorageInfo } from "@/lib/persistence/state";
import { finalRoute, readQualityCheck, readRoutingPolicy, readTurnRouting } from "./routing";
import type {
  BatchChoice, BatchQuery, BenchmarkWorkflowMode, DashboardPayload,
  NormalizedRun, ReportRun, TaskPair, TurnRoute,
} from "./types";

function average(values: number[]) {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function firstNumber(...values: unknown[]) {
  for (const value of values) {
    const n = typeof value === "string" && value.trim() ? Number(value) : value;
    if (typeof n === "number" && Number.isFinite(n)) return n;
  }
  return null;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function readModels(value: unknown): BenchmarkModelProfile | undefined {
  const { baseline, verifier, draft, judge } = record(value);
  if (typeof baseline === "string" && baseline.trim() && typeof verifier === "string" && verifier.trim() &&
      typeof draft === "string" && draft.trim() && typeof judge === "string" && judge.trim()) {
    return { baseline, verifier, draft, judge };
  }
}

function route(value: unknown, policy?: "difficulty"): TurnRoute {
  const turn = record(value);
  if (turn.status === "failed") return "failed";
  if (turn.status !== "succeeded") return "unknown";
  if (policy === "difficulty") return finalRoute(readTurnRouting(turn.routing)?.route, readQualityCheck(turn.qualityCheck)?.escalated);
  if (turn.verifierEscalated === false && turn.draftAccepted === true) return "direct";
  if (turn.verifierEscalated === true && turn.draftAccepted === true) return "accepted";
  if (turn.verifierEscalated === true && turn.draftAccepted === false) return "rewrite";
  return "unknown";
}

export function agentModeToWorkflow(mode: AgentMode): BenchmarkWorkflowMode | null {
  return mode === "BASELINE" ? "baseline" : mode === "DRAFT_VERIFIER" ? "draft_verifier" : null;
}

export function normalizeDbRun(row: {
  id: string;
  name: string;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  input?: unknown;
  output?: unknown;
  status?: string;
  storage?: "database" | "file";
  metrics: unknown;
  summary: unknown;
  agentConfig: { mode: AgentMode };
  benchmarkTask: { category: string; difficulty: number; slug?: string } | null;
}): NormalizedRun | null {
  const mode = agentModeToWorkflow(row.agentConfig.mode);
  if (!mode) return null;
  const metrics = record(row.metrics);
  const input = record(row.input);
  const routingPolicy = readRoutingPolicy(input);
  const qualityGate = routingPolicy && input.qualityGate === true ? true : undefined;
  const capabilityRouting = qualityGate && input.capabilityRouting === true ? true : undefined;
  const output = record(row.output);
  const summary = record(row.summary);
  const batch = summary.benchmarkId ?? input.benchmarkId;
  const provider = summary.provider ?? input.provider ?? record(input.providerConfig).provider;
  const taskId = summary.taskId ?? input.taskId;
  const locale = input.locale ?? summary.locale;
  const method = metrics.evaluationMethod ?? summary.evaluationMethod;
  const score = firstNumber(metrics.taskSuccessScore, metrics.taskSuccessRate, summary.taskSuccessScore);
  const windowMs = row.startedAt && row.finishedAt
    ? Math.max(0, row.finishedAt.getTime() - row.startedAt.getTime()) : null;
  const latencyMs = firstNumber(metrics.latencyMs, metrics.averageLatencyMs, windowMs);
  if (score === null || score < 0 || score > 1 || latencyMs === null || latencyMs < 0) return null;

  const planned = summary.plannedTaskIds;
  const modes = summary.plannedModes;
  const turns = Array.isArray(output.turnTraces) ? output.turnTraces : [];
  const checks = qualityGate && mode === "draft_verifier"
    ? turns.flatMap(turn => readQualityCheck(turn?.qualityCheck) ?? []) : undefined;
  const turnCount = firstNumber(metrics.turnCount, summary.turnCount) ?? undefined;
  const category = row.benchmarkTask?.category ?? input.category ?? summary.category ?? metrics.category;
  return {
    id: row.id, mode, latencyMs, taskSuccessScore: score,
    benchmarkId: typeof batch === "string" ? batch : undefined,
    taskId: typeof taskId === "string" ? taskId : undefined,
    taskVersion: row.benchmarkTask?.slug,
    provider: typeof provider === "string" ? provider : undefined,
    locale: locale === "en" || locale === "zh" ? locale : undefined,
    modelProfile: readModels(input.modelProfile),
    toolPolicy: input.toolPolicy === "required" || input.toolPolicy === "advisory" ? input.toolPolicy : undefined,
    prompts: row.status === "SUCCEEDED" && typeof output.outputText === "string" && output.outputText.trim()
      ? completeScript(input.conversation, turns, turnCount) : undefined,
    method: metrics.evaluationFallback || summary.evaluationFallback ? "fallback" :
      typeof method === "string" ? method : undefined,
    judgeControlsPassed: typeof metrics.judgeControlsPassed === "boolean" ? metrics.judgeControlsPassed : undefined,
    truncated: turns.some(turn => Array.isArray(turn?.modelCalls) &&
      turn.modelCalls.some((c: { truncated?: boolean } | null) => c?.truncated === true)),
    ...incidentCounts(turns, firstNumber(metrics.toolErrorCount) ?? undefined,
      Array.isArray(metrics.workflowFallbacks) ? metrics.workflowFallbacks.length : undefined),
    storage: row.storage,
    failed: row.status === "FAILED" || turns.some(turn => turn?.status === "failed"),
    expectedRunCount: firstNumber(summary.expectedRunCount) ?? undefined,
    plannedTaskIds: Array.isArray(planned) && planned.every(id => typeof id === "string") ? planned : undefined,
    plannedModes: Array.isArray(modes) && modes.every(m => m === "baseline" || m === "draft_verifier") ? modes : undefined,
    toolCallCount: firstNumber(metrics.toolCallCount) ?? undefined,
    totalTokens: firstNumber(metrics.totalTokens) ?? undefined,
    turnCount,
    routingPolicy,
    qualityGate,
    capabilityRouting,
    qualityChecks: checks?.length,
    finalRiskTurns: capabilityRouting && checks && checks.length === turnCount && checks.every(c => c.finalReasons)
      ? checks.flatMap((c, i) => c.finalReasons?.length ? [i + 1] : []) : undefined,
    rescueMs: checks?.reduce((sum, check) => sum + check.rescueMs, 0),
    routerVersion: routingPolicy && typeof input.routerVersion === "string" ? input.routerVersion : undefined,
    routes: mode === "draft_verifier" ? turns.map(turn => route(turn, routingPolicy)) : [],
    name: typeof input.taskTitle === "string" ? input.taskTitle : row.name,
    createdAt: row.createdAt.toISOString(),
    category: typeof category === "string" ? category : "uncategorized",
    difficulty: row.benchmarkTask?.difficulty ?? null,
    costUsd: firstNumber(metrics.estimatedCostUsd, metrics.estimatedCostPerTaskUsd, metrics.averageCostUsd),
    toolErrorRate: firstNumber(metrics.toolErrorRate) ?? 0,
    draftAcceptanceRate: routingPolicy === "difficulty" ? null : firstNumber(metrics.draftAcceptanceRate),
  };
}

function reportRun(row: NormalizedRun): ReportRun {
  const safe = { ...row };
  delete safe.prompts;
  delete safe.plannedTaskIds;
  delete safe.plannedModes;
  return safe;
}

function taskPairs(rows: NormalizedRun[], single: boolean): TaskPair[] {
  const available = new Set(getBenchmarkTasks().map(t => t.id));
  // Include planned tasks even if neither record survived. Legacy batches only have a total.
  const ids = new Set([...(rows[0]?.plannedTaskIds ?? []), ...rows.map(r => r.taskId)]);
  return [...ids].map(taskId => {
    const runs = rows.filter(row => row.taskId === taskId);
    const [base, draft] = ["baseline", "draft_verifier"].map(mode => runs.find(r => r.mode === mode));
    const matched = !!base && !!draft && runs.length === 2 &&
      base.routingPolicy === draft.routingPolicy && base.routerVersion === draft.routerVersion &&
      base.qualityGate === draft.qualityGate && base.capabilityRouting === draft.capabilityRouting && matchedTask(base, draft);
    const issues: TaskPair["issues"] = [];
    if (runs.length < (single ? 1 : 2)) issues.push("missing");
    if (runs.length !== new Set(runs.map(r => r.mode)).size) issues.push("duplicate");
    if (runs.some(r => r.failed)) issues.push("failed");
    if (!issues.length && ((!single && !matched) || (single && runs.some(r => r.benchmarkId && !r.prompts)))) issues.push("unmatched");
    if (runs.some(r => r.judgeControlsPassed === false || r.truncated ||
        !["heuristic", "llm_judge"].includes(r.method ?? "")) ||
        new Set(runs.map(r => r.method)).size > 1) issues.push("scoring");
    if (runs.some(r => r.toolErrorCount || r.toolErrorRate > 0)) issues.push("tool");
    if (runs.some(r => r.workflowFallbacks)) issues.push("fallback");
    return {
      taskId, retestable: !!taskId && available.has(taskId),
      title: runs[0]?.name ?? taskId ?? "—", category: runs[0]?.category ?? "",
      runs: runs.map(reportRun), matched, issues,
      scoreDelta: matched && !issues.includes("scoring")
        ? Math.round((draft.taskSuccessScore - base.taskSuccessScore) * 1000) / 1000 : null,
      latencyDeltaMs: matched ? draft.latencyMs - base.latencyMs : null,
    };
  });
}

function modeStats(rows: NormalizedRun[], mode: BenchmarkWorkflowMode) {
  const runs = rows.filter(r => r.mode === mode);
  if (!runs.length) return null;
  return {
    runCount: runs.length,
    avgLatencyMs: average(runs.map(r => r.latencyMs)),
    avgTaskSuccessScore: average(runs.map(r => r.taskSuccessScore)),
    avgCostUsd: runs.some(r => r.costUsd == null) ? null : average(runs.map(r => r.costUsd!)),
    avgTokens: runs.some(r => r.totalTokens == null) ? null : average(runs.map(r => r.totalTokens!)),
  };
}

function pooledErrors(rows: NormalizedRun[]) {
  if (rows.some(r => r.toolCallCount == null || r.toolErrorCount == null)) {
    return average(rows.map(r => r.toolErrorRate));
  }
  const calls = rows.reduce((sum, r) => sum + r.toolCallCount!, 0);
  return calls ? rows.reduce((sum, r) => sum + r.toolErrorCount!, 0) / calls : 0;
}

function dashboardUrl(row: NormalizedRun) {
  const query = row.benchmarkId && row.provider
    ? new URLSearchParams({ batch: row.benchmarkId, provider: row.provider })
    : new URLSearchParams({ run: row.id });
  return "/dashboard?" + query;
}

export function buildDashboardPayload(
  history: NormalizedRun[],
  source: DashboardPayload["source"],
  locale: Locale = "en",
  query: BatchQuery = {},
): DashboardPayload {
  const t = translate(locale);
  const ordered = [...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const groups = new Map<string, NormalizedRun[]>();
  for (const row of ordered) {
    const key = dashboardUrl(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const batches: BatchChoice[] = Array.from(groups, ([href, rows]) => {
    const { provider, benchmarkId, createdAt, expectedRunCount, routingPolicy, qualityGate, capabilityRouting } = rows[0];
    const language = new Set(rows.map(r => r.locale)).size === 1 ? rows[0].locale : undefined;
    return { href, provider, benchmarkId, createdAt, language, routingPolicy, qualityGate, capabilityRouting, count: rows.length, expected: expectedRunCount };
  });
  const explicit = query.batch !== undefined || query.provider !== undefined || query.run !== undefined;
  const candidates = batches.filter(b => query.run !== undefined
    ? query.batch === undefined && query.provider === undefined &&
      b.href === "/dashboard?" + new URLSearchParams({ run: query.run })
    : !!query.batch && b.benchmarkId === query.batch &&
      (query.provider === undefined || query.provider === b.provider));
  const selected = !explicit ? batches[0] : candidates.length === 1 ? candidates[0] : undefined;
  const rows = selected ? groups.get(selected.href)! : [];
  const first = rows[0];
  const demo = source === "demo" || source === "unavailable";
  const stores = new Set(rows.flatMap(row => row.storage ?? []));
  if (!demo) source = stores.size > 1 ? "mixed" : first?.storage ?? source;

  const singleMode = !!first && new Set(rows.map(r => r.mode)).size === 1 &&
    (first.plannedModes ? first.plannedModes.length === 1 && first.plannedModes[0] === first.mode
      : first.expectedRunCount === rows.length || !first.benchmarkId);
  const pairs = taskPairs(rows, singleMode);
  const consistentPolicy = rows.every(r => r.routingPolicy === first?.routingPolicy &&
    r.routerVersion === first?.routerVersion && r.qualityGate === first?.qualityGate &&
    r.capabilityRouting === first?.capabilityRouting);
  const verification = assessComparison(consistentPolicy ? rows : [], locale);
  const comparable = verification.status !== "FAIL" && pairs.every(p => p.scoreDelta !== null) &&
    new Set(rows.map(r => r.method)).size === 1;
  const deltas = pairs.flatMap(pair => pair.scoreDelta ?? []);
  const scoreEffect = comparable ? {
    mean: deltas.reduce((sum, n) => sum + Math.round(n * 1000), 0) / (1000 * deltas.length),
    interval95: deltas.length > 1 ? pairedInterval(deltas) : null,
    improved: deltas.filter(n => n > 0).length,
    unchanged: deltas.filter(n => n === 0).length,
    declined: deltas.filter(n => n < 0).length,
  } : null;
  const batchLabel = [first?.provider, first?.benchmarkId].filter(Boolean).join(" · ");
  const productInsight = first?.provider === "lab_sim" && verification.status === "FAIL"
    ? t("Lab Sim uses estimated latency and cost. ", "Lab Sim 的耗时和费用为估算值。") + verification.message
    : verification.message;

  return {
    source, batchLabel, productInsight, verification, comparable, scoreEffect, singleMode, pairs,
    batches: demo ? [] : batches, selected, missing: explicit && !selected,
    databaseMessage: null,
    storage: buildStorageInfo(demo ? "none" : source as "database" | "file" | "mixed", undefined, locale),
    overview: { totalRuns: rows.length, failed: rows.filter(r => r.failed).length, toolErrorRate: pooledErrors(rows) },
    comparison: { baseline: modeStats(rows, "baseline"), draft_verifier: modeStats(rows, "draft_verifier") },
    recentRuns: demo ? [] : ordered.slice(0, 10).map(r => ({
      id: r.id, provider: r.provider, name: formatRunName(r.name, locale, r.routingPolicy, r.qualityGate, r.capabilityRouting), mode: r.mode,
      routingPolicy: r.routingPolicy, qualityGate: r.qualityGate, capabilityRouting: r.capabilityRouting,
      createdAt: r.createdAt, taskSuccessScore: r.taskSuccessScore, failed: r.failed,
      judgeControlsPassed: r.judgeControlsPassed,
    })),
  };
}
