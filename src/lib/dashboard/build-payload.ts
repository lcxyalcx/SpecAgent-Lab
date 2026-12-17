import { translate, type Locale } from "@/lib/locale";
import { formatCategory } from "@/lib/benchmark/task-categories";
import { formatRunName } from "@/lib/runs/run-detail";
import type { AgentMode } from "@prisma/client";

import type {
  BenchmarkWorkflowMode,
  DashboardOverview,
  DashboardPayload,
  ModeComparisonRow,
  NormalizedRun,
} from "@/lib/dashboard/types";
import {
  benchmarkTasks,
  buildEvaluationSnapshot,
  DEFAULT_LAB_CONFIG,
} from "@/lib/mock-evaluation";
import { buildStorageInfo } from "@/lib/persistence/state";

const HARD_DIFFICULTY = 4;

function average(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((a, b) => a + b, 0) / values.length;
}

function firstNumber(...candidates: unknown[]): number | null {
  for (const value of candidates) {
    if (typeof value === "number" && !Number.isNaN(value)) {
      return value;
    }

    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
  }

  return null;
}

export function agentModeToWorkflow(mode: AgentMode): BenchmarkWorkflowMode | null {
  if (mode === "BASELINE") {
    return "baseline";
  }

  if (mode === "DRAFT_VERIFIER") {
    return "draft_verifier";
  }

  return null;
}

/** Normalize Prisma run JSON — supports benchmark runner + legacy seed field names. */
export function normalizeDbRun(row: {
  id: string;
  name: string;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  input?: unknown;
  status?: string;
  storage?: "database" | "file";
  metrics: unknown;
  summary: unknown;
  agentConfig: { mode: AgentMode };
  benchmarkTask: { category: string; difficulty: number } | null;
}): NormalizedRun | null {
  const workflowMode = agentModeToWorkflow(row.agentConfig.mode);
  if (!workflowMode) {
    return null;
  }

  const metrics = row.metrics && typeof row.metrics === "object" ? (row.metrics as Record<string, unknown>) : {};
  const summary =
    row.summary && typeof row.summary === "object" ? (row.summary as Record<string, unknown>) : {};

  const input = (row.input ?? {}) as Record<string, unknown>;
  const config = input.providerConfig as { provider?: unknown } | undefined;
  const batch = summary.benchmarkId ?? input.benchmarkId;
  const provider = summary.provider ?? input.provider ?? config?.provider;
  const taskId = summary.taskId ?? input.taskId;
  const method = metrics.evaluationMethod ?? summary.evaluationMethod;
  const taskSuccessScore = firstNumber(
    metrics.taskSuccessScore,
    metrics.taskSuccessRate,
    summary.taskSuccessScore,
  );

  if (taskSuccessScore === null) {
    return null;
  }

  const latencyFromWindow =
    row.startedAt && row.finishedAt
      ? Math.max(0, row.finishedAt.getTime() - row.startedAt.getTime())
      : null;

  const latencyMs = firstNumber(metrics.latencyMs, metrics.averageLatencyMs, latencyFromWindow);
  if (latencyMs === null) {
    return null;
  }

  const costUsd =
    firstNumber(metrics.estimatedCostUsd, metrics.estimatedCostPerTaskUsd, metrics.averageCostUsd) ?? 0;

  const toolErrorRate = firstNumber(metrics.toolErrorRate) ?? 0;

  let draftAcceptanceRate: number | null = null;
  if (metrics.draftAcceptanceRate !== undefined && metrics.draftAcceptanceRate !== null) {
    const parsed = firstNumber(metrics.draftAcceptanceRate);
    draftAcceptanceRate = parsed;
  }

  const inputCategory =
    typeof summary.category === "string"
      ? summary.category
      : typeof (metrics as { category?: unknown }).category === "string"
        ? String((metrics as { category?: string }).category)
        : null;

  const category =
    row.benchmarkTask?.category ?? inputCategory ?? "uncategorized";

  return {
    id: row.id,
    benchmarkId: typeof batch === "string" ? batch : undefined,
    taskId: typeof taskId === "string" ? taskId : undefined,
    provider: typeof provider === "string" ? provider : undefined,
    method: metrics.evaluationFallback ? "heuristic (fallback)" :
      typeof method === "string" ? method : undefined,
    storage: row.storage,
    failed: row.status === "FAILED",
    expectedRunCount: firstNumber(summary.expectedRunCount) ?? undefined,
    toolCallCount: firstNumber(metrics.toolCallCount) ?? undefined,
    toolErrorCount: firstNumber(metrics.toolErrorCount) ?? undefined,
    turnCount: firstNumber(metrics.turnCount) ?? undefined,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    mode: workflowMode,
    category: category.replaceAll("-", " "),
    difficulty: row.benchmarkTask?.difficulty ?? null,
    latencyMs,
    costUsd,
    taskSuccessScore: clamp01(taskSuccessScore),
    toolErrorRate: clamp01(toolErrorRate),
    draftAcceptanceRate: draftAcceptanceRate === null ? null : clamp01(draftAcceptanceRate),
  };
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

export function buildDashboardPayload(
  history: NormalizedRun[],
  source: DashboardPayload["source"],
  locale: Locale = "en",
): DashboardPayload {
  const t = translate(locale);
  const ordered = [...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latest = ordered[0];
  const demo = source === "mock" || source === "demo" || source === "unavailable";
  const runs = demo ? ordered : ordered.filter(row =>
    latest.benchmarkId && latest.provider
      ? row.benchmarkId === latest.benchmarkId && row.provider === latest.provider
      : row.id === latest.id);
  const stores = new Set(runs.flatMap(row => row.storage ?? []));
  if (!demo) source = stores.size > 1 ? "mixed" : latest?.storage ?? source;
  const methods = new Set(runs.map(row => row.method ?? t("Unknown score method", "未知评分方法")));
  const batchLabel = demo ? t("Sample data · No model calls", "示例数据 · 未调用模型") : [
    latest?.provider ?? t("Unknown provider", "未知服务商"),
    latest?.benchmarkId ?? t("Unknown batch · Latest record only", "批次不明 · 仅显示最新记录"),
    [...methods].map((method) => {
      if (method === "heuristic") return t("Heuristic", "规则评分");
      if (method === "heuristic (fallback)") return t(method, "规则评分（回退）");
      if (method === "llm_judge") return t("LLM judge", "模型评分");
      return method;
    }).join(" / "),
    t(`Runs ${runs.length} · Failed ${runs.filter(row => row.failed).length}`, `共 ${runs.length} 次运行 · 失败 ${runs.filter(row => row.failed).length} 次`),
    latest?.provider === "lab_sim" ? t("Estimated latency and cost", "耗时和费用均为估算") : "",
  ].filter(Boolean).join(" · ");
  const overview = computeOverview(runs);
  const comparison = computeComparison(runs, locale);
  const hardTaskComparison = computeHardTaskComparison(runs);

  const chartLatencyByMode = [
    {
      name: comparison.baseline.label,
      latencyMs: comparison.baseline.runCount ? comparison.baseline.avgLatencyMs : 0,
      fill: "var(--chart-4)",
    },
    {
      name: comparison.draftVerifier.label,
      latencyMs: comparison.draftVerifier.runCount ? comparison.draftVerifier.avgLatencyMs : 0,
      fill: "var(--chart-2)",
    },
  ];

  const chartCostByMode = [
    {
      name: comparison.baseline.label,
      costUsd: comparison.baseline.runCount ? comparison.baseline.avgCostUsd : 0,
      fill: "var(--chart-4)",
    },
    {
      name: comparison.draftVerifier.label,
      costUsd: comparison.draftVerifier.runCount ? comparison.draftVerifier.avgCostUsd : 0,
      fill: "var(--chart-2)",
    },
  ];

  const chartSuccessByMode = [
    {
      name: comparison.baseline.label,
      successPct: comparison.baseline.runCount ? comparison.baseline.avgTaskSuccessScore * 100 : 0,
      fill: "var(--chart-4)",
    },
    {
      name: comparison.draftVerifier.label,
      successPct: comparison.draftVerifier.runCount
        ? comparison.draftVerifier.avgTaskSuccessScore * 100
        : 0,
      fill: "var(--chart-2)",
    },
  ];

  const draftTrendRuns = [...runs]
    .filter((run) => run.mode === "draft_verifier" && run.draftAcceptanceRate !== null)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .slice(-24);

  const chartDraftAcceptanceTrend = draftTrendRuns.map((run, index) => ({
    label: formatTrendLabel(run.createdAt, index),
    acceptancePct: (run.draftAcceptanceRate as number) * 100,
    runId: run.id,
  }));

  const chartToolErrorByCategory = buildToolErrorByCategory(runs, locale);

  const recentRuns = [...ordered]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 10)
    .map((run) => ({
      id: run.id,
      provider: run.provider,
      name: formatRunName(run.name, locale),
      mode: run.mode,
      createdAt: run.createdAt,
      taskSuccessScore: run.taskSuccessScore,
      latencyMs: run.latencyMs,
    }));

  const paired = runs.length > 0 && runs.length === latest?.expectedRunCount &&
    runs.every(row => row.taskId && !row.failed &&
      runs.filter(other => other.taskId === row.taskId && other.mode !== row.mode).length === 1);
  const productInsight = demo || latest?.provider === "lab_sim"
    ? t("Use these results to check the workflow. Lab Sim estimates cannot predict live latency or cost.", "这些结果可用于检查工作流。Lab Sim 的估算值不能用于预测真实模型的耗时或费用。")
    : !paired || methods.size !== 1 || methods.has("heuristic (fallback)")
      ? t("A direct comparison needs matched runs scored with the same method.", "请确保两种模式使用相同任务和评分方法，再直接对比结果。")
      : buildProductInsight(comparison, hardTaskComparison, locale);

  return {
    source,
    batchLabel,
    databaseMessage: null,
    storage: buildStorageInfo(source === "database" || source === "file" || source === "mixed" ? source : "none", undefined, locale),
    overview,
    comparison: {
      baseline: comparison.baseline,
      draftVerifier: comparison.draftVerifier,
    },
    hardTaskComparison,
    chartLatencyByMode,
    chartCostByMode,
    chartSuccessByMode,
    chartDraftAcceptanceTrend,
    chartToolErrorByCategory,
    recentRuns,
    productInsight,
  };
}

function formatTrendLabel(iso: string, index: number) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return `T${index + 1}`;
  }

  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function pooledToolErrorRate(runs: NormalizedRun[]) {
  if (runs.some(row => row.toolCallCount == null || row.toolErrorCount == null)) {
    return average(runs.map(row => row.toolErrorRate));
  }
  const calls = runs.reduce((total, row) => total + (row.toolCallCount ?? 0), 0);
  return calls ? runs.reduce((total, row) => total + (row.toolErrorCount ?? 0), 0) / calls : 0;
}

function computeOverview(runs: NormalizedRun[]): DashboardOverview {
  if (runs.length === 0) {
    return {
      totalRuns: 0,
      avgLatencyMs: 0,
      avgCostUsd: 0,
      avgTaskSuccessScore: 0,
      toolErrorRate: 0,
      draftAcceptanceRate: null,
    };
  }

  const draftRuns = runs.filter(run => run.draftAcceptanceRate !== null);
  const draftTurns = draftRuns.reduce((total, run) => total + (run.turnCount ?? 1), 0);

  return {
    totalRuns: runs.length,
    avgLatencyMs: Math.round(average(runs.map((run) => run.latencyMs))),
    avgCostUsd: average(runs.map((run) => run.costUsd)),
    avgTaskSuccessScore: average(runs.map((run) => run.taskSuccessScore)),
    toolErrorRate: pooledToolErrorRate(runs),
    draftAcceptanceRate: draftTurns === 0 ? null : draftRuns.reduce((total, run) =>
      total + (run.draftAcceptanceRate ?? 0) * (run.turnCount ?? 1), 0) / draftTurns,
  };
}

function emptyModeRow(mode: BenchmarkWorkflowMode, label: string): ModeComparisonRow {
  return {
    mode,
    label,
    runCount: 0,
    avgLatencyMs: 0,
    avgCostUsd: 0,
    avgTaskSuccessScore: 0,
  };
}

function computeComparison(runs: NormalizedRun[], locale: Locale) {
  const t = translate(locale);
  const baselineRuns = runs.filter((run) => run.mode === "baseline");
  const draftRuns = runs.filter((run) => run.mode === "draft_verifier");

  const baseline: ModeComparisonRow =
    baselineRuns.length === 0
      ? emptyModeRow("baseline", t("Single agent", "单代理"))
      : {
          mode: "baseline",
          label: t("Single agent", "单代理"),
          runCount: baselineRuns.length,
          avgLatencyMs: Math.round(average(baselineRuns.map((run) => run.latencyMs))),
          avgCostUsd: average(baselineRuns.map((run) => run.costUsd)),
          avgTaskSuccessScore: average(baselineRuns.map((run) => run.taskSuccessScore)),
        };

  const draftVerifier: ModeComparisonRow =
    draftRuns.length === 0
      ? emptyModeRow("draft_verifier", t("Draft and verify", "草稿加校验"))
      : {
          mode: "draft_verifier",
          label: t("Draft and verify", "草稿加校验"),
          runCount: draftRuns.length,
          avgLatencyMs: Math.round(average(draftRuns.map((run) => run.latencyMs))),
          avgCostUsd: average(draftRuns.map((run) => run.costUsd)),
          avgTaskSuccessScore: average(draftRuns.map((run) => run.taskSuccessScore)),
        };

  return { baseline, draftVerifier };
}

function computeHardTaskComparison(runs: NormalizedRun[]) {
  const hard = runs.filter((run) => (run.difficulty ?? 0) >= HARD_DIFFICULTY);
  const baselineRuns = hard.filter((run) => run.mode === "baseline");
  const draftRuns = hard.filter((run) => run.mode === "draft_verifier");

  return {
    baseline: {
      count: baselineRuns.length,
      avgTaskSuccessScore:
        baselineRuns.length === 0
          ? 0
          : average(baselineRuns.map((run) => run.taskSuccessScore)),
    },
    draftVerifier: {
      count: draftRuns.length,
      avgTaskSuccessScore:
        draftRuns.length === 0 ? 0 : average(draftRuns.map((run) => run.taskSuccessScore)),
    },
  };
}

function buildToolErrorByCategory(runs: NormalizedRun[], locale: Locale) {
  const categories = [...new Set(runs.map((run) => run.category))].sort();

  return categories.map((category) => {
    const subset = runs.filter((run) => run.category === category);
    const baseline = subset.filter((run) => run.mode === "baseline");
    const draft = subset.filter((run) => run.mode === "draft_verifier");

    return {
      category: truncateCategory(formatCategory(category.replaceAll(" ", "-"), locale), 18),
      baseline: baseline.length ? pooledToolErrorRate(baseline) * 100 : 0,
      draftVerifier: draft.length ? pooledToolErrorRate(draft) * 100 : 0,
    };
  });
}

function truncateCategory(category: string, max: number) {
  if (category.length <= max) {
    return category;
  }

  return `${category.slice(0, max - 1)}…`;
}

function buildProductInsight(
  comparison: ReturnType<typeof computeComparison>,
  hard: ReturnType<typeof computeHardTaskComparison>,
  locale: Locale,
): string {
  const t = translate(locale);
  const baseline = comparison.baseline;
  const draft = comparison.draftVerifier;

  if (!baseline.runCount || !draft.runCount) {
    return t("Run both modes to compare latency, estimated cost and task scores, including on harder tasks.", "运行两种模式后，可比较耗时、预估费用、任务得分以及高难度任务的表现。");
  }

  const latDeltaPct =
    baseline.avgLatencyMs > 0
      ? ((baseline.avgLatencyMs - draft.avgLatencyMs) / baseline.avgLatencyMs) * 100
      : 0;

  const succDeltaPct =
    baseline.avgTaskSuccessScore > 0.0001
      ? ((draft.avgTaskSuccessScore - baseline.avgTaskSuccessScore) /
          baseline.avgTaskSuccessScore) *
        100
      : 0;
  const costDeltaPct =
    baseline.avgCostUsd > 0.000001
      ? ((baseline.avgCostUsd - draft.avgCostUsd) / baseline.avgCostUsd) * 100
      : 0;

  let latencyPhrase: string;
  if (latDeltaPct > 3) {
    latencyPhrase = t(`Draft and verify took about ${Math.round(latDeltaPct)}% less time than the single agent.`, `与单代理相比，草稿加校验模式耗时约少 ${Math.round(latDeltaPct)}%。`);
  } else if (latDeltaPct < -3) {
    latencyPhrase = t(`Draft and verify took about ${Math.round(-latDeltaPct)}% longer than the single agent.`, `与单代理相比，草稿加校验模式耗时约多 ${Math.round(-latDeltaPct)}%。`);
  } else {
    latencyPhrase = t("Both modes had similar latency.", "两种模式的耗时相近。");
  }

  let successPhrase: string;
  if (succDeltaPct > 3) {
    successPhrase = t(`Draft and verify scored about ${Math.round(succDeltaPct)}% higher on average.`, `草稿加校验模式的平均得分约高 ${Math.round(succDeltaPct)}%。`);
  } else if (succDeltaPct < -3) {
    successPhrase = t(`Draft and verify scored about ${Math.round(-succDeltaPct)}% lower on average.`, `草稿加校验模式的平均得分约低 ${Math.round(-succDeltaPct)}%。`);
  } else {
    successPhrase = t("Average task scores were similar.", "两种模式的平均任务得分相近。");
  }

  let costPhrase: string;
  if (costDeltaPct > 3) {
    costPhrase = t(`Estimated cost per run was about ${Math.round(costDeltaPct)}% lower for draft and verify.`, `草稿加校验模式的单次预估费用约低 ${Math.round(costDeltaPct)}%。`);
  } else if (costDeltaPct < -3) {
    costPhrase = t(`Estimated cost per run was about ${Math.round(-costDeltaPct)}% higher for draft and verify.`, `草稿加校验模式的单次预估费用约高 ${Math.round(-costDeltaPct)}%。`);
  } else {
    costPhrase = t("Both modes had similar estimated costs.", "两种模式的预估费用相近。");
  }

  let hardPhrase = "";
  if (hard.baseline.count && hard.draftVerifier.count) {
    const h =
      hard.baseline.avgTaskSuccessScore > 0.0001
        ? ((hard.draftVerifier.avgTaskSuccessScore - hard.baseline.avgTaskSuccessScore) /
            hard.baseline.avgTaskSuccessScore) *
          100
        : 0;

    if (Math.abs(h) >= 4) {
      hardPhrase = t(` On tasks rated ${HARD_DIFFICULTY} or higher in difficulty, draft and verify scored about ${Math.round(Math.abs(h))}% ${h >= 0 ? "higher" : "lower"} than the single agent.`, `难度为 ${HARD_DIFFICULTY} 及以上的任务中，草稿加校验模式得分比单代理约${h >= 0 ? "高" : "低"} ${Math.round(Math.abs(h))}%。`);
    }
  }

  return `${latencyPhrase} ${costPhrase} ${successPhrase}${hardPhrase}`;
}

export function buildMockDashboardPayload(locale: Locale = "en"): DashboardPayload {
  const t = translate(locale);
  const titles: Record<string, string> = {
    "task-supplier-risk": "供应商风险分级",
    "task-refund-policy": "按政策处理退款",
    "task-release-plan": "制定上线准备计划",
    "task-data-recon": "排查数据差异",
    "task-prioritize-inbox": "划分邮件优先级",
  };
  const domains = { planning: "规划", retrieval: "检索", "tool-use": "工具调用", reasoning: "推理" };
  const comparisonLanguage = { baseline: t("Single agent", "单代理"), draftVerifier: t("Draft and verify", "草稿加校验") };
  const snapshot = buildEvaluationSnapshot(DEFAULT_LAB_CONFIG);
  const normalized: NormalizedRun[] = [];
  const now = Date.now();

  for (let index = 0; index < benchmarkTasks.length; index += 1) {
    const task = benchmarkTasks[index];
    const title = t(task.title, titles[task.id] ?? task.title);
    const category = t(task.domain.replaceAll("-", " "), domains[task.domain]);
    const baseline = snapshot.baselineResults.find((result) => result.taskId === task.id);
    const draft = snapshot.draftVerifierResults.find((result) => result.taskId === task.id);
    const dayMs = 86_400_000;
    const createdAt = new Date(now - (benchmarkTasks.length - index) * dayMs).toISOString();

    if (baseline) {
      const toolErrorRate =
        baseline.toolCalls > 0 ? baseline.toolErrors / baseline.toolCalls : 0;
      normalized.push({
        toolCallCount: baseline.toolCalls,
        toolErrorCount: baseline.toolErrors,
        turnCount: baseline.turns,
        id: `mock-baseline-${task.id}`,
        name: `${title} · ${comparisonLanguage.baseline}`,
        createdAt,
        mode: "baseline",
        category,
        difficulty: task.difficulty,
        latencyMs: baseline.latencyMs,
        costUsd: baseline.tokenCostUsd,
        taskSuccessScore: baseline.score,
        toolErrorRate,
        draftAcceptanceRate: null,
      });
    }

    if (draft) {
      const toolErrorRate = draft.toolCalls > 0 ? draft.toolErrors / draft.toolCalls : 0;
      normalized.push({
        toolCallCount: draft.toolCalls,
        toolErrorCount: draft.toolErrors,
        turnCount: draft.turns,
        id: `mock-draft-${task.id}`,
        name: `${title} · ${comparisonLanguage.draftVerifier}`,
        createdAt: new Date(new Date(createdAt).getTime() + 3_600_000).toISOString(),
        mode: "draft_verifier",
        category,
        difficulty: task.difficulty,
        latencyMs: draft.latencyMs,
        costUsd: draft.tokenCostUsd,
        taskSuccessScore: draft.score,
        toolErrorRate,
        draftAcceptanceRate: draft.draftAcceptanceRate,
      });
    }
  }

  return {
    ...buildDashboardPayload(normalized, "mock", locale),
    storage: buildStorageInfo("none", undefined, locale),
  };
}
