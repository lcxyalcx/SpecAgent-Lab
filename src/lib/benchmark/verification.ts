import { translate, type Locale } from "@/lib/locale";
import { getBenchmarkTasks } from "./tasks";
import type { BenchmarkMode, BenchmarkModelProfile, BenchmarkRunnerResult } from "./runner";

export type BenchmarkVerificationStatus = "PASS" | "PARTIAL" | "FAIL";

export type BenchmarkVerificationSummary = {
  status: BenchmarkVerificationStatus;
  title: string;
  message: string;
  tone: "default" | "secondary" | "destructive";
};

export function modelRoleConflicts(profile: BenchmarkModelProfile, useJudge: boolean) {
  const { baseline, draft, verifier, judge } = profile;
  return {
    baselineMismatch: baseline !== verifier,
    sameDraft: draft === verifier,
    judgeOverlap: useJudge && [baseline, draft, verifier].includes(judge),
  };
}

// A missing counter cannot certify a clean run. A recorded incident in a turn
// must survive even if a legacy summary reports zero.
export function incidentCounts(
  turns: unknown[], toolErrors: number | undefined, fallbacks: number | undefined,
) {
  let errors = 0, paths = 0;
  for (const item of turns) {
    const turn = item as { toolErrorCount?: number; fallbacks?: unknown };
    if (typeof turn?.toolErrorCount === "number") errors += turn.toolErrorCount;
    if (Array.isArray(turn?.fallbacks)) paths += turn.fallbacks.length;
  }
  return {
    toolErrorCount: errors ? Math.max(errors, toolErrors ?? 0) : toolErrors,
    workflowFallbacks: paths ? Math.max(paths, fallbacks ?? 0) : fallbacks,
  };
}

export type WorkflowEvidence = {
  mode: BenchmarkMode;
  benchmarkId?: string;
  provider?: string;
  locale?: Locale;
  taskId?: string;
  taskVersion?: string;
  expectedRunCount?: number;
  plannedTaskIds?: string[];
  modelProfile?: BenchmarkModelProfile;
  failed?: boolean;
  prompts?: string[];
  turnCount?: number;
  method?: string;
  judgeControlsPassed?: boolean;
  truncated?: boolean;
  workflowFallbacks?: number;
  toolErrorCount?: number;
  taskSuccessScore: number;
  latencyMs: number;
};

// Compare against the actual planned script, including on replay of historical batches.
export function completeScript(prompts: unknown, traces: unknown, count: number | undefined) {
  if (!Array.isArray(prompts) || !count || prompts.length !== count ||
      !Array.isArray(traces) || traces.length !== count) return undefined;
  for (const [i, turn] of traces.entries()) {
    if (turn?.status !== "succeeded" || turn.turnNumber !== i + 1 ||
        typeof prompts[i] !== "string" || !prompts[i].trim() ||
        turn.userPrompt !== prompts[i] || typeof turn.assistantResponse !== "string" ||
        !turn.assistantResponse.trim()) return undefined;
  }
  return prompts as string[];
}

function sameProfile(a?: BenchmarkModelProfile, b?: BenchmarkModelProfile) {
  return !!a && !!b && a.baseline === b.baseline && a.draft === b.draft &&
    a.verifier === b.verifier && a.judge === b.judge;
}

export function matchedTask(a: WorkflowEvidence, b: WorkflowEvidence) {
  return !!a.taskId && a.taskId === b.taskId && a.mode !== b.mode &&
    !!a.benchmarkId && a.benchmarkId === b.benchmarkId && !!a.provider && a.provider === b.provider &&
    !a.failed && !b.failed && !!a.locale && a.locale === b.locale &&
    a.taskVersion === b.taskVersion && sameProfile(a.modelProfile, b.modelProfile) &&
    !!a.prompts?.length && a.prompts.length === b.prompts?.length &&
    a.prompts.every((prompt, i) => prompt === b.prompts?.[i]);
}

export function cleanLiveEvidence(rows: WorkflowEvidence[]) {
  const profile = rows[0]?.modelProfile;
  return !!profile && ["openai", "siliconflow", "local"].includes(rows[0].provider ?? "") &&
    !Object.values(modelRoleConflicts(profile, true)).some(Boolean) &&
    rows.every(r => r.method === "llm_judge" && r.judgeControlsPassed !== false && !r.truncated &&
      (r.provider !== "local" || r.judgeControlsPassed === true) &&
      r.workflowFallbacks === 0 && r.toolErrorCount === 0);
}

export function assessComparison(rows: WorkflowEvidence[], locale: Locale): BenchmarkVerificationSummary {
  const t = translate(locale);
  const first = rows[0];
  const planned = first?.plannedTaskIds ?? [...new Set(rows.map(r => r.taskId))];
  const paired = first && planned.length > 0 && new Set(planned).size === planned.length &&
    rows.length === planned.length * 2 && rows.every(r =>
      r.expectedRunCount === rows.length && r.locale === first.locale &&
      r.benchmarkId === first.benchmarkId && r.provider === first.provider &&
      sameProfile(r.modelProfile, first.modelProfile) &&
      JSON.stringify(r.plannedTaskIds) === JSON.stringify(first.plannedTaskIds) &&
      Number.isFinite(r.latencyMs) && r.latencyMs >= 0 &&
      Number.isFinite(r.taskSuccessScore) && r.taskSuccessScore >= 0 && r.taskSuccessScore <= 1
    ) && planned.every(id => {
      const pair = rows.filter(row => row.taskId === id);
      return pair.length === 2 && matchedTask(pair[0], pair[1]);
    });
  if (!paired || !first.modelProfile) {
    return {
      status: "FAIL", tone: "destructive",
      title: t("Incomplete comparison", "对照不完整"),
      message: t(
        "Check the run plan and any failed turns. Each task needs one complete run per workflow with the same prompts, language, provider and model settings.",
        "请核对计划和失败轮次。每题须在两种工作流下各完成一次，题面、语言、服务商和模型配置须一致。",
      ),
    };
  }
  if (first.provider === "lab_sim") {
    return {
      status: "PARTIAL", tone: "secondary",
      title: t("Workflow check complete", "流程检查完成"),
      message: t(
        "Lab Sim estimates time and cost. Repeat these tasks on a live provider to measure speed.",
        "Lab Sim 的耗时和费用均为估算值。请使用在线模型复测这些任务，验证能否提速。",
      ),
    };
  }
  const roles = modelRoleConflicts(first.modelProfile, rows.some(r => r.method === "llm_judge"));
  if (rows.some(r => r.judgeControlsPassed === false || r.truncated)) {
    return {
      status: "PARTIAL", tone: "default",
      title: t("Quality needs review", "回答质量待复核"),
      message: t(
        "The judge failed a control or a model response was cut short. Review the answers before interpreting the scores.",
        "裁判未通过对照题或生成内容出现截断。请先复核原始回答，再解读分数。",
      ),
    };
  }
  if (roles.baselineMismatch || roles.sameDraft || roles.judgeOverlap) {
    return {
      status: "PARTIAL", tone: "default",
      title: t("Check the model roles", "需核对模型分工"),
      message: t(
        "Use the same model to answer directly and verify. Choose separate models for drafting and judging to isolate the workflow change.",
        "单代理与校验应使用同一模型，起草和评分各用独立模型，才能单独判断工作流变化的影响。",
      ),
    };
  }
  if (!cleanLiveEvidence(rows)) {
    return {
      status: "PARTIAL", tone: "default",
      title: t("Review the evidence", "需复核评分或工具调用"),
      message: t(
        "Check for missing evidence, rule scores, fallbacks or tool errors. A live comparison requires the same independent judge on every run.",
        "请检查证据缺失、规则评分、回退和工具错误。在线对照要求全批次使用同一独立裁判。",
      ),
    };
  }
  // Each pair has identical turn counts, so the same totals determine both latency comparisons.
  // Scores are recorded to three decimals. Compare integer sums before display rounding.
  const latencyDelta = rows.reduce((sum, r) => sum + (r.mode === "baseline" ? -1 : 1) * r.latencyMs, 0);
  const scoreDelta = rows.reduce((sum, r) => sum + (r.mode === "baseline" ? -1 : 1) * Math.round(1000 * r.taskSuccessScore), 0);
  if (latencyDelta < 0 && scoreDelta >= -30 * planned.length) {
    return {
      status: "PASS", tone: "secondary",
      title: t("Comparison criteria met", "达到对照标准"),
      message: t(
        "The experimental workflow cut average latency per run and per turn, with at most a three-point drop in mean score. Repeat the test to check consistency.",
        "实验组降低了每次运行和每轮的平均时延，平均得分降幅未超过 3 个百分点。可再运行几次验证稳定性。",
      ),
    };
  }
  return {
    status: "PARTIAL", tone: "default",
    title: t("Comparison criteria unmet", "未达到对照标准"),
    message: t(
      "The experimental workflow must reduce average latency per run and per turn while keeping the mean score within three percentage points of the baseline or higher.",
      "实验组的平均总时延和每轮时延都需要下降，且平均得分相较单模型最多下降 3 个百分点。",
    ),
  };
}

export function summarizeBenchmarkVerification(
  input: BenchmarkRunnerResult,
  locale: Locale = input.locale,
): BenchmarkVerificationSummary {
  const { provider, benchmarkId, results, aggregates, plannedTaskIds } = input;
  const tasks = getBenchmarkTasks(input.locale);
  if (aggregates.length !== 2 || !["baseline", "draft_verifier"].every(mode =>
    aggregates.find(a => a.mode === mode)?.runCount === plannedTaskIds.length
  )) return assessComparison([], locale);
  return assessComparison(results.map(row => {
    const task = tasks.find(t => t.id === row.taskId);
    const prompts = task ? [task.initialPrompt, ...task.followUpTurns] : input.plannedPrompts?.[row.taskId];
    return {
      ...row,
      failed: row.status !== "succeeded" || !row.outputText.trim() ||
        row.provider !== provider || row.benchmarkId !== benchmarkId || row.locale !== input.locale,
      plannedTaskIds,
      expectedRunCount: plannedTaskIds.length * 2,
      modelProfile: input.modelProfile,
      prompts: prompts && completeScript(prompts, row.turnTraces, row.turnCount),
      method: row.metrics.evaluationFallback ? "fallback" : row.metrics.evaluationMethod,
      judgeControlsPassed: row.metrics.judgeControlsPassed,
      truncated: row.turnTraces.some(t => t.modelCalls?.some(c => c.truncated)),
      ...incidentCounts(row.turnTraces, row.toolErrorCount, row.metrics.workflowFallbacks.length),
      latencyMs: row.metrics.latencyMs,
      taskSuccessScore: row.metrics.taskSuccessScore,
    };
  }), locale);
}
