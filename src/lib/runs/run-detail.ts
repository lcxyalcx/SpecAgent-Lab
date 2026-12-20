import { translate, type Locale } from "@/lib/locale";
import { getKnownModelProvider } from "@/lib/ai/catalog";
import type { ModelCallTrace } from "@/lib/agents/conversation";
import { z } from "zod";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import { finalRoute, readQualityCheck, readRoutingPolicy, readTurnRouting, routeCounts, workflowNames } from "@/lib/dashboard/routing";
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
export function formatRunName(value: string, locale: Locale, policy?: "difficulty", qualityGate?: boolean, capabilityRouting?: boolean) {
  const t = translate(locale);
  const { baseline: single, draft_verifier: draft } = workflowNames(t, policy, qualityGate, capabilityRouting);
  if (value === "Playground baseline run") return t("Playground · Single agent", "试用台 · 单代理");
  if (value === "Playground draft-verifier run") return t("Playground · Draft and verify", "试用台 · 草稿加校验");
  return value.split(" · ").map((part) => {
    if (["Playground", "试用台"].includes(part)) return t("Playground", "试用台");
    if (["Single model", "单模型"].includes(part)) return t("Single model", "单模型");
    if (["Capability routing", "胜任判断与双模型质检"].includes(part)) return t("Capability routing", "胜任判断与双模型质检");
    if (["Quality-gated routing", "质检动态路由"].includes(part)) return t("Quality-gated routing", "质检动态路由");
    if (["Difficulty routing", "按难度路由"].includes(part)) return policy ? draft : t("Difficulty routing", "按难度路由");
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
  status: "succeeded" | "failed" | "unknown";
  latencyMs: number | null;
  toolCallCount: number | null;
  toolErrorCount: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  estimatedCostUsd: number | null;
  modelCalls?: ModelCallTrace[];
  draftAccepted: boolean | null;
  verifierDecision: string | null;
  verifierEscalated: boolean | null;
  routing?: ReturnType<typeof readTurnRouting>;
  qualityCheck?: ReturnType<typeof readQualityCheck>;
  archivedCheck?: { escalated: boolean; reasons: string[]; candidate: string };
  fallbacks: string[];
  confidenceScore: number | null;
  context: RuntimeContextView;
};

export function formatTurnRoute(trace: TurnTraceView, locale: Locale) {
  const t = translate(locale);
  const check = trace.qualityCheck ?? trace.archivedCheck;
  if (trace.status === "failed") {
    if (check?.escalated) return t("Large-model retry failed", "大模型重答失败");
    if (trace.routing?.route === "small") return t("Small model failed", "小模型直答失败");
    if (trace.routing?.route === "large") return t("Large model failed", "大模型直答失败");
    if (trace.routing?.route === "review") return t("Review path failed", "二次校验路径失败");
    return trace.verifierEscalated
      ? t("Failed during review or rewrite", "送审后失败")
      : t("Turn failed", "本轮失败");
  }
  if (trace.status === "unknown") return t("Status unknown", "状态不明");
  if (check?.escalated && trace.routing?.route === "large") {
    return t("Large model → check → large model", "大模型 → 质检 → 大模型重答");
  }
  if (check?.escalated) return trace.routing?.route === "review"
    ? t("Review → check → large model", "二次校验 → 质检 → 大模型重答")
    : t("Small model → check → large model", "小模型 → 质检 → 大模型重答");
  if (trace.routing?.route === "small") return t("Small model directly", "小模型直答");
  if (trace.routing?.route === "large") return t("Large model directly", "大模型直答");
  if (trace.routing?.route === "review") {
    if (trace.fallbacks.includes("review_rewrite")) return t("Review failed · rewritten", "校验失败后改写");
    if (trace.draftAccepted) return t("Second pass · accepted", "二次校验 · 采纳");
    if (trace.draftAccepted === false) return t("Second pass · rewritten", "二次校验 · 改写");
    return t("Second-pass review", "二次校验");
  }
  if (trace.verifierEscalated === false && trace.draftAccepted) {
    return t("Accepted without review", "免审采纳");
  }
  if (trace.verifierEscalated) {
    if (trace.fallbacks.includes("review_rewrite")) return t("Review failed · rewritten", "校验失败后改写");
    if (trace.draftAccepted) return t("Accepted after review", "送审后采纳");
    if (trace.draftAccepted === false) return t("Rewritten after review", "送审后改写");
    return t("Sent for review", "已送审");
  }
  // A legacy acceptance flag alone cannot distinguish the two acceptance paths.
  if (trace.draftAccepted === true) return t("Accepted · review unknown", "已采纳，送审情况不明");
  if (trace.draftAccepted === false) return t("Draft not accepted", "未采纳草稿");
  return trace.verifierDecision ? formatDecision(trace.verifierDecision, locale) : "—";
}

export function formatFallback(code: string, locale: Locale) {
  const t = translate(locale);
  switch (code) {
    case "draft_json": return t("Retried the draft as JSON", "改用 JSON 重新起草");
    case "draft_text": return t("Retried the draft as plain text", "改用纯文本重新起草");
    case "review_json": return t("Retried the review as JSON", "改用 JSON 重新校验");
    case "review_rewrite": return t("Review failed, requested a rewrite", "校验失败，转为改写");
    case "local_provider": return t("Lab Sim uses rule-based scoring", "Lab Sim 使用规则评分");
    case "missing_credentials": return t("Missing judge credentials", "缺少裁判模型密钥");
    case "invalid_response": return t("Invalid judge response", "裁判返回的评分格式无效");
    case "request_failed": return t("Judge request failed", "裁判请求失败");
    default: return code;
  }
}

export type DraftVerifierView = {
  draftAnswer: string;
  draftPlan: string[];
  expectedToolCalls: string[];
  draftLatencyMs?: number;
  verifierDecision: string;
  verifierReason: string;
  confidenceScore: number | null;
  verifierLatencyMs?: number;
  draftAccepted: boolean | null;
};

export type ToolCallView = {
  id: string;
  rejectedCandidate?: boolean;
  sequence: number;
  turnNumber: number | null;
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
  routingPolicy?: "difficulty";
  qualityGate?: boolean;
  capabilityRouting?: boolean;
  routerVersion?: string;
  routingSummary?: ReturnType<typeof routeCounts>;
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
    taskId?: string;
    provider?: string;
    locale?: Locale;
    taskTitle?: string;
    category?: string;
    difficulty?: string | number;
  };
  dashboardHref: string;
  rerunHref: string | null;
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
  evaluationFallback: string | null;
  judgeControlsFailed?: boolean;
  judgeModel: string | null;
  workflowFallbacks: string[];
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

function firstString(...candidates: unknown[]) {
  return candidates.find((value): value is string => typeof value === "string" && Boolean(value.trim()));
}

function firstNumber(...candidates: unknown[]): number | null {
  for (const value of candidates) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "") {
      const n = Number(value);
      if (Number.isFinite(n)) {
        return n;
      }
    }
  }
  return null;
}

function measurement(value: unknown) {
  const n = firstNumber(value);
  return n !== null && n >= 0 ? n : null;
}

function count(value: unknown) {
  const n = measurement(value);
  return n !== null && Number.isSafeInteger(n) ? n : null;
}

function confidence(value: unknown) {
  const n = measurement(value);
  return n !== null && n <= 1 ? n : null;
}

const tokenCount = z.number().int().safe().nonnegative().nullable().default(null);
const modelCall = z.object({
  role: z.enum(["baseline", "small_direct", "large_direct", "large_fallback", "draft", "verifier", "rewrite", "judge"]),
  requestedModel: z.string().trim().min(1),
  responseModel: z.string().nullable().default(null),
  latencyMs: z.number().finite().nonnegative(),
  inputTokens: tokenCount,
  outputTokens: tokenCount,
  cachedInputTokens: tokenCount,
  stepCount: z.number().int().safe().nonnegative(),
  success: z.boolean(),
  truncated: z.boolean().optional(),
  usageMissing: z.boolean().default(true),
});

function readModelCalls(value: unknown): ModelCallTrace[] | undefined {
  if (!Array.isArray(value)) return;
  return value.flatMap(raw => {
    const result = modelCall.safeParse(raw);
    if (!result.success) return [];
    const call = result.data;
    // A failed attempt may still have billed steps. Preserve their recorded counts.
    if (call.inputTokens === null || call.outputTokens === null ||
      (call.cachedInputTokens !== null && call.cachedInputTokens > call.inputTokens)) {
      call.usageMissing = true;
    }
    return [call];
  });
}

// Strip provider settings from legacy records before serializing for the browser.
function publicInput(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(publicInput);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !/^(providerConfig|apiKey|baseURL|authorization|accessToken|credentials)$/i.test(key.replaceAll(/[-_]/g, "")))
    .map(([key, item]) => [key, publicInput(item)]));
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

function modeLabel(workflow: WorkflowMode, inputMode: string | undefined, locale: Locale, policy?: "difficulty", qualityGate?: boolean, capabilityRouting?: boolean) {
  const t = translate(locale);
  const names = workflowNames(t, policy, qualityGate, capabilityRouting);
  if (inputMode === "baseline" || workflow === "baseline") {
    return names.baseline;
  }
  if (inputMode === "draft_verifier" || workflow === "draft_verifier") {
    return names.draft_verifier;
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

  const turnNumber = count(record.turnNumber) || index + 1;
  const status =
    record.status === "failed" || record.status === "succeeded"
      ? record.status
      : "unknown";

  return {
    turnNumber,
    userPrompt: typeof record.userPrompt === "string" ? record.userPrompt : "",
    assistantResponse:
      typeof record.assistantResponse === "string" ? record.assistantResponse : "",
    status,
    latencyMs: measurement(record.latencyMs),
    toolCallCount: count(record.toolCallCount),
    toolErrorCount: count(record.toolErrorCount),
    inputTokens: count(record.inputTokens),
    outputTokens: count(record.outputTokens),
    totalTokens: count(record.totalTokens),
    estimatedCostUsd: measurement(record.estimatedCostUsd),
    modelCalls: readModelCalls(record.modelCalls),
    draftAccepted:
      typeof record.draftAccepted === "boolean" ? record.draftAccepted : null,
    verifierDecision:
      typeof record.verifierDecision === "string" ? record.verifierDecision : null,
    verifierEscalated:
      typeof record.verifierEscalated === "boolean" ? record.verifierEscalated : null,
    routing: readTurnRouting(record.routing),
    qualityCheck: readQualityCheck(record.qualityCheck),
    fallbacks: asStringArray(record.fallbacks),
    confidenceScore: confidence(record.confidenceScore),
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
  const rawInput = publicInput(row.input);
  const outputRec = asRecord(row.output);
  const summaryRec = asRecord(row.summary);
  const metricsRec = asRecord(row.metrics);

  const inputMode = typeof inputRec?.mode === "string" ? inputRec.mode : undefined;
  const workflowMode = workflowFromAgentMode(row.agentConfig.mode);
  const routingPolicy = readRoutingPolicy(inputRec);
  const qualityGate = routingPolicy && inputRec?.qualityGate === true ? true : undefined;
  const capabilityRouting = qualityGate && inputRec?.capabilityRouting === true ? true : undefined;
  const routed = routingPolicy === "difficulty" && workflowMode === "draft_verifier";
  const models = asRecord(inputRec?.modelProfile);
  const benchmarkId = firstString(summaryRec?.benchmarkId, inputRec?.benchmarkId);
  const taskId = firstString(summaryRec?.taskId, inputRec?.taskId);
  // The playground does not store a provider config when using server defaults.
  const modelsUsed = row.agentConfig.model.split(" -> ");
  const provider = firstString(
    summaryRec?.provider, inputRec?.provider, asRecord(inputRec?.providerConfig)?.provider,
  ) ?? (modelsUsed.every(model => getKnownModelProvider(model) === "lab_sim") ? "lab_sim" : undefined);
  const savedLocale = firstString(inputRec?.locale, summaryRec?.locale);
  const rerunHref = taskId && getBenchmarkTasks(locale).some(task => task.id === taskId)
    ? `/benchmark?task=${encodeURIComponent(taskId)}`
    : null;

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

  const storedTraces = Array.isArray(outputRec?.turnTraces) && outputRec.turnTraces.length
    ? outputRec.turnTraces : outputRec?.turnTrace ? [outputRec.turnTrace] : [];
  const turnTraces = parseTurnTraces(storedTraces);
  const turnCount = Math.max(1, storedTraces.length,
    count(summaryRec?.turnCount) ?? 0, count(metricsRec?.turnCount) ?? 0,
    turnTraces.reduce((n, trace) => Math.max(n, trace.turnNumber), 0));
  const complete = turnTraces.length === turnCount &&
    new Set(turnTraces.map(trace => trace.turnNumber)).size === turnCount;

  // Trace totals already include all attempts, tool steps and rescue calls.
  // Missing turns or measurements must not be treated as zeroes.
  function total(field: "latencyMs" | "estimatedCostUsd" | "totalTokens" | "toolCallCount" | "toolErrorCount") {
    if (!complete) return null;
    let sum = 0;
    for (const trace of turnTraces) {
      const value = trace[field];
      if (value === null) return null;
      sum += value;
    }
    return measurement(sum);
  }
  const traceLatencyMs = total("latencyMs");
  const traceTokens = total("totalTokens");
  const latencyWindow =
    row.startedAt && row.finishedAt
      ? measurement(row.finishedAt.getTime() - row.startedAt.getTime())
      : null;

  const latencyMs = measurement(metricsRec?.latencyMs) ?? measurement(metricsRec?.totalLatencyMs)
    ?? measurement(summaryRec?.latencyMs) ?? traceLatencyMs
    ?? measurement(metricsRec?.averageLatencyMs) ?? latencyWindow;

  // An explicit null means the run could not be priced. Do not substitute
  // another estimate or a subset of the calls from the same turn.
  const costUsd = metricsRec?.estimatedCostUsd === null ? null :
    measurement(metricsRec?.estimatedCostUsd) ?? measurement(summaryRec?.estimatedCostUsd)
      ?? total("estimatedCostUsd") ?? measurement(metricsRec?.estimatedCostPerTaskUsd)
      ?? measurement(metricsRec?.averageCostUsd);

  const judgeControlsFailed = metricsRec?.judgeControlsPassed === false;
  const taskSuccessScore = judgeControlsFailed ? null : firstNumber(
    metricsRec?.taskSuccessScore,
    metricsRec?.taskSuccessRate,
    summaryRec?.taskSuccessScore,
  );
  const dashboardHref = benchmarkId && provider
    ? `/dashboard?${new URLSearchParams({ batch: benchmarkId, provider })}`
    : taskSuccessScore != null && latencyMs != null
      ? `/dashboard?${new URLSearchParams({ run: row.id })}`
      : "/dashboard";

  const toolCallCount = count(metricsRec?.toolCallCount) ?? total("toolCallCount") ?? row.toolCalls.length;
  const toolErrorCount =
    count(metricsRec?.toolErrorCount) ?? total("toolErrorCount") ??
    row.toolCalls.filter((toolCall) => toolCall.status !== "SUCCEEDED").length;
  const toolErrorRate = firstNumber(metricsRec?.toolErrorRate)
    ?? (toolCallCount ? toolErrorCount / toolCallCount : null);

  const evaluationMethod = firstString(metricsRec?.evaluationMethod, summaryRec?.evaluationMethod) ?? null;
  const evaluationFallback = firstString(metricsRec?.evaluationFallback, summaryRec?.evaluationFallback) ?? null;
  const judgeModel = evaluationMethod === "llm_judge" || evaluationFallback
    ? firstString(asRecord(inputRec?.modelProfile)?.judge) ?? null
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
  const averageTurnLatencyMs = measurement(metricsRec?.averageTurnLatencyMs)
    ?? (traceLatencyMs === null ? null : Math.round(traceLatencyMs / turnCount));
  const averageTurnTokens = measurement(metricsRec?.averageTurnTokens)
    ?? (traceTokens === null ? null : Math.round(traceTokens / turnCount));
  const averageCompressionRatio = firstNumber(metricsRec?.averageCompressionRatio);
  const verifierEscalationRate = firstNumber(metricsRec?.verifierEscalationRate);

  const reasoningQualityScore = firstNumber(metricsRec?.reasoningQualityScore);
  const constraintSatisfactionScore = firstNumber(
    metricsRec?.constraintSatisfactionScore,
  );
  const toolUseScore = firstNumber(metricsRec?.toolUseScore);

  const draftRec = outputRec?.draft ? asRecord(outputRec.draft) : null;
  const verifierRec = outputRec?.verifier ? asRecord(outputRec.verifier) : null;
  const finalTrace = turnTraces.find(trace => trace.turnNumber === turnCount);
  const routingSummary = routed ? routeCounts([{
    mode: workflowMode, turnCount,
    routes: turnTraces.map(trace => trace.status === "failed" ? "failed" :
      trace.status === "succeeded" ? finalRoute(trace.routing?.route, trace.qualityCheck?.escalated) : "unknown"),
  }]) : undefined;
  const finalReviewed = !routed || (finalTrace?.routing?.route === "review" && !finalTrace.qualityCheck?.escalated);
  const workflowFallbacks = [...new Set([
    ...asStringArray(metricsRec?.workflowFallbacks),
    ...turnTraces.flatMap(trace => trace.fallbacks),
  ])];

  let draftVerifier: DraftVerifierView | null = null;

  if (finalReviewed && draftRec && verifierRec) {
    const draftAnswer =
      typeof draftRec.draftAnswer === "string" ? draftRec.draftAnswer : "";
    const draftPlan = asStringArray(draftRec.draftPlan);
    const expectedToolCalls = asStringArray(draftRec.expectedToolCalls);
    const verifierDecision =
      typeof verifierRec.decision === "string" ? verifierRec.decision : "-";
    const verifierReason =
      typeof verifierRec.reason === "string" ? verifierRec.reason : "-";
    const confidenceScore = confidence(verifierRec.confidenceScore) ?? finalTrace?.confidenceScore ?? null;
    const draftLatencyMs = measurement(draftRec.latencyMs) ?? undefined;
    const verifierLatencyMs = measurement(verifierRec.latencyMs) ?? undefined;

    // The saved draft is from the final turn. The run summary uses every(turn => accepted).
    const draftAccepted = finalTrace?.draftAccepted ??
      (verifierDecision === "accept" ? true :
        verifierDecision === "reject" || verifierDecision === "revise" ? false :
          turnCount <= 1 ? summaryDraftAccepted : null);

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
    finalReviewed && workflowMode === "draft_verifier" &&
    (summaryVerifierReason || summaryVerifierDecision)
  ) {
    draftVerifier = {
      draftAnswer: "",
      draftPlan: [],
      expectedToolCalls: [],
      verifierDecision: summaryVerifierDecision ?? "-",
      verifierReason: summaryVerifierReason ?? t("No verifier notes saved.", "未保存审核说明。"),
      confidenceScore: finalTrace?.confidenceScore ?? confidence(summaryRec?.confidenceScore) ??
        (turnCount === 1 ? confidence(metricsRec?.averageConfidenceScore) : null),
      draftAccepted: finalTrace?.draftAccepted ?? (turnCount <= 1 ? summaryDraftAccepted : null),
    };
  }

  const toolCallTurns = Array.isArray(outputRec?.toolCallTurns) ? outputRec.toolCallTurns : [];
  const toolCallRejected = Array.isArray(outputRec?.toolCallRejected) ? outputRec.toolCallRejected : [];
  // Playground persists exactly one trace but no tool mapping array.
  const singleTurn = complete && turnCount === 1 && !toolCallTurns.length ? 1 : null;
  const toolCalls: ToolCallView[] = row.toolCalls.map((toolCall) => ({
    id: toolCall.id,
    sequence: toolCall.sequence,
    ...(toolCallRejected[toolCall.sequence - 1] === true && { rejectedCandidate: true }),
    // The mapping is indexed by the persisted sequence, not by fetch order.
    turnNumber: turnTraces.find(trace =>
      trace.turnNumber === toolCallTurns[toolCall.sequence - 1])?.turnNumber ?? singleTurn,
    toolName: toolCall.toolName,
    status: toolCall.status,
    latencyMs: toolCall.latencyMs,
    input: toolCall.input,
    output: toolCall.output,
    error: toolCall.error,
  }));

  const workingMemory =
    typeof outputRec?.workingMemory === "string" && outputRec.workingMemory.trim() !== ""
      ? outputRec.workingMemory
      : turnTraces[turnTraces.length - 1]?.context.workingMemory ?? null;

  const vm: RunDetailViewModel = {
    id: row.id,
    name: formatRunName(row.name, locale, routingPolicy, qualityGate, capabilityRouting),
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    workflowMode,
    modeLabel: modeLabel(workflowMode, inputMode, locale, routingPolicy, qualityGate, capabilityRouting),
    routingPolicy,
    qualityGate,
    capabilityRouting,
    routerVersion: firstString(inputRec?.routerVersion),
    routingSummary,
    agentMode: row.agentConfig.mode,
    modelsLabel: routed && typeof models?.draft === "string" && typeof models.verifier === "string"
      ? t(`Small · ${models.draft} / Large · ${models.verifier}`, `小模型 · ${models.draft} / 大模型 · ${models.verifier}`)
      : row.agentConfig.model,
    summaryHints: {
      draftAccepted: routed ? null : summaryDraftAccepted,
      verifierReason: finalReviewed ? summaryVerifierReason : null,
      verifierDecision: finalReviewed ? summaryVerifierDecision : null,
      draftAcceptanceRate: routed ? null : metricsDraftAcceptance,
    },
    benchmarkMeta: {
      benchmarkId,
      taskId,
      provider,
      locale: savedLocale === "zh" || savedLocale === "en" ? savedLocale : undefined,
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
    dashboardHref,
    rerunHref,
    userPrompt,
    systemPrompt,
    enabledTools: asRecord(rawInput)?.enabledTools ?? null,
    rawInput,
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
    evaluationFallback,
    judgeControlsFailed,
    judgeModel,
    workflowFallbacks,
    evaluationExplanation,
    reasoningQualityScore:
      judgeControlsFailed || reasoningQualityScore === null ? null : clamp01(reasoningQualityScore),
    constraintSatisfactionScore:
      judgeControlsFailed || constraintSatisfactionScore === null ? null : clamp01(constraintSatisfactionScore),
    toolUseScore: judgeControlsFailed || toolUseScore === null ? null : clamp01(toolUseScore),
    draftVerifier,
    toolCalls,
    turnTraces,
    workingMemory,
    productInterpretation: [],
    turnCount,
    averageTurnLatencyMs,
    averageTurnTokens,
    averageCompressionRatio,
    verifierEscalationRate: routingSummary ? routingSummary.largeRate :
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

export function buildTimelineSteps(vm: RunDetailViewModel, locale: Locale = "en"): TimelineStep[] {
  const t = translate(locale);
  const steps: TimelineStep[] = [];

  if (vm.turnTraces.length > 0) {
    for (const trace of vm.turnTraces) {
      const turnMeta = [
        t(`Turn ${trace.turnNumber}`, `第 ${trace.turnNumber} 轮`),
        trace.status === "succeeded" ? t("Succeeded", "成功") :
          trace.status === "failed" ? t("Failed", "失败") : t("Status unknown", "状态不明"),
        trace.latencyMs !== null ? `${trace.latencyMs} ms` : null,
      ].filter(Boolean).join(" · ");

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
          trace.totalTokens !== null ? `${trace.totalTokens} tokens` : null,
          trace.toolCallCount !== null ? t(`${trace.toolCallCount} tools`, `调用工具 ${trace.toolCallCount} 次`) : null,
          vm.workflowMode === "draft_verifier" ? formatTurnRoute(trace, locale) : null,
          ...trace.fallbacks.map(code => formatFallback(code, locale)),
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
          vm.draftVerifier.confidenceScore !== null
            ? t(`Confidence ${Math.round(vm.draftVerifier.confidenceScore * 100)}%`, `置信度 ${Math.round(vm.draftVerifier.confidenceScore * 100)}%`)
            : null,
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

  if (vm.status === "SUCCEEDED" && vm.judgeControlsFailed) {
    lines.push(t("The judge failed a control. Review the conversation directly.", "裁判未通过对照题，请直接复核逐轮回答。"));
  } else if (vm.status === "SUCCEEDED" && successPct === null) {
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
    lines.push(t(`On average, retained context was ${Math.round(vm.averageCompressionRatio * 100)}% of full history by character count.`, `按字符数计算，保留的上下文平均占完整历史的 ${Math.round(vm.averageCompressionRatio * 100)}%。`));
  }

  if (vm.routingSummary) {
    const { small, large, review, rescue } = vm.routingSummary.counts;
    if (vm.capabilityRouting) {
      const risks = vm.turnTraces.filter(turn => turn.qualityCheck?.finalReasons?.length).length;
      lines.push(t(
        `The small model answered ${small} turns directly and the large model answered ${large} directly. Both models were checked.`,
        `小模型直答 ${small} 轮，大模型直答 ${large} 轮。两种模型的回答均接受质检。`,
      ));
      if (risks) lines.push(t(`${risks} final answers still need review.`, `有 ${risks} 轮最终回答仍有风险，请复核。`));
    } else lines.push(t(
      `The small model answered ${small} turns directly, the large model answered ${large} directly, and ${review} turns used a second pass.`,
      `小模型直答 ${small} 轮，大模型直答 ${large} 轮，二次校验 ${review} 轮。`,
    ));
    if (vm.qualityGate) lines.push(t(
      `The large model answered ${rescue} more turns after quality checks. Their timing includes discarded answers.`,
      `另有 ${rescue} 轮在质检后由大模型重答，耗时包含被替换的回答。`,
    ));
  } else if (vm.verifierEscalationRate != null) {
    lines.push(t(`${Math.round(vm.verifierEscalationRate * 100)}% of turns went to the verifier.`, `有 ${Math.round(vm.verifierEscalationRate * 100)}% 的轮次送审。`));
  }

  if (vm.latencyMs != null) {
    lines.push(vm.benchmarkMeta.provider === "lab_sim"
      ? t(`Lab Sim estimated ${formatDuration(vm.latencyMs)} for this run.`, `Lab Sim 估算本次运行共耗时 ${formatDuration(vm.latencyMs)}。`)
      : t(`Total latency was ${formatDuration(vm.latencyMs)}.`, `总耗时为 ${formatDuration(vm.latencyMs)}。`));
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
    if (vm.summaryHints.draftAcceptanceRate != null) {
      lines.push(
        t(`Drafts were accepted in ${Math.round(vm.summaryHints.draftAcceptanceRate * 100)}% of turns, including drafts accepted after review.`, `草稿采纳率为 ${Math.round(vm.summaryHints.draftAcceptanceRate * 100)}%，包含送审后采纳的草稿。`),
      );
    }
  } else if (vm.workflowMode === "baseline") {
    lines.push(vm.routingPolicy === "difficulty"
      ? t("Compare quality, speed and cost against this single model.", "可将这次单模型运行作为质量、速度和费用的对比基准。")
      : t("Use this single-agent run as a baseline for quality, speed and cost.", "可将这次单代理运行作为质量、速度和费用的对比基准。"));
  }

  return lines;
}

function formatDuration(ms: number) {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)} s (${ms.toLocaleString()} ms)`;
  }
  return `${ms} ms`;
}
