import type { AgentMode, RunStatus, ToolCallStatus } from "@prisma/client";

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

function modeLabel(workflow: WorkflowMode, inputMode: string | undefined) {
  if (inputMode === "baseline" || workflow === "baseline") {
    return "单代理";
  }
  if (inputMode === "draft_verifier" || workflow === "draft_verifier") {
    return "草稿 + 校验";
  }
  return "其他";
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
}): RunDetailViewModel {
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
      verifierReason: summaryVerifierReason ?? "未记录详细审校说明。",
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
    name: row.name,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    workflowMode,
    modeLabel: modeLabel(workflowMode, inputMode),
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
        typeof inputRec?.taskTitle === "string"
          ? inputRec.taskTitle
          : row.benchmarkTask?.title,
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

  vm.productInterpretation = buildProductInterpretation(vm);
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

export function buildTimelineSteps(vm: RunDetailViewModel): TimelineStep[] {
  const steps: TimelineStep[] = [];

  if (vm.turnTraces.length > 0) {
    for (const trace of vm.turnTraces) {
      const turnMeta = [
        `第 ${trace.turnNumber} 轮`,
        trace.status === "succeeded" ? "成功" : "失败",
        `${trace.latencyMs} ms`,
      ].join(" · ");

      steps.push({
        kind: "user",
        title: `用户输入 · Turn ${trace.turnNumber}`,
        body: trace.userPrompt || "（未记录用户输入）",
        meta: turnMeta,
      });

      steps.push({
        kind: "final",
        title: `助手输出 · Turn ${trace.turnNumber}`,
        body: trace.assistantResponse || "（未记录助手输出）",
        meta: [
          `${trace.totalTokens} tokens`,
          `${trace.toolCallCount} tools`,
          trace.draftAccepted === null
            ? null
            : trace.draftAccepted
              ? "draft accepted"
              : "draft revised",
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }

    return steps;
  }

  const userBody =
    vm.userPrompt?.trim() ||
    (vm.rawInput ? JSON.stringify(vm.rawInput, null, 2) : "（未记录用户输入）");

  steps.push({
    kind: "user",
    title: "用户输入",
    body: userBody,
    meta: vm.benchmarkMeta.taskTitle ? `任务：${vm.benchmarkMeta.taskTitle}` : undefined,
  });

  if (vm.draftVerifier && vm.draftVerifier.draftAnswer.trim()) {
    const plan =
      vm.draftVerifier.draftPlan.length > 0
        ? `\n\n计划：\n${vm.draftVerifier.draftPlan.map((item, index) => `${index + 1}. ${item}`).join("\n")}`
        : "";
    const tools =
      vm.draftVerifier.expectedToolCalls.length > 0
        ? `\n\n预计工具：${vm.draftVerifier.expectedToolCalls.join(", ")}`
        : "";

    steps.push({
      kind: "draft",
      title: "草稿阶段",
      body: `${vm.draftVerifier.draftAnswer}${plan}${tools}`,
      meta:
        vm.draftVerifier.draftLatencyMs != null
          ? `草稿耗时 ${vm.draftVerifier.draftLatencyMs} ms`
          : undefined,
    });
  }

  for (const call of vm.toolCalls) {
    const ok = call.status === "SUCCEEDED";
    steps.push({
      kind: "tool",
      title: `工具 · ${call.toolName}`,
      body: summarizeToolCall(call),
      meta: `${ok ? "成功" : "失败"}${call.latencyMs != null ? ` · ${call.latencyMs} ms` : ""}`,
    });
  }

  if (vm.workflowMode === "draft_verifier") {
    if (vm.draftVerifier) {
      const reason = vm.draftVerifier.verifierReason.trim();
      steps.push({
        kind: "verifier",
        title: "审校阶段",
        body: reason || `未记录详细审校说明，当前决策：${vm.draftVerifier.verifierDecision}`,
        meta: [
          `决策：${vm.draftVerifier.verifierDecision}`,
          `置信度 ${Math.round(vm.draftVerifier.confidenceScore * 100)}%`,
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
        title: "审校摘要",
        body:
          vm.summaryHints.verifierReason?.trim() ||
          "摘要中仅保留了审校决策，没有更详细的原因。",
        meta: vm.summaryHints.verifierDecision
          ? `决策：${vm.summaryHints.verifierDecision}`
          : undefined,
      });
    }
  }

  const finalText =
    vm.finalAnswer?.trim() ||
    (vm.status === "SUCCEEDED" ? "（无文本输出）" : "（运行未成功完成）");

  steps.push({
    kind: "final",
    title: "最终回答",
    body: finalText,
    meta: vm.errorMessage ? `错误：${vm.errorMessage}` : undefined,
  });

  return steps;
}

function summarizeToolCall(call: ToolCallView): string {
  const parts: string[] = [];
  if (call.input !== undefined && call.input !== null) {
    parts.push(`输入：${safeJson(call.input)}`);
  }
  if (call.output !== undefined && call.output !== null) {
    parts.push(`输出：${safeJson(call.output)}`);
  }
  if (call.error !== undefined && call.error !== null) {
    parts.push(`错误：${safeJson(call.error)}`);
  }
  return parts.length > 0 ? parts.join("\n\n") : "（无详细负载）";
}

function safeJson(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function buildProductInterpretation(vm: RunDetailViewModel): string[] {
  const lines: string[] = [];

  const successPct =
    vm.taskSuccessScore != null ? Math.round(vm.taskSuccessScore * 100) : null;

  if (vm.status === "SUCCEEDED" && vm.taskSuccessLabel === "strong") {
    lines.push(
      `这次运行表现较好（任务成功分约 ${successPct ?? "-"}%），可作为当前配置的稳定样本。`,
    );
  } else if (vm.status === "SUCCEEDED" && vm.taskSuccessLabel === "ok") {
    lines.push(
      `这次运行基本达标（任务成功分约 ${successPct ?? "-"}%），但在约束覆盖或细节完整度上仍有提升空间。`,
    );
  } else if (vm.status === "SUCCEEDED") {
    lines.push(
      `虽然运行状态为成功，但任务成功分偏低（约 ${successPct ?? "-"}%），说明答案稳定性仍不足。`,
    );
  } else {
    lines.push("这次运行没有成功完成，优先检查错误信息和工具调用失败项。");
  }

  if (vm.turnCount > 1) {
    lines.push(`本次任务包含 ${vm.turnCount} 轮交互，已具备真正的多轮评测记录。`);
  }

  if (vm.averageTurnLatencyMs != null) {
    lines.push(`平均每轮耗时约 ${formatDuration(vm.averageTurnLatencyMs)}。`);
  }

  if (vm.averageCompressionRatio != null) {
    lines.push(`上下文压缩率约 ${Math.round(vm.averageCompressionRatio * 100)}%，压缩越低表示工作记忆替代了更多完整历史。`);
  }

  if (vm.verifierEscalationRate != null) {
    lines.push(`Verifier 升级率约 ${Math.round(vm.verifierEscalationRate * 100)}%，可用于判断草稿阶段是否真正拦住了大部分轮次。`);
  }

  if (vm.latencyMs != null) {
    const ok = vm.latencyMs <= LATENCY_OK_MS;
    lines.push(
      ok
        ? `端到端耗时约 ${formatDuration(vm.latencyMs)}，在当前参考阈值（<= ${LATENCY_OK_MS / 1000}s）内。`
        : `端到端耗时约 ${formatDuration(vm.latencyMs)}，高于当前参考阈值（${LATENCY_OK_MS / 1000}s）。`,
    );
  } else {
    lines.push("暂未记录可靠耗时，建议在 benchmark 链路中确保写入 latency 指标。");
  }

  if (vm.toolCallCount === 0) {
    lines.push("本次未调工具；如果任务依赖外部信息，这通常意味着纯生成回答。");
  } else if ((vm.toolErrorRate ?? 0) <= 0.05) {
    lines.push(
      `工具链路整体稳定（${vm.toolErrorCount}/${vm.toolCallCount} 失败，错误率约 ${Math.round((vm.toolErrorRate ?? 0) * 100)}%）。`,
    );
  } else {
    lines.push(
      `工具调用存在明显摩擦（错误率约 ${Math.round((vm.toolErrorRate ?? 0) * 100)}%），可能拖累成功率与时延。`,
    );
  }

  if (vm.workflowMode === "draft_verifier") {
    if (vm.draftVerifier?.draftAccepted === true) {
      lines.push("草稿被接受，说明 spec workflow 在当前任务上确实承担了部分加速作用。");
    } else if (vm.draftVerifier?.draftAccepted === false) {
      lines.push("草稿未被直接接受，说明 verifier 仍然参与了显著修订。");
    } else if (vm.summaryHints.draftAcceptanceRate != null) {
      lines.push(
        `指标中的草稿接受率约 ${Math.round(vm.summaryHints.draftAcceptanceRate * 100)}%，可用于判断草稿阶段命中程度。`,
      );
    }
  } else if (vm.workflowMode === "baseline") {
    lines.push("单代理模式适合作为对照组，用来和 spec workflow 比较质量、速度与成本。");
  }

  return lines;
}

function formatDuration(ms: number) {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)} s (${ms.toLocaleString()} ms)`;
  }
  return `${ms} ms`;
}
