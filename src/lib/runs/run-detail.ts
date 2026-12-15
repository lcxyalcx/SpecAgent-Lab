import { translate, type Locale } from "@/lib/locale";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import type { AgentMode, RunStatus, ToolCallStatus } from "@prisma/client";

export function formatDecision(value: string, locale: Locale) {
  const t = translate(locale);
  if (value === "accept") return t("Accept", "通过");
  if (value === "revise") return t("Revise", "修改");
  if (value === "reject") return t("Reject", "拒绝");
  return value;
}

function formatTaskTitle(value: string | undefined, locale: Locale) {
  if (!value) return value;
  const other = getBenchmarkTasks(locale === "zh" ? "en" : "zh")
    .find((task) => task.title === value || task.id === value);
  return other ? getBenchmarkTasks(locale).find((task) => task.id === other.id)?.title ?? value : value;
}

// Only translate known system labels and task titles. Saved prompts and responses remain verbatim.
export function formatRunName(value: string, locale: Locale) {
  const t = translate(locale);
  const single = t("Single agent", "单代理");
  const draft = t("Draft and verify", "草稿加校验");
  if (value === "Playground baseline run") return t("Playground · Single agent", "试用台 · 单代理");
  if (value === "Playground draft-verifier run") return t("Playground · Draft and verify", "试用台 · 草稿加校验");
  return value.split(" · ").map((part) => {
    if (["Playground", "试用台"].includes(part)) return t("Playground", "试用台");
    if (["baseline", "Single agent", "单代理"].includes(part)) return single;
    if (["draft_verifier", "draft-verifier", "Draft + verify", "Draft and verify", "草稿加校验"].includes(part)) return draft;
    return formatTaskTitle(part, locale);
  }).join(" · ");
}

export type WorkflowMode = "baseline" | "draft_verifier" | "other";

export type TimelineStepKind =
  | "user"
  | "draft"
  | "tool"
  | "verifier"
  | "final"
  | "note";

export type TimelineStep = {
  kind: TimelineStepKind;
  title: string;
  body: string;
  meta?: string;
};

export type RuntimeContextView = {
  strategy: string | null;
  turnNumber: number;
  promptChars: number | null;
  fullHistoryChars: number | null;
  recentContextChars: number | null;
  workingMemoryChars: number | null;
  compressionRatio: number | null;
  notes: string[];
  workingMemory: string | null;
};

export type TurnTraceView = {
  turnNumber: number;
  userPrompt: string;
  assistantResponse: string;
  status: "succeeded" | "failed";
  latencyMs: number;
  toolCallCount: number;
  toolErrorCount: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  draftAccepted: boolean | null;
  verifierDecision: string | null;
  confidenceScore: number | null;
  context: RuntimeContextView;
};

export type DraftVerifierView = {
  draftAnswer: string;
  draftPlan: string[];
  expectedToolCalls: string[];
  draftLatencyMs?: number;
  verifierDecision: string;
  verifierReason: string;
  confidenceScore: number;
  verifierLatencyMs?: number;
  draftAccepted: boolean | null;
};

export type ToolCallView = {
  id: string;
  sequence: number;
  toolName: string;
  status: ToolCallStatus;
  latencyMs: number | null;
  input: unknown;
  output: unknown;
  error: unknown;
};

export type RunDetailViewModel = {
  id: string;
  name: string;
  status: RunStatus;
  createdAt: string;
  workflowMode: WorkflowMode;
  modeLabel: string;
  agentMode: AgentMode;
  modelsLabel: string;
  summaryHints: {
    draftAccepted: boolean | null;
    verifierReason: string | null;
    verifierDecision: string | null;
    draftAcceptanceRate: number | null;
  };
  benchmarkMeta: {
    benchmarkId?: string;
    taskTitle?: string;
    category?: string;
    difficulty?: string | number;
  };
  userPrompt: string | null;
  systemPrompt: string | null;
  enabledTools: unknown;
  rawInput: unknown;
  finalAnswer: string | null;
  rawOutput: unknown;
  errorMessage: string | null;
  latencyMs: number | null;
  costUsd: number | null;
  taskSuccessScore: number | null;
  taskSuccessLabel: "strong" | "ok" | "weak" | "unknown";
  toolErrorRate: number | null;
  toolCallCount: number;
  toolErrorCount: number;
  evaluationMethod: string | null;
  evaluationExplanation: string | null;
  reasoningQualityScore: number | null;
  constraintSatisfactionScore: number | null;
  toolUseScore: number | null;
  draftVerifier: DraftVerifierView | null;
  toolCalls: ToolCallView[];
  turnTraces: TurnTraceView[];
  workingMemory: string | null;
  productInterpretation: string[];
  turnCount: number;
  averageTurnLatencyMs: number | null;
  averageTurnTokens: number | null;
  averageCompressionRatio: number | null;
  verifierEscalationRate: number | null;
};

function firstNumber(...candidates: unknown[]): number | null {
  for (const value of candidates) {
    if (typeof value === "number" && !Number.isNaN(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const n = Number(value);
      if (!Number.isNaN(n)) {
        return n;
      }
    }
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function workflowFromAgentMode(mode: AgentMode): WorkflowMode {
  if (mode === "BASELINE") {
    return "baseline";
  }
  if (mode === "DRAFT_VERIFIER") {
    return "draft_verifier";
  }
  return "other";
}

function normalizeDifficulty(value: unknown): string | number | undefined {
  if (typeof value === "string" || typeof value === "number") {
    return value;
  }
  return undefined;
}

function modeLabel(workflow: WorkflowMode, inputMode: string | undefined, locale: Locale) {
  const t = translate(locale);
  if (inputMode === "baseline" || workflow === "baseline") {
    return t("Single agent", "单代理");
  }
  if (inputMode === "draft_verifier" || workflow === "draft_verifier") {
    return t("Draft and verify", "草稿加校验");
  }
  return t("Other", "其他");
}

function parseContext(value: unknown, fallbackTurnNumber: number): RuntimeContextView {
  const record = asRecord(value);
  return {
    strategy: typeof record?.strategy === "string" ? record.strategy : null,
    turnNumber: firstNumber(record?.turnNumber, fallbackTurnNumber) ?? fallbackTurnNumber,
    promptChars: firstNumber(record?.promptChars),
    fullHistoryChars: firstNumber(record?.fullHistoryChars),
    recentContextChars: firstNumber(record?.recentContextChars),
    workingMemoryChars: firstNumber(record?.workingMemoryChars),
    compressionRatio: firstNumber(record?.compressionRatio),
    notes: asStringArray(record?.notes),
    workingMemory:
      typeof record?.workingMemory === "string" && record.workingMemory.trim() !== ""
        ? record.workingMemory
        : null,
  };
}

function parseTurnTrace(value: unknown, index: number): TurnTraceView | null {
  const record = asRecord(value);
  if (!record) {
    return null;
  }

  const turnNumber = firstNumber(record.turnNumber, index + 1) ?? index + 1;
  const status =
    record.status === "failed" || record.status === "succeeded"
      ? record.status
      : "succeeded";

  return {
    turnNumber,
    userPrompt: typeof record.userPrompt === "string" ? record.userPrompt : "",
    assistantResponse:
      typeof record.assistantResponse === "string" ? record.assistantResponse : "",
    status,
    latencyMs: firstNumber(record.latencyMs) ?? 0,
    toolCallCount: firstNumber(record.toolCallCount) ?? 0,
    toolErrorCount: firstNumber(record.toolErrorCount) ?? 0,
    inputTokens: firstNumber(record.inputTokens) ?? 0,
    outputTokens: firstNumber(record.outputTokens) ?? 0,
    totalTokens: firstNumber(record.totalTokens) ?? 0,
    estimatedCostUsd: firstNumber(record.estimatedCostUsd) ?? 0,
    draftAccepted:
      typeof record.draftAccepted === "boolean" ? record.draftAccepted : null,
    verifierDecision:
      typeof record.verifierDecision === "string" ? record.verifierDecision : null,
    confidenceScore: firstNumber(record.confidenceScore),
    context: parseContext(record.context, turnNumber),
  };
}

function parseTurnTraces(value: unknown): TurnTraceView[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item, index) => parseTurnTrace(item, index))
    .filter((item): item is TurnTraceView => item !== null);
}

export function buildRunDetailViewModel(row: {
  id: string;
  name: string;
  status: RunStatus;
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  input: unknown;
  output: unknown;
  summary: unknown;
  metrics: unknown;
  agentConfig: { mode: AgentMode; model: string; name: string };
  benchmarkTask: { title: string; category: string; difficulty: number } | null;
  toolCalls: Array<{
    id: string;
    sequence: number;
    toolName: string;
    status: ToolCallStatus;
    latencyMs: number | null;
    input: unknown;
    output: unknown;
    error: unknown;
  }>;
}, locale: Locale = "en"): RunDetailViewModel {
  const t = translate(locale);
  const inputRec = asRecord(row.input);
  const outputRec = asRecord(row.output);
  const summaryRec = asRecord(row.summary);
  const metricsRec = asRecord(row.metrics);

  const inputMode = typeof inputRec?.mode === "string" ? inputRec.mode : undefined;
  const workflowMode = workflowFromAgentMode(row.agentConfig.mode);

  const userPrompt =
    typeof inputRec?.userPrompt === "string"
      ? inputRec.userPrompt
      : typeof inputRec?.userRequest === "string"
        ? inputRec.userRequest
        : null;

  const systemPrompt =
    typeof inputRec?.systemPrompt === "string" ? inputRec.systemPrompt : null;

  const finalAnswer =
    typeof outputRec?.outputText === "string"
      ? outputRec.outputText
      : typeof outputRec?.finalAnswer === "string"
        ? outputRec.finalAnswer
        : null;

  const errorMessage =
    typeof outputRec?.error === "string" && outputRec.error.trim() !== ""
      ? outputRec.error
      : null;

  const latencyWindow =
    row.startedAt && row.finishedAt
      ? Math.max(0, row.finishedAt.getTime() - row.startedAt.getTime())
      : null;

  const latencyMs = firstNumber(
    metricsRec?.latencyMs,
    metricsRec?.averageLatencyMs,
    latencyWindow,
  );

  const costUsd = firstNumber(
    metricsRec?.estimatedCostUsd,
    metricsRec?.estimatedCostPerTaskUsd,
    metricsRec?.averageCostUsd,
  );

  const taskSuccessScore = firstNumber(
    metricsRec?.taskSuccessScore,
    metricsRec?.taskSuccessRate,
    summaryRec?.taskSuccessScore,
  );

  const toolErrorRate = firstNumber(metricsRec?.toolErrorRate);
  const toolCallCount = firstNumber(metricsRec?.toolCallCount) ?? row.toolCalls.length;
  const toolErrorCount =
    firstNumber(metricsRec?.toolErrorCount) ??
    row.toolCalls.filter((toolCall) => toolCall.status !== "SUCCEEDED").length;

  const evaluationMethod =
    typeof metricsRec?.evaluationMethod === "string"
      ? metricsRec.evaluationMethod
      : typeof summaryRec?.evaluationMethod === "string"
        ? summaryRec.evaluationMethod
        : null;

  const evaluationExplanation =
    typeof metricsRec?.evaluationExplanation === "string"
      ? metricsRec.evaluationExplanation
      : typeof summaryRec?.evaluationExplanation === "string"
        ? summaryRec.evaluationExplanation
        : null;

  const summaryDraftAccepted =
    typeof summaryRec?.draftAccepted === "boolean" ? summaryRec.draftAccepted : null;
  const summaryVerifierReason =
    typeof summaryRec?.verifierReason === "string" ? summaryRec.verifierReason : null;
  const summaryVerifierDecision =
    typeof summaryRec?.verifierDecision === "string"
      ? summaryRec.verifierDecision
      : typeof summaryRec?.verifierDecision === "number"
        ? String(summaryRec.verifierDecision)
        : null;
  const metricsDraftAcceptance = firstNumber(metricsRec?.draftAcceptanceRate);
  const averageTurnLatencyMs = firstNumber(metricsRec?.averageTurnLatencyMs);
  const averageTurnTokens = firstNumber(metricsRec?.averageTurnTokens);
  const averageCompressionRatio = firstNumber(metricsRec?.averageCompressionRatio);
  const verifierEscalationRate = firstNumber(metricsRec?.verifierEscalationRate);

  const reasoningQualityScore = firstNumber(metricsRec?.reasoningQualityScore);
  const constraintSatisfactionScore = firstNumber(
    metricsRec?.constraintSatisfactionScore,
  );
  const toolUseScore = firstNumber(metricsRec?.toolUseScore);

  const draftRec = outputRec?.draft ? asRecord(outputRec.draft) : null;
  const verifierRec = outputRec?.verifier ? asRecord(outputRec.verifier) : null;

  let draftVerifier: DraftVerifierView | null = null;

  if (draftRec && verifierRec) {
    const draftAnswer =
      typeof draftRec.draftAnswer === "string" ? draftRec.draftAnswer : "";
    const draftPlan = asStringArray(draftRec.draftPlan);
    const expectedToolCalls = asStringArray(draftRec.expectedToolCalls);
    const verifierDecision =
      typeof verifierRec.decision === "string" ? verifierRec.decision : "-";
    const verifierReason =
      typeof verifierRec.reason === "string" ? verifierRec.reason : "-";
    const confidenceScore = firstNumber(verifierRec.confidenceScore) ?? 0;
    const draftLatencyMs = firstNumber(draftRec.latencyMs) ?? undefined;
    const verifierLatencyMs = firstNumber(verifierRec.latencyMs) ?? undefined;

    const draftAccepted =
      typeof summaryRec?.draftAccepted === "boolean"
        ? summaryRec.draftAccepted
        : typeof metricsRec?.draftAccepted === "boolean"
          ? metricsRec.draftAccepted
          : verifierDecision === "accept"
            ? true
            : verifierDecision === "reject"
              ? false
              : null;

    draftVerifier = {
      draftAnswer,
      draftPlan,
      expectedToolCalls,
      draftLatencyMs,
      verifierDecision,
      verifierReason,
      confidenceScore,
      verifierLatencyMs,
      draftAccepted,
    };
  } else if (
    workflowMode === "draft_verifier" &&
    (summaryVerifierReason || summaryVerifierDecision)
  ) {
    draftVerifier = {
      draftAnswer: "",
      draftPlan: [],
      expectedToolCalls: [],
      verifierDecision: summaryVerifierDecision ?? "-",
      verifierReason: summaryVerifierReason ?? t("No verifier notes saved.", "未保存审核说明。"),
      confidenceScore:
        firstNumber(summaryRec?.confidenceScore, metricsRec?.averageConfidenceScore) ?? 0,
      draftAccepted: summaryDraftAccepted,
    };
  }

  const toolCalls: ToolCallView[] = row.toolCalls.map((toolCall) => ({
    id: toolCall.id,
    sequence: toolCall.sequence,
    toolName: toolCall.toolName,
    status: toolCall.status,
    latencyMs: toolCall.latencyMs,
    input: toolCall.input,
    output: toolCall.output,
    error: toolCall.error,
  }));

  const turnTraces = parseTurnTraces(outputRec?.turnTraces);
  const turnCount =
    firstNumber(summaryRec?.turnCount, metricsRec?.turnCount, turnTraces.length) ?? 1;
  const workingMemory =
    typeof outputRec?.workingMemory === "string" && outputRec.workingMemory.trim() !== ""
      ? outputRec.workingMemory
      : turnTraces[turnTraces.length - 1]?.context.workingMemory ?? null;

  const vm: RunDetailViewModel = {
    id: row.id,
    name: formatRunName(row.name, locale),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    workflowMode,
    modeLabel: modeLabel(workflowMode, inputMode, locale),
    agentMode: row.agentConfig.mode,
    modelsLabel: row.agentConfig.model,
    summaryHints: {
      draftAccepted: summaryDraftAccepted,
      verifierReason: summaryVerifierReason,
      verifierDecision: summaryVerifierDecision,
      draftAcceptanceRate: metricsDraftAcceptance,
    },
    benchmarkMeta: {
      benchmarkId:
        typeof inputRec?.benchmarkId === "string" ? inputRec.benchmarkId : undefined,
      taskTitle:
        formatTaskTitle(typeof inputRec?.taskTitle === "string"
          ? inputRec.taskTitle
          : row.benchmarkTask?.title, locale),
      category:
        typeof inputRec?.category === "string"
          ? inputRec.category
          : row.benchmarkTask?.category,
      difficulty: normalizeDifficulty(inputRec?.difficulty ?? row.benchmarkTask?.difficulty),
    },
    userPrompt,
    systemPrompt,
    enabledTools: inputRec?.enabledTools ?? null,
    rawInput: row.input,
    finalAnswer,
    rawOutput: row.output,
    errorMessage,
    latencyMs,
    costUsd,
    taskSuccessScore: taskSuccessScore === null ? null : clamp01(taskSuccessScore),
    taskSuccessLabel: successLabel(taskSuccessScore, row.status),
    toolErrorRate: toolErrorRate === null ? null : clamp01(toolErrorRate),
    toolCallCount: Math.round(toolCallCount),
    toolErrorCount: Math.round(toolErrorCount),
    evaluationMethod,
    evaluationExplanation,
    reasoningQualityScore:
      reasoningQualityScore === null ? null : clamp01(reasoningQualityScore),
    constraintSatisfactionScore:
      constraintSatisfactionScore === null ? null : clamp01(constraintSatisfactionScore),
    toolUseScore: toolUseScore === null ? null : clamp01(toolUseScore),
    draftVerifier,
    toolCalls,
    turnTraces,
    workingMemory,
    productInterpretation: [],
    turnCount: Math.max(1, Math.round(turnCount)),
    averageTurnLatencyMs,
    averageTurnTokens,
    averageCompressionRatio:
      averageCompressionRatio === null ? null : clamp01(averageCompressionRatio),
    verifierEscalationRate:
      verifierEscalationRate === null ? null : clamp01(verifierEscalationRate),
  };

  vm.productInterpretation = buildProductInterpretation(vm, locale);
  return vm;
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}

function successLabel(
  score: number | null,
  status: RunStatus,
): RunDetailViewModel["taskSuccessLabel"] {
  if (score === null) {
    return status === "SUCCEEDED" ? "ok" : "unknown";
  }
  if (score >= 0.78) {
    return "strong";
  }
  if (score >= 0.55) {
    return "ok";
  }
  return "weak";
}

const LATENCY_OK_MS = 20_000;

export function buildTimelineSteps(vm: RunDetailViewModel, locale: Locale = "en"): TimelineStep[] {
  const t = translate(locale);
  const steps: TimelineStep[] = [];

  if (vm.turnTraces.length > 0) {
    for (const trace of vm.turnTraces) {
      const turnMeta = [
        t(`Turn ${trace.turnNumber}`, `第 ${trace.turnNumber} 轮`),
        trace.status === "succeeded" ? t("Succeeded", "成功") : t("Failed", "失败"),
        `${trace.latencyMs} ms`,
      ].join(" · ");

      steps.push({
        kind: "user",
        title: t(`User · Turn ${trace.turnNumber}`, `用户 · 第 ${trace.turnNumber} 轮`),
        body: trace.userPrompt || t("(no user prompt recorded)", "（未记录用户提示词）"),
        meta: turnMeta,
      });

      steps.push({
        kind: "final",
        title: t(`Assistant · Turn ${trace.turnNumber}`, `助手 · 第 ${trace.turnNumber} 轮`),
        body: trace.assistantResponse || t("(no response recorded)", "（未记录回答）"),
        meta: [
          `${trace.totalTokens} tokens`,
          t(`${trace.toolCallCount} tools`, `调用工具 ${trace.toolCallCount} 次`),
          trace.draftAccepted === null
            ? null
            : trace.draftAccepted
              ? t("draft accepted", "已采纳草稿")
              : t("draft revised", "已修改草稿"),
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }

    return steps;
  }

  const userBody =
    vm.userPrompt?.trim() ||
    (vm.rawInput ? JSON.stringify(vm.rawInput, null, 2) : t("(no user prompt recorded)", "（未记录用户提示词）"));

  steps.push({
    kind: "user",
    title: t("User prompt", "用户提示词"),
    body: userBody,
    meta: vm.benchmarkMeta.taskTitle ? t(`Task · ${vm.benchmarkMeta.taskTitle}`, `任务 · ${vm.benchmarkMeta.taskTitle}`) : undefined,
  });

  if (vm.draftVerifier && vm.draftVerifier.draftAnswer.trim()) {
    const plan =
      vm.draftVerifier.draftPlan.length > 0
        ? `\n\n${t("Plan", "计划")}\n${vm.draftVerifier.draftPlan.map((item, index) => `${index + 1}. ${item}`).join("\n")}`
        : "";
    const tools =
      vm.draftVerifier.expectedToolCalls.length > 0
        ? `\n\n${t("Planned tools", "计划调用的工具")} · ${vm.draftVerifier.expectedToolCalls.join(", ")}`
        : "";

    steps.push({
      kind: "draft",
      title: t("Draft", "草稿"),
      body: `${vm.draftVerifier.draftAnswer}${plan}${tools}`,
      meta:
        vm.draftVerifier.draftLatencyMs != null
          ? t(`Draft time ${vm.draftVerifier.draftLatencyMs} ms`, `起草耗时 ${vm.draftVerifier.draftLatencyMs} ms`)
          : undefined,
    });
  }

  for (const call of vm.toolCalls) {
    const ok = call.status === "SUCCEEDED";
    steps.push({
      kind: "tool",
      title: t(`Tool · ${call.toolName}`, `工具 · ${call.toolName}`),
      body: summarizeToolCall(call, locale),
      meta: `${ok ? t("Succeeded", "成功") : t("Failed", "失败")}${call.latencyMs != null ? ` · ${call.latencyMs} ms` : ""}`,
    });
  }

  if (vm.workflowMode === "draft_verifier") {
    if (vm.draftVerifier) {
      const reason = vm.draftVerifier.verifierReason.trim();
      steps.push({
        kind: "verifier",
        title: t("Verification", "审核"),
        body: reason || `${t("No review notes. Decision", "未记录审核说明，结论")} · ${formatDecision(vm.draftVerifier.verifierDecision, locale)}`,
        meta: [
          `${t("Decision", "审核结论")} · ${formatDecision(vm.draftVerifier.verifierDecision, locale)}`,
          t(`Confidence ${Math.round(vm.draftVerifier.confidenceScore * 100)}%`, `置信度 ${Math.round(vm.draftVerifier.confidenceScore * 100)}%`),
          vm.draftVerifier.verifierLatencyMs != null
            ? `${vm.draftVerifier.verifierLatencyMs} ms`
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    } else if (vm.summaryHints.verifierReason || vm.summaryHints.verifierDecision) {
      steps.push({
        kind: "verifier",
        title: t("Review summary", "审核摘要"),
        body:
          vm.summaryHints.verifierReason?.trim() ||
          t("Only the decision was saved.", "仅保存了审核结论。"),
        meta: vm.summaryHints.verifierDecision
          ? `${t("Decision", "审核结论")} · ${formatDecision(vm.summaryHints.verifierDecision, locale)}`
          : undefined,
      });
    }
  }

  const finalText =
    vm.finalAnswer?.trim() ||
    (vm.status === "SUCCEEDED" ? t("(no text returned)", "（未返回文本）") : t("(run failed)", "（运行失败）"));

  steps.push({
    kind: "final",
    title: t("Final answer", "最终回答"),
    body: finalText,
    meta: vm.errorMessage ? t(`Error · ${vm.errorMessage}`, `错误 · ${vm.errorMessage}`) : undefined,
  });

  return steps;
}

function summarizeToolCall(call: ToolCallView, locale: Locale): string {
  const t = translate(locale);
  const parts: string[] = [];
  if (call.input !== undefined && call.input !== null) {
    parts.push(t(`Input · ${safeJson(call.input)}`, `输入 · ${safeJson(call.input)}`));
  }
  if (call.output !== undefined && call.output !== null) {
    parts.push(t(`Output · ${safeJson(call.output)}`, `输出 · ${safeJson(call.output)}`));
  }
  if (call.error !== undefined && call.error !== null) {
    parts.push(t(`Error · ${safeJson(call.error)}`, `错误 · ${safeJson(call.error)}`));
  }
  return parts.length > 0 ? parts.join("\n\n") : t("(no payload recorded)", "（未记录调用内容）");
}

function safeJson(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function buildProductInterpretation(vm: RunDetailViewModel, locale: Locale = "en"): string[] {
  const t = translate(locale);
  const lines: string[] = [];

  const successPct =
    vm.taskSuccessScore != null ? Math.round(vm.taskSuccessScore * 100) : null;

  if (vm.status === "SUCCEEDED" && successPct === null) {
    lines.push(t("The run completed without a task score.", "运行已完成，未记录任务得分。"));
  } else if (vm.status === "SUCCEEDED" && vm.taskSuccessLabel === "strong") {
    lines.push(
      t(`This run scored ${successPct ?? "-"}%. Repeat it to assess consistency.`, `本次得分 ${successPct ?? "-"}%。可重复运行，检查结果是否稳定。`),
    );
  } else if (vm.status === "SUCCEEDED" && vm.taskSuccessLabel === "ok") {
    lines.push(
      t(`This run scored ${successPct ?? "-"}%. Check for missing requirements and incomplete answers.`, `本次得分 ${successPct ?? "-"}%。请检查回答是否完整、是否遗漏要求。`),
    );
  } else if (vm.status === "SUCCEEDED") {
    lines.push(
      t(`The run completed with a task score of ${successPct ?? "-"}%. Check the answer against the task.`, `本次运行已完成，任务得分 ${successPct ?? "-"}%。请对照任务要求检查回答。`),
    );
  } else {
    lines.push(t("The run did not finish. Review the errors and failed tool calls.", "运行未完成，请查看错误信息和失败的工具调用。"));
  }

  if (vm.turnCount > 1) {
    lines.push(t(`The conversation contains ${vm.turnCount} turns.`, `本次对话共 ${vm.turnCount} 轮。`));
  }

  if (vm.averageTurnLatencyMs != null) {
    lines.push(t(`Each turn took ${formatDuration(vm.averageTurnLatencyMs)} on average.`, `平均每轮耗时 ${formatDuration(vm.averageTurnLatencyMs)}。`));
  }

  if (vm.averageCompressionRatio != null) {
    lines.push(t(`The average context compression ratio was ${Math.round(vm.averageCompressionRatio * 100)}%.`, `上下文平均压缩率为 ${Math.round(vm.averageCompressionRatio * 100)}%。`));
  }

  if (vm.verifierEscalationRate != null) {
    lines.push(t(`The verifier escalation rate was ${Math.round(vm.verifierEscalationRate * 100)}%.`, `审核升级率为 ${Math.round(vm.verifierEscalationRate * 100)}%。`));
  }

  if (vm.latencyMs != null) {
    const ok = vm.latencyMs <= LATENCY_OK_MS;
    lines.push(
      ok
        ? t(`Total latency was ${formatDuration(vm.latencyMs)}, within the ${LATENCY_OK_MS / 1000}s target.`, `总耗时 ${formatDuration(vm.latencyMs)}，未超过 ${LATENCY_OK_MS / 1000} 秒的目标。`)
        : t(`Total latency was ${formatDuration(vm.latencyMs)}, above the ${LATENCY_OK_MS / 1000}s target.`, `总耗时 ${formatDuration(vm.latencyMs)}，超过 ${LATENCY_OK_MS / 1000} 秒的目标。`),
    );
  } else {
    lines.push(t("Latency was not recorded.", "未记录耗时。"));
  }

  if (vm.toolCallCount === 0) {
    lines.push(t("No tool calls were recorded.", "未记录工具调用。"));
  } else if ((vm.toolErrorRate ?? 0) <= 0.05) {
    lines.push(
      t(`${vm.toolErrorCount} of ${vm.toolCallCount} tool calls failed (${Math.round((vm.toolErrorRate ?? 0) * 100)}%).`, `共调用工具 ${vm.toolCallCount} 次，失败 ${vm.toolErrorCount} 次（${Math.round((vm.toolErrorRate ?? 0) * 100)}%）。`),
    );
  } else {
    lines.push(
      t(`${Math.round((vm.toolErrorRate ?? 0) * 100)}% of tool calls failed. Check whether errors affected the answer or latency.`, `工具调用失败率为 ${Math.round((vm.toolErrorRate ?? 0) * 100)}%。请检查错误是否影响回答或耗时。`),
    );
  }

  if (vm.workflowMode === "draft_verifier") {
    if (vm.draftVerifier?.draftAccepted === true) {
      lines.push(t("The verifier accepted the draft.", "审核模型采纳了草稿。"));
    } else if (vm.draftVerifier?.draftAccepted === false) {
      lines.push(t("The verifier did not accept the original draft.", "审核模型未采纳原始草稿。"));
    } else if (vm.summaryHints.draftAcceptanceRate != null) {
      lines.push(
        t(`The draft acceptance rate was ${Math.round(vm.summaryHints.draftAcceptanceRate * 100)}%.`, `草稿采纳率为 ${Math.round(vm.summaryHints.draftAcceptanceRate * 100)}%。`),
      );
    }
  } else if (vm.workflowMode === "baseline") {
    lines.push(t("Use this single-agent run as a baseline for quality, speed and cost.", "可将这次单代理运行作为质量、速度和费用的对比基准。"));
  }

  return lines;
}

function formatDuration(ms: number) {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)} s (${ms.toLocaleString()} ms)`;
  }
  return `${ms} ms`;
}
