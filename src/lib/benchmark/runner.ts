import { createHash, randomUUID } from "node:crypto";
import {
  AgentMode,
  type AgentConfig,
  type BenchmarkTask as PrismaBenchmarkTask,
  Prisma,
  RunStatus,
  ToolCallStatus,
} from "@prisma/client";

import {
  runBaselineAgent,
  type RunResult,
} from "@/lib/agents/baseline-agent";
import {
  type AgentTurnTrace,
  type ConversationMessage,
  updateWorkingMemory,
} from "@/lib/agents/conversation";
import { DIFFICULTY_VERSION, routeByDifficulty } from "@/lib/agents/difficulty-router";
import { QUALITY_GATE_VERSION } from "@/lib/agents/quality-gate";
import { checkAndRescue } from "@/lib/agents/quality-rescue";
import { CAPABILITY_VERSION, routeByCapability } from "@/lib/agents/capability-router";
import { ANSWER_CHECKS_VERSION } from "@/lib/agents/answer-checks";
import { checkBothModels } from "@/lib/agents/checked-answer";
import {
  runDraftVerifierAgent,
  type DraftVerifierRunResult,
} from "@/lib/agents/draft-verifier-agent";
import { evaluateBenchmarkRun, type BenchmarkEvaluationResult } from "@/lib/benchmark/evaluator";
import { configuredLivePrices, summarizeLiveCalls, type LivePrices } from "@/lib/benchmark/live-cost";
import {
  getBenchmarkTasks,
  type BenchmarkTaskDefinition,
} from "@/lib/benchmark/tasks";
import { translate, type Locale } from "@/lib/locale";
import { sanitizeApiProviderConfig } from "@/lib/ai/config";
import type { ApiProviderConfigInput } from "@/lib/ai/config";
import { isKnownModelCompatibleWithProvider, type AiProvider } from "@/lib/ai/catalog";
import { getAiProvider, getDefaultAgentModels, hasAiProviderCredentials } from "@/lib/ai/provider";
import {
  formatDatabaseError,
  getPrisma,
  withDatabaseTimeout,
} from "@/lib/db";
import { persistRunRecordToFile } from "@/lib/persistence/file-store";
import {
  buildStorageInfo,
  type StorageInfo,
} from "@/lib/persistence/state";

export type BenchmarkMode = "baseline" | "draft_verifier";
export type RoutingArm = "baseline" | "difficulty" | "quality";

export type BenchmarkModelProfile = {
  baseline: string;
  draft: string;
  verifier: string;
  judge: string;
};

export type BenchmarkRunnerInput = {
  locale?: Locale;
  taskIds: string[];
  /** CLI-only registered tasks, separate from the development library. */
  taskDefinitions?: BenchmarkTaskDefinition[];
  modes: BenchmarkMode[];
  /** When set, scores also come from an LLM judge (requires a configured model provider). */
  useLlmJudge?: boolean;
  providerConfig?: ApiProviderConfigInput;
  modelProfile?: Partial<BenchmarkModelProfile>;
  persistRuns?: boolean;
  databaseAvailable?: boolean;
  /** Alternate which workflow goes first across tasks in a paired experiment. */
  counterbalance?: boolean;
  routingPolicy?: "difficulty";
  qualityGate?: boolean;
  capabilityRouting?: boolean;
  toolPolicy?: "required" | "advisory";
  prices?: LivePrices;
  judgeControlsPassed?: boolean;
  onInference?: (phase: "start" | "end", taskId: string, mode: BenchmarkMode, arm?: RoutingArm) => void;
};

export type BenchmarkRunMetrics = {
  taskSuccessScore: number;
  reasoningQualityScore: number;
  constraintSatisfactionScore: number;
  toolUseScore: number;
  evaluationExplanation: string;
  evaluationMethod: "heuristic" | "llm_judge";
  evaluationFallback: BenchmarkEvaluationResult["fallbackReason"];
  workflowFallbacks: string[];
  judgeCall?: BenchmarkEvaluationResult["judgeCall"];
  judgeControlsPassed?: boolean;
  latencyMs: number;
  estimatedCostUsd: number | null;
  toolErrorRate: number;
  draftAcceptanceRate: number | null;
  averageConfidenceScore: number | null;
  averageTurnLatencyMs: number;
  averageTurnTokens: number;
  averageCompressionRatio: number | null;
  verifierEscalationRate: number | null;
};

export type BenchmarkRunRow = {
  locale: Locale;
  provider: AiProvider;
  benchmarkId: string;
  runId: string;
  persisted: boolean;
  taskId: string;
  taskTitle: string;
  category: BenchmarkTaskDefinition["category"];
  difficulty: BenchmarkTaskDefinition["difficulty"];
  mode: BenchmarkMode;
  status: "succeeded" | "failed";
  outputText: string;
  turnCount: number;
  turnTraces: AgentTurnTrace[];
  toolCalls: RunResult["toolCalls"];
  metrics: BenchmarkRunMetrics;
  toolCallCount: number;
  toolErrorCount: number;
  draftAccepted: boolean | null;
  verifierReason: string | null;
  error: string | null;
};

export type BenchmarkAggregateRow = {
  mode: BenchmarkMode;
  runCount: number;
  averageTaskSuccessScore: number;
  averageReasoningQualityScore: number;
  averageConstraintSatisfactionScore: number;
  averageToolUseScore: number;
  averageLatencyMs: number;
  averageEstimatedCostUsd: number | null;
  averageToolErrorRate: number;
  draftAcceptanceRate: number | null;
  averageConfidenceScore: number | null;
  averageTurnLatencyMs: number;
  averageTurnTokens: number;
  averageCompressionRatio: number | null;
  verifierEscalationRate: number | null;
};

export type BenchmarkRunnerResult = {
  routingPolicy?: "difficulty";
  qualityGate?: boolean;
  capabilityRouting?: boolean;
  plannedPrompts?: Record<string, string[]>;
  routerVersion?: string;
  plannedTaskIds: string[];
  locale: Locale;
  provider: AiProvider;
  benchmarkId: string;
  persisted: boolean;
  persistenceIssue: string | null;
  storage: StorageInfo;
  modelProfile: BenchmarkModelProfile;
  results: BenchmarkRunRow[];
  aggregates: BenchmarkAggregateRow[];
};

export async function runBenchmark(
  input: BenchmarkRunnerInput,
): Promise<BenchmarkRunnerResult> {
  return executeBenchmark(input);
}

// Balance position and order effects across each block of six scenarios.
const trialOrders: RoutingArm[][] = [
  ["baseline", "difficulty", "quality"], ["difficulty", "quality", "baseline"],
  ["quality", "baseline", "difficulty"], ["quality", "difficulty", "baseline"],
  ["difficulty", "baseline", "quality"], ["baseline", "quality", "difficulty"],
];

/** Two paired views over three physical runs. History stores the primary
 * pair only. The live experiment file also retains the frozen comparator. */
export async function runRoutingComparison(input: BenchmarkRunnerInput) {
  const comparator: BenchmarkRunRow[] = [];
  const previousGated = input.capabilityRouting === true;
  const quality = await executeBenchmark({ ...input, routingPolicy: "difficulty", qualityGate: true }, comparator);
  const results = [...quality.results.filter(r => r.mode === "baseline"), ...comparator];
  const difficulty: BenchmarkRunnerResult = {
    ...quality, qualityGate: previousGated, capabilityRouting: false,
    routerVersion: previousGated ? DIFFICULTY_VERSION + "+" + QUALITY_GATE_VERSION : DIFFICULTY_VERSION,
    results, aggregates: buildAggregates(results), persisted: false,
    storage: buildStorageInfo("none", undefined, quality.locale), persistenceIssue: null,
  };
  return { quality, difficulty };
}

async function executeBenchmark(
  input: BenchmarkRunnerInput, comparator?: BenchmarkRunRow[],
): Promise<BenchmarkRunnerResult> {
  const locale = input.locale ?? "en";
  const t = translate(locale);
  const provider = getAiProvider(input.providerConfig);
  const prices = provider === "lab_sim" ? undefined : input.prices ?? configuredLivePrices();
  if (!hasAiProviderCredentials(input.providerConfig)) throw new Error(t("Missing provider credentials.", "请先配置模型服务密钥。"));
  const useLlmJudge = input.useLlmJudge === true;
  const modelProfile = resolveBenchmarkModelProfile(
    input.providerConfig,
    input.modelProfile,
  );
  const benchmarkId = `bench_${randomUUID()}`;
  const routing = input.routingPolicy === "difficulty";
  const gated = input.qualityGate === true;
  const capability = input.capabilityRouting === true;
  if (capability && !gated) throw new Error(t("Capability routing requires checks on both models.", "胜任判断需要启用双模型质检。"));
  if (gated && (!routing || input.toolPolicy === "required")) {
    throw new Error(t("Quality checks require difficulty routing with optional tools.", "质检路由需要启用按难度路由并允许按需使用工具。"));
  }
  const routingMetadata = routing ? {
    routingPolicy: input.routingPolicy,
    ...(gated && { qualityGate: true }),
    ...(capability && { capabilityRouting: true }),
    routerVersion: capability ? CAPABILITY_VERSION + "+" + ANSWER_CHECKS_VERSION
      : gated ? DIFFICULTY_VERSION + "+" + QUALITY_GATE_VERSION : DIFFICULTY_VERSION,
  } : {};
  if (routing && (provider === "lab_sim" || input.modes.length !== 2 ||
      modelProfile.baseline !== modelProfile.verifier || modelProfile.baseline === modelProfile.draft ||
      (useLlmJudge && [modelProfile.baseline, modelProfile.draft].includes(modelProfile.judge)))) {
    throw new Error(t("Difficulty routing requires a live pair and distinct model roles.",
      "按难度路由需要真实模型成对运行，且大小模型与裁判须区分。"));
  }
  const tasks = (input.taskDefinitions ?? getBenchmarkTasks(locale)).filter((task) => input.taskIds.includes(task.id));
  const plannedTaskIds = tasks.map((task) => task.id);
  if (!tasks.length || tasks.length !== input.taskIds.length || new Set(plannedTaskIds).size !== tasks.length) {
    throw new Error(t("Expected a non-empty list of unique, known task IDs.", "请选择至少一个有效任务，任务不能重复。"));
  }
  if (!input.modes.length || new Set(input.modes).size !== input.modes.length ||
      input.modes.some(mode => mode !== "baseline" && mode !== "draft_verifier")) {
    throw new Error(t("Expected unique, valid benchmark modes.", "请选择有效且不重复的工作流。"));
  }
  if (Object.values(modelProfile).some(id => !isKnownModelCompatibleWithProvider(id, provider))) {
    throw new Error(t("Model and provider are incompatible.", "模型与服务商不匹配。"));
  }
  let persistenceIssue: string | null = null;
  const storageTargets = new Set<"database" | "file">();
  let persistenceContext: {
    prisma: ReturnType<typeof getPrisma>;
    modeConfigs: Map<BenchmarkMode, AgentConfig>;
  } | null = null;

  if (input.persistRuns === true && input.databaseAvailable !== false) {
    try {
      const prisma = getPrisma();
      const modeConfigs = await withDatabaseTimeout(
        createModeConfigs(
          prisma,
          input.modes,
          modelProfile,
          locale,
          routing,
          gated,
          capability,
        ),
      );
      persistenceContext = { prisma, modeConfigs };
    } catch (error) {
      persistenceIssue = formatDatabaseError(error, locale);
      console.error("Benchmark persistence unavailable", {
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  const results: BenchmarkRunRow[] = [];

  for (const [index, task] of tasks.entries()) {
    let persistedTask: PrismaBenchmarkTask | null = null;

    if (persistenceContext) {
      try {
        persistedTask = await withDatabaseTimeout(
          ensureBenchmarkTaskRecord(
            persistenceContext.prisma,
            task,
            locale,
          ),
        );
      } catch (error) {
        persistenceIssue = formatDatabaseError(error, locale);
        console.error("Benchmark task persistence failed", {
          taskId: task.id,
          error: error instanceof Error ? error.message : "Unknown error",
        });
        persistenceContext = null;
      }
    }

    const order = (input.counterbalance ?? routing) && index % 2 ? [...input.modes].reverse() : input.modes;
    const trial = trialOrders[index % trialOrders.length];
    const arms = comparator ? (input.modes[0] === "baseline" ? trial : [...trial].reverse()) : order;
    for (const arm of arms) {
      const mode = arm === "baseline" ? "baseline" : "draft_verifier";
      const trialArm = arm === "draft_verifier" || !comparator ? undefined : arm;
      const frozen = arm === "difficulty";
      input.onInference?.("start", task.id, mode, trialArm);
      const runResult = await runBenchmarkTaskMultiTurn(
        task,
        mode,
        modelProfile,
        locale,
        input.providerConfig,
        input.toolPolicy,
        routing,
        gated && (!frozen || capability),
        capability && !frozen,
      );

      input.onInference?.("end", task.id, mode, trialArm);
      if (provider !== "lab_sim") {
        for (const trace of runResult.turnTraces) {
          trace.estimatedCostUsd = summarizeLiveCalls(trace.modelCalls ?? [], prices).active.costUsd;
        }
      }
      const metrics = await buildBenchmarkMetrics(
        task,
        mode,
        runResult,
        useLlmJudge,
        modelProfile,
        locale,
        input.providerConfig,
      );
      if (input.judgeControlsPassed !== undefined) {
        metrics.judgeControlsPassed = input.judgeControlsPassed;
      }
      const runName = `${benchmarkId} · ${getModeLabel(mode, locale, routing, gated, capability)} · ${task.title}`;
      const serializedInput = {
        ...routingMetadata,
        ...(input.toolPolicy && { toolPolicy: input.toolPolicy }),
        locale,
        benchmarkId,
        provider,
        mode,
        taskId: task.id,
        taskTitle: task.title,
        category: task.category,
        difficulty: task.difficulty,
        systemPrompt: buildBenchmarkSystemPrompt(task, mode, locale, routing),
        userPrompt: task.initialPrompt,
        conversation: buildBenchmarkConversation(task),
        enabledTools: defaultEnabledToolsForTask(task),
        useLlmJudge,
        modelProfile,
        providerConfig: sanitizeApiProviderConfig(input.providerConfig),
      };
      const serializedOutput = {
        ...buildRunOutput(runResult),
        toolCallTurns: runResult.toolCalls.map(call => call.turnNumber),
        toolCallRejected: runResult.toolCalls.map(call => !!call.rejectedCandidate),
      };
      const serializedSummary = {
        locale,
        benchmarkId,
        provider,
        taskId: task.id,
        expectedRunCount: tasks.length * input.modes.length,
        plannedTaskIds,
        plannedModes: input.modes,
        evaluationFallback: metrics.evaluationFallback,
        mode,
        turnCount: runResult.turnTraces.length,
        taskSuccessScore: metrics.taskSuccessScore,
        evaluationMethod: metrics.evaluationMethod,
        evaluationExplanation: metrics.evaluationExplanation,
        reasoningQualityScore: metrics.reasoningQualityScore,
        constraintSatisfactionScore: metrics.constraintSatisfactionScore,
        toolUseScore: metrics.toolUseScore,
        verifierReason:
          isDraftVerifierRunResult(runResult) ? runResult.verifier.reason : null,
        draftAccepted:
          isDraftVerifierRunResult(runResult) ? runResult.metrics.draftAccepted : null,
      };
      const serializedMetrics = {
        ...metrics,
        turnCount: runResult.turnTraces.length,
        toolCallCount: runResult.metrics.toolCallCount,
        toolErrorCount: runResult.metrics.toolErrorCount,
        totalTokens: runResult.metrics.totalTokens,
      };
      let runId = createTransientBenchmarkRunId(benchmarkId, mode, task.id);
      let persisted = false;

      if (!frozen && persistenceContext && persistedTask) {
        try {
          const persistedRun = await withDatabaseTimeout(
            persistenceContext.prisma.run.create({
              data: {
                id: runId,
                name: runName,
                agentConfigId: persistenceContext.modeConfigs.get(mode)!.id,
                benchmarkTaskId: persistedTask.id,
                status:
                  runResult.status === "succeeded"
                    ? RunStatus.SUCCEEDED
                    : RunStatus.FAILED,
                input: toJsonValue(serializedInput),
                output: toJsonValue(serializedOutput),
                summary: toJsonValue(serializedSummary),
                metrics: toJsonValue(serializedMetrics),
                startedAt: new Date(runResult.startedAt),
                finishedAt: new Date(runResult.finishedAt),
                toolCalls: {
                  create: runResult.toolCalls.map((call, index) => ({
                    toolName: call.toolName,
                    sequence: index + 1,
                    status: call.success ? ToolCallStatus.SUCCEEDED : ToolCallStatus.FAILED,
                    input: toJsonValue(call.input),
                    output: call.output == null ? Prisma.JsonNull : toJsonValue(call.output),
                    error: call.error ? { message: call.error } : Prisma.JsonNull,
                    latencyMs: call.latencyMs,
                  })),
                },
              },
            }),
          );
          runId = persistedRun.id;
          persisted = true;
          storageTargets.add("database");
        } catch (error) {
          persistenceIssue = formatDatabaseError(error, locale);
          console.error("Benchmark run persistence failed", {
            benchmarkId,
            mode,
            taskId: task.id,
            error: error instanceof Error ? error.message : "Unknown error",
          });
          persistenceContext = null;
        }
      }

      if (!frozen && input.persistRuns === true && !persisted) {
        try {
          const filePersistence = await persistRunRecordToFile({
            id: runId,
            name: runName,
            status:
              runResult.status === "succeeded"
                ? RunStatus.SUCCEEDED
                : RunStatus.FAILED,
            input: serializedInput,
            output: serializedOutput,
            summary: serializedSummary,
            metrics: serializedMetrics,
            startedAt: new Date(runResult.startedAt),
            finishedAt: new Date(runResult.finishedAt),
            agentConfig: {
              name: batchName(mode, locale, routing, gated, capability),
              mode:
                mode === "baseline"
                  ? AgentMode.BASELINE
                  : AgentMode.DRAFT_VERIFIER,
              model:
                mode === "baseline"
                  ? modelProfile.baseline
                  : `${modelProfile.draft} -> ${modelProfile.verifier}`,
              systemPrompt: batchDescription(mode, locale, routing, gated, capability),
              enabledTools: ["calculator", "mockSearch", "productDb", "calendar"],
              toolConfig: {
                source: "benchmark-runner",
                locale,
                mode,
                providerConfig: sanitizeApiProviderConfig(input.providerConfig),
              },
            },
            benchmarkTask: {
              slug: taskStorageSlug(task, locale),
              title: task.title,
              description: task.expectedOutcome,
              category: task.category,
              difficulty: difficultyWeight(task.difficulty),
              conversation: buildBenchmarkConversation(task),
              evaluationRubric: task.evaluationRubric,
              expectedTools: defaultEnabledToolsForTask(task),
              toolConfig: {
                source: "benchmark-library",
                locale,
                deterministic: true,
              },
            },
            toolCalls: runResult.toolCalls.map((toolCall, index) => ({
              sequence: index + 1,
              toolName: toolCall.toolName,
              status: toolCall.success
                ? ToolCallStatus.SUCCEEDED
                : ToolCallStatus.FAILED,
              input: toolCall.input,
              output: toolCall.output,
              error: toolCall.error ? { message: toolCall.error } : null,
              latencyMs: toolCall.latencyMs,
            })),
          });
          runId = filePersistence.runId;
          persisted = true;
          storageTargets.add("file");
        } catch (error) {
          persistenceIssue = [persistenceIssue, t("File persistence failed.", "未能将结果写入本地文件。")].filter(Boolean).join(" ");
          console.error("Benchmark file persistence failed", {
            benchmarkId,
            mode,
            taskId: task.id,
            error: error instanceof Error ? error.message : "Unknown error",
          });
        }
      }

      const destination = frozen && comparator ? comparator : results;
      destination.push({
        locale,
        provider,
        benchmarkId,
        runId: frozen ? runId + (capability ? "_quality_v1" : "_difficulty") : runId,
        persisted,
        taskId: task.id,
        taskTitle: task.title,
        category: task.category,
        difficulty: task.difficulty,
        mode,
        status: runResult.status,
        outputText: runResult.outputText,
        turnCount: runResult.turnTraces.length,
        turnTraces: runResult.turnTraces,
        toolCalls: runResult.toolCalls,
        metrics,
        toolCallCount: runResult.metrics.toolCallCount,
        toolErrorCount: runResult.metrics.toolErrorCount,
        draftAccepted:
          isDraftVerifierRunResult(runResult) ? runResult.metrics.draftAccepted : null,
        verifierReason: isDraftVerifierRunResult(runResult)
          ? runResult.verifier.reason
          : null,
        error: runResult.error,
      });
    }
  }

  return {
    ...routingMetadata,
    ...(input.taskDefinitions && { plannedPrompts: Object.fromEntries(tasks.map(task =>
      [task.id, buildBenchmarkConversation(task)])) }),
    plannedTaskIds,
    locale,
    provider,
    benchmarkId,
    persisted: results.length > 0 && results.every((result) => result.persisted),
    persistenceIssue,
    storage: input.persistRuns === true
      ? buildResultStorageInfo(storageTargets, results, locale)
      : buildStorageInfo("none", t("Run history was off for this batch.", "本批次未启用历史记录。"), locale),
    modelProfile,
    results,
    aggregates: buildAggregates(results),
  };
}

export function resolveBenchmarkModelProfile(
  providerConfig?: ApiProviderConfigInput,
  overrides?: Partial<BenchmarkModelProfile>,
): BenchmarkModelProfile {
  const defaults = getDefaultAgentModels(providerConfig);

  return {
    baseline: normalizeModelOverride(overrides?.baseline, defaults.baseline),
    draft: normalizeModelOverride(overrides?.draft, defaults.draft),
    verifier: normalizeModelOverride(overrides?.verifier, defaults.verifier),
    judge: normalizeModelOverride(overrides?.judge, defaults.judge),
  };
}

function normalizeModelOverride(value: string | undefined, fallback: string) {
  const normalized = value?.trim();
  return normalized ? normalized : fallback;
}

async function createModeConfigs(
  prisma: ReturnType<typeof getPrisma>,
  modes: BenchmarkMode[],
  modelProfile: BenchmarkModelProfile,
  locale: Locale,
  routing: boolean,
  gated: boolean,
  capability: boolean,
) {
  const configs = new Map<BenchmarkMode, AgentConfig>();

  for (const mode of modes) {
    const config = await prisma.agentConfig.create({
      data: {
        name: `${batchName(mode, locale, routing, gated, capability)} ${Date.now()}`,
        mode: mode === "baseline" ? AgentMode.BASELINE : AgentMode.DRAFT_VERIFIER,
        model:
          mode === "baseline"
            ? modelProfile.baseline
            : `${modelProfile.draft} -> ${modelProfile.verifier}`,
        systemPrompt: batchDescription(mode, locale, routing, gated, capability),
        enabledTools: toJsonValue(["calculator", "mockSearch", "productDb", "calendar"]),
        toolConfig: toJsonValue({
          source: "benchmark-runner",
          locale,
          mode,
          modelProfile,
        }),
      },
    });

    configs.set(mode, config);
  }

  return configs;
}

function getModeLabel(mode: BenchmarkMode, locale: Locale, routing: boolean, gated: boolean, capability = false) {
  const t = translate(locale);
  if (capability && mode !== "baseline") return t("Capability routing", "胜任判断与双模型质检");
  if (gated && mode !== "baseline") return t("Quality-gated routing", "质检动态路由");
  if (routing) return mode === "baseline" ? t("Single model", "单模型") : t("Difficulty routing", "按难度路由");
  return mode === "baseline" ? t("Single agent", "单代理") : t("Draft and verify", "草稿加校验");
}

function batchName(mode: BenchmarkMode, locale: Locale, routing: boolean, gated: boolean, capability: boolean) {
  const label = getModeLabel(mode, locale, routing, gated, capability);
  return locale === "zh" ? `${label}批量测试` : `${label} batch`;
}

function batchDescription(mode: BenchmarkMode, locale: Locale, routing: boolean, gated: boolean, capability: boolean) {
  const t = translate(locale);
  if (capability && mode !== "baseline") return t("Choose a model before generation and check both models.", "生成前选择模型，大小模型均需质检。");
  if (gated && mode !== "baseline") return t("Check small-model answers and retry once with the large model if needed.", "检查小模型候选，未通过时由大模型重答一次。");
  if (routing && mode !== "baseline") return t("Route each turn by difficulty.", "按每轮请求难度选择模型。");
  return mode === "baseline"
    ? t("Default single agent settings for batch tests.", "批量测试的单代理默认配置。")
    : t("Default draft and verifier settings for batch tests.", "批量测试的草稿加校验默认配置。");
}

// A saved run must keep the exact prompts and rubric it was graded on.
function taskStorageSlug(task: BenchmarkTaskDefinition, locale: Locale) {
  const version = createHash("sha256").update(JSON.stringify(task)).digest("hex").slice(0, 12);
  return `${task.id}-${locale}-${version}`;
}

async function ensureBenchmarkTaskRecord(
  prisma: ReturnType<typeof getPrisma>,
  task: BenchmarkTaskDefinition,
  locale: Locale,
) {
  const slug = taskStorageSlug(task, locale);
  const existing = await prisma.benchmarkTask.findUnique({
    where: { slug },
  });

  if (existing) {
    return existing;
  }

  return prisma.benchmarkTask.create({
    data: {
      slug,
      title: task.title,
      description: task.expectedOutcome,
      category: task.category,
      difficulty: difficultyWeight(task.difficulty),
      conversation: buildBenchmarkConversation(task),
      evaluationRubric: task.evaluationRubric,
      expectedTools: defaultEnabledToolsForTask(task),
      toolConfig: toJsonValue({
        source: "benchmark-library",
        locale,
        deterministic: true,
      }),
    },
  });
}

function createTransientBenchmarkRunId(
  benchmarkId: string,
  mode: BenchmarkMode,
  taskId: string,
) {
  return `${benchmarkId}_${mode}_${taskId}`;
}

function buildBenchmarkSystemPrompt(
  task: BenchmarkTaskDefinition,
  mode: BenchmarkMode,
  locale: Locale,
  routing: boolean,
) {
  // Paired direct calls use identical instructions. Hide all task annotations.
  if (routing) return translate(locale)(
    "Answer the current request in English in up to 100 words. Preserve earlier constraints and respect corrections. State the result and key evidence. Use tools only when helpful. Never invent facts or claim an action was taken without evidence.",
    "用中文回答当前请求，尽量控制在 180 个汉字内。保留仍适用的约束，按最新更正更新结论。直接给出结论和关键依据。仅在有帮助时调用工具，不编造事实或声称已执行未经证实的操作。",
  );
  if (locale === "zh") {
    return [
      "你正在参加一项预设对话内容的多轮任务评测，请用中文回答。",
      mode === "baseline"
        ? "直接解决任务。只有在有助于提高准确性时才调用工具。"
        : "你参与的是先起草再校验的工作流。在保证回答质量的同时控制时延与成本。",
      `任务类别：${task.category}。`,
      `难度：${task.difficulty}。`,
      "收到新的约束时，请及时调整方案。",
      "每轮只回答当前问题，保留仍适用的约束。直接给出结论和关键依据，尽量控制在 180 个汉字内，不重复题面和整份方案。",
    ].join("\n\n");
  }
  return [
    "You are being evaluated on a deterministic multi-turn benchmark task.",
    mode === "baseline"
      ? "Solve the task directly and use tools only when they improve correctness."
      : "You are part of a speculative-style draft-verifier workflow. Preserve quality while keeping latency and cost efficient.",
    `Task category: ${task.category}.`,
    `Difficulty: ${task.difficulty}.`,
    "Update the plan when new constraints arrive.",
    "Address only the current request, respecting earlier constraints. Aim for at most 100 words with the conclusion and key evidence. Avoid restating the brief or repeating the whole plan.",
  ].join("\n\n");
}

function buildBenchmarkConversation(task: BenchmarkTaskDefinition) {
  return [task.initialPrompt, ...task.followUpTurns];
}

function defaultEnabledToolsForTask(task: BenchmarkTaskDefinition) {
  if (task.suggestedTools.length > 0) {
    return task.suggestedTools;
  }

  const categoryToolMap: Record<BenchmarkTaskDefinition["category"], Array<"calculator" | "mockSearch" | "productDb" | "calendar">> = {
    "travel-planning": ["mockSearch", "calendar", "calculator"],
    "customer-support": ["mockSearch", "calculator"],
    "product-requirement-clarification": ["mockSearch"],
    "data-analysis": ["calculator", "mockSearch"],
    "coding-assistant": ["mockSearch"],
    "meeting-summarization": ["mockSearch", "calendar"],
    "product-recommendation": ["productDb", "mockSearch", "calculator"],
    "budget-planning": ["calculator", "mockSearch"],
    "multi-constraint-decision-making": ["productDb", "mockSearch", "calculator"],
    "agent-self-correction": ["mockSearch"],
  };

  return categoryToolMap[task.category];
}

async function buildBenchmarkMetrics(
  task: BenchmarkTaskDefinition,
  mode: BenchmarkMode,
  runResult: RunResult | DraftVerifierRunResult,
  useLlmJudge: boolean,
  modelProfile: BenchmarkModelProfile,
  locale: Locale,
  providerConfig?: ApiProviderConfigInput,
): Promise<BenchmarkRunMetrics> {
  const evaluation = await evaluateBenchmarkRun(
    {
      rubric: task.evaluationRubric,
      agentOutput: runResult.outputText,
      toolCalls: runResult.toolCalls.filter(call => !call.rejectedCandidate),
      runStatus: runResult.status,
      turnOutputs: runResult.turnTraces.map(trace => trace.assistantResponse),
      turnStatuses: runResult.turnTraces.map(trace => trace.status),
      expectedTurns: buildBenchmarkConversation(task),
      expectedOutcome: task.expectedOutcome,
    },
    { useLlmJudge, judgeModel: modelProfile.judge, providerConfig, locale },
  );

  const toolErrorRate =
    runResult.metrics.toolCallCount === 0
      ? 0
      : runResult.metrics.toolErrorCount / runResult.metrics.toolCallCount;
  const routed = runResult.turnTraces.some(t => t.routing);
  const confidenceScore = !routed && isDraftVerifierRunResult(runResult) ? runResult.metrics.confidenceScore : null;
  const draftAcceptanceRate = !routed && isDraftVerifierRunResult(runResult) ? runResult.metrics.draftAcceptanceRate : null;
  const compressionRatios = runResult.turnTraces
    .map((trace) => trace.context.compressionRatio)
    .filter((value): value is number => value !== null);
  const verifierEscalationRate =
    mode === "draft_verifier" && (routed || isDraftVerifierRunResult(runResult))
      ? roundMetric(
          average(
            runResult.turnTraces.map((trace) =>
              trace.verifierEscalated ? 1 : 0,
            ),
          ),
        )
      : null;

  return {
    taskSuccessScore: roundMetric(evaluation.taskSuccessScore),
    reasoningQualityScore: roundMetric(evaluation.reasoningQualityScore),
    constraintSatisfactionScore: roundMetric(evaluation.constraintSatisfactionScore),
    toolUseScore: roundMetric(evaluation.toolUseScore),
    evaluationExplanation: evaluation.explanation,
    evaluationMethod: evaluation.method,
    evaluationFallback: evaluation.fallbackReason,
    ...(evaluation.judgeCall && { judgeCall: evaluation.judgeCall }),
    workflowFallbacks: runResult.turnTraces.flatMap(trace => trace.fallbacks ?? []),
    latencyMs: runResult.latencyMs,
    estimatedCostUsd: runResult.turnTraces.some(t => t.estimatedCostUsd === null)
      ? null : runResult.turnTraces.reduce((sum, t) => sum + (t.estimatedCostUsd ?? 0), 0),
    toolErrorRate: roundMetric(toolErrorRate),
    draftAcceptanceRate:
      draftAcceptanceRate === null ? null : roundMetric(draftAcceptanceRate),
    averageConfidenceScore:
      confidenceScore === null ? null : roundMetric(confidenceScore),
    averageTurnLatencyMs: Math.round(
      average(runResult.turnTraces.map((trace) => trace.latencyMs)),
    ),
    averageTurnTokens: Math.round(
      average(runResult.turnTraces.map((trace) => trace.totalTokens)),
    ),
    averageCompressionRatio:
      compressionRatios.length === 0 ? null : roundMetric(average(compressionRatios)),
    verifierEscalationRate,
  };
}

function buildAggregates(results: BenchmarkRunRow[]) {
  return [...new Set(results.map((result) => result.mode))].map((mode) => {
    const modeResults = results.filter((result) => result.mode === mode);
    const turns = modeResults.flatMap(result => result.turnTraces);
    const draftRates = turns.flatMap(turn => turn.routing || turn.draftAccepted == null ? [] : [Number(turn.draftAccepted)]);
    const confidenceScores = turns.flatMap(turn => turn.routing ? [] : turn.confidenceScore ?? []);
    const compressionRatios = turns.flatMap(turn => turn.context.compressionRatio ?? []);
    const verifierEscalationRates = turns.flatMap(turn =>
      turn.verifierEscalated == null ? [] : [Number(turn.verifierEscalated)]);
    const calls = modeResults.reduce((sum, result) => sum + result.toolCallCount, 0);
    const errors = modeResults.reduce((sum, result) => sum + result.toolErrorCount, 0);

    return {
      mode,
      runCount: modeResults.length,
      averageTaskSuccessScore: roundMetric(
        average(modeResults.map((result) => result.metrics.taskSuccessScore)),
      ),
      averageReasoningQualityScore: roundMetric(
        average(modeResults.map((result) => result.metrics.reasoningQualityScore)),
      ),
      averageConstraintSatisfactionScore: roundMetric(
        average(
          modeResults.map((result) => result.metrics.constraintSatisfactionScore),
        ),
      ),
      averageToolUseScore: roundMetric(
        average(modeResults.map((result) => result.metrics.toolUseScore)),
      ),
      averageLatencyMs: Math.round(
        average(modeResults.map((result) => result.metrics.latencyMs)),
      ),
      averageEstimatedCostUsd: modeResults.some(r => r.metrics.estimatedCostUsd === null)
        ? null : average(modeResults.map(r => r.metrics.estimatedCostUsd ?? 0)),
      averageToolErrorRate: roundMetric(
        calls ? errors / calls : 0,
      ),
      draftAcceptanceRate:
        draftRates.length === 0 ? null : roundMetric(average(draftRates)),
      averageConfidenceScore:
        confidenceScores.length === 0
          ? null
          : roundMetric(average(confidenceScores)),
      averageTurnLatencyMs: Math.round(
        average(turns.map(turn => turn.latencyMs)),
      ),
      averageTurnTokens: Math.round(
        average(turns.map(turn => turn.totalTokens)),
      ),
      averageCompressionRatio:
        compressionRatios.length === 0
          ? null
          : roundMetric(average(compressionRatios)),
      verifierEscalationRate:
        verifierEscalationRates.length === 0
          ? null
          : roundMetric(average(verifierEscalationRates)),
    };
  });
}

function buildResultStorageInfo(
  storageTargets: Set<"database" | "file">,
  results: BenchmarkRunRow[],
  locale: Locale,
) {
  const t = translate(locale);
  if (results.length === 0 || results.every((result) => !result.persisted)) {
    return buildStorageInfo("none", undefined, locale);
  }

  const fullyPersisted = results.every((result) => result.persisted);

  if (!fullyPersisted) {
    if (storageTargets.has("database") && storageTargets.has("file")) {
      return buildStorageInfo(
        "mixed",
        t("Only some runs were saved. Details are available for saved runs.", "仅部分运行已保存，可查看这些记录的详情。"),
        locale,
      );
    }

    if (storageTargets.has("database")) {
      return buildStorageInfo(
        "database",
        t("Only some runs reached the database. Details are available for saved runs.", "仅部分运行写入数据库，可查看这些记录的详情。"),
        locale,
      );
    }

    return buildStorageInfo(
      "file",
      t("Only some runs reached local storage. Details are available for saved runs.", "仅部分运行写入本地文件，可查看这些记录的详情。"),
      locale,
    );
  }

  if (storageTargets.has("database") && storageTargets.has("file")) {
    return buildStorageInfo("mixed", undefined, locale);
  }

  if (storageTargets.has("database")) {
    return buildStorageInfo("database", undefined, locale);
  }

  return buildStorageInfo("file", undefined, locale);
}

function buildRunOutput(runResult: RunResult | DraftVerifierRunResult) {
  if (isDraftVerifierRunResult(runResult)) {
    return {
      outputText: runResult.outputText,
      context: runResult.context,
      workingMemory: runResult.workingMemory,
      turnTrace: runResult.turnTrace,
      turnTraces: runResult.turnTraces,
      draft: runResult.draft,
      verifier: runResult.verifier,
      error: runResult.error,
    };
  }

  return {
    outputText: runResult.outputText,
    context: runResult.context,
    turnTrace: runResult.turnTrace,
    turnTraces: runResult.turnTraces,
    error: runResult.error,
  };
}

function difficultyWeight(difficulty: BenchmarkTaskDefinition["difficulty"]) {
  switch (difficulty) {
    case "easy":
      return 2;
    case "medium":
      return 3;
    case "hard":
      return 5;
  }
}

function average(values: number[]) {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function roundMetric(value: number) {
  return Math.round(value * 1000) / 1000;
}

function roundCurrency(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

function isDraftVerifierRunResult(
  runResult: RunResult | DraftVerifierRunResult,
): runResult is DraftVerifierRunResult {
  return "verifier" in runResult && "draft" in runResult;
}

async function runBenchmarkTaskMultiTurn(
  task: BenchmarkTaskDefinition,
  mode: BenchmarkMode,
  modelProfile: BenchmarkModelProfile,
  locale: Locale,
  providerConfig?: ApiProviderConfigInput,
  toolPolicy?: BenchmarkRunnerInput["toolPolicy"],
  routing = false,
  gated = false,
  capability = false,
): Promise<RunResult | DraftVerifierRunResult> {
  const turns = buildBenchmarkConversation(task);
  const systemPrompt = buildBenchmarkSystemPrompt(task, mode, locale, routing);
  const enabledTools = defaultEnabledToolsForTask(task);
  const transcript: ConversationMessage[] = [];
  const turnResults: Array<RunResult | DraftVerifierRunResult> = [];
  let workingMemory: string | null = null;

  for (const turn of turns) {
    const start = performance.now();
    const decision = !routing || mode !== "draft_verifier" ? undefined
      : capability ? routeByCapability(turn, turnResults.map(r => r.turnTrace), locale)
      : routeByDifficulty(turn, transcript.filter(m => m.role === "user").map(m => m.content), locale);
    transcript.push({ role: "user", content: turn });
    const common = { systemPrompt, userPrompt: turn, conversation: transcript, enabledTools,
      benchmarkTaskId: task.id, locale, providerConfig };
    let runResult: RunResult | DraftVerifierRunResult =
      mode === "baseline" || decision?.route === "small" || decision?.route === "large"
        ? await runBaselineAgent({
            ...common,
            model: decision?.route === "small" ? modelProfile.draft : modelProfile.baseline,
            directRole: !decision ? undefined : decision.route === "small" ? "small_direct" : "large_direct",
          })
        : await runDraftVerifierAgent({
            ...common,
            toolPolicy: toolPolicy ?? (routing ? "advisory" : undefined),
            requireReview: decision?.route === "review",
            workingMemory,
            draftModel: modelProfile.draft,
            verifierModel: modelProfile.verifier,
          });

    if (capability && decision) {
      runResult = await checkBothModels(runResult, turnResults, performance.now() - start, locale, instruction =>
        runBaselineAgent({ ...common, systemPrompt: systemPrompt + "\n" + instruction,
          model: modelProfile.baseline, directRole: "large_fallback" }));
    } else if (gated && (decision?.route === "small" ||
        (decision?.route === "review" && !runResult.turnTrace.modelCalls?.some(c => c.role === "rewrite")))) {
      runResult = await checkAndRescue(runResult, transcript, performance.now() - start, () =>
        runBaselineAgent({ ...common, model: modelProfile.baseline, directRole: "large_fallback" }));
    }
    turnResults.push(runResult);
    transcript.push({ role: "assistant", content: runResult.outputText });
    if (isDraftVerifierRunResult(runResult)) {
      workingMemory = runResult.workingMemory;
    } else if (decision) {
      workingMemory = updateWorkingMemory({
        previousWorkingMemory: workingMemory,
        turnNumber: turnResults.length,
        userPrompt: turn,
        assistantResponse: runResult.outputText,
        toolNames: runResult.toolCalls.filter(call => !call.rejectedCandidate).map(call => call.toolName),
      });
    }
    if (decision) {
      runResult.turnTrace.routing = decision;
      runResult.turnTrace.verifierEscalated = decision.route !== "small" || !!runResult.turnTrace.qualityCheck?.escalated;
    }
    if (routing) {
      // Measure the same boundaries in both arms, including routing and state updates.
      runResult.turnTrace.latencyMs = runResult.latencyMs = Math.round(performance.now() - start);
    }
  }

  const finalResult = turnResults[turnResults.length - 1];
  return mergeMultiTurnResults(finalResult, turnResults, transcript, workingMemory);
}

function mergeMultiTurnResults(
  finalResult: RunResult | DraftVerifierRunResult,
  turnResults: Array<RunResult | DraftVerifierRunResult>,
  conversation: ConversationMessage[],
  workingMemory: string | null,
): RunResult | DraftVerifierRunResult {
  const aggregateMetrics = {
    toolCallCount: turnResults.reduce((sum, result) => sum + result.metrics.toolCallCount, 0),
    toolErrorCount: turnResults.reduce((sum, result) => sum + result.metrics.toolErrorCount, 0),
    inputTokens: turnResults.reduce((sum, result) => sum + result.metrics.inputTokens, 0),
    outputTokens: turnResults.reduce((sum, result) => sum + result.metrics.outputTokens, 0),
    totalTokens: turnResults.reduce((sum, result) => sum + result.metrics.totalTokens, 0),
    estimatedCostUsd: roundCurrency(
      turnResults.reduce((sum, result) => sum + result.metrics.estimatedCostUsd, 0),
    ),
  };
  const turnTraces = turnResults.map((result) => result.turnTrace);
  const toolCalls = turnResults.flatMap((result, index) =>
    result.toolCalls.map(call => ({ ...call, turnNumber: index + 1 })));
  const ratios = turnTraces.flatMap(trace => trace.context.compressionRatio ?? []);

  if (isDraftVerifierRunResult(finalResult)) {
    return {
      ...finalResult,
      conversation,
      context: {
        ...finalResult.context,
        workingMemory,
      },
      turnTraces,
      metrics: {
        ...aggregateMetrics,
        draftLatencyMs: turnResults.reduce(
          (sum, result) =>
            sum +
            (isDraftVerifierRunResult(result) ? result.metrics.draftLatencyMs : 0),
          0,
        ),
        verifierLatencyMs: turnResults.reduce(
          (sum, result) =>
            sum +
            (isDraftVerifierRunResult(result) ? result.metrics.verifierLatencyMs : 0),
          0,
        ),
        totalLatencyMs: turnResults.reduce((sum, result) => sum + result.latencyMs, 0),
        draftAccepted:
          turnResults.filter(isDraftVerifierRunResult).every((result) => result.metrics.draftAccepted),
        draftAcceptanceRate: roundMetric(
          average(
            turnResults
              .filter(isDraftVerifierRunResult)
              .map((result) => result.metrics.draftAcceptanceRate),
          ),
        ),
        confidenceScore: roundMetric(
          average(
            turnResults
              .filter(isDraftVerifierRunResult)
              .map((result) => result.metrics.confidenceScore),
          ),
        ),
        verifierEscalated: turnResults
          .filter(isDraftVerifierRunResult)
          .some((result) => result.metrics.verifierEscalated),
        contextCompressionRatio: ratios.length ? roundMetric(average(ratios)) : null,
        workingMemoryChars: workingMemory?.length ?? 0,
      },
      workingMemory,
      latencyMs: turnResults.reduce((sum, result) => sum + result.latencyMs, 0),
      toolCalls,
      startedAt: turnResults[0]?.startedAt ?? finalResult.startedAt,
      finishedAt: turnResults[turnResults.length - 1]?.finishedAt ?? finalResult.finishedAt,
      status: turnResults.every((result) => result.status === "succeeded")
        ? "succeeded"
        : "failed",
      outputText: finalResult.outputText,
      error: turnResults.find((result) => result.error)?.error ?? finalResult.error,
      turnTrace: finalResult.turnTrace,
    };
  }

  return {
    ...finalResult,
    conversation,
    turnTraces,
    metrics: aggregateMetrics,
    latencyMs: turnResults.reduce((sum, result) => sum + result.latencyMs, 0),
    toolCalls,
    startedAt: turnResults[0]?.startedAt ?? finalResult.startedAt,
    finishedAt: turnResults[turnResults.length - 1]?.finishedAt ?? finalResult.finishedAt,
    status: turnResults.every((result) => result.status === "succeeded")
      ? "succeeded"
      : "failed",
    outputText: finalResult.outputText,
    error: turnResults.find((result) => result.error)?.error ?? finalResult.error,
    turnTrace: finalResult.turnTrace,
  };
}
