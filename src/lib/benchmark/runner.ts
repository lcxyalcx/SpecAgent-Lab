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
} from "@/lib/agents/conversation";
import {
  runDraftVerifierAgent,
  type DraftVerifierRunResult,
} from "@/lib/agents/draft-verifier-agent";
import { evaluateBenchmarkRun, type BenchmarkEvaluationResult } from "@/lib/benchmark/evaluator";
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

export type BenchmarkModelProfile = {
  baseline: string;
  draft: string;
  verifier: string;
  judge: string;
};

export type BenchmarkRunnerInput = {
  locale?: Locale;
  taskIds: string[];
  modes: BenchmarkMode[];
  /** When set, scores also come from an LLM judge (requires a configured model provider). */
  useLlmJudge?: boolean;
  providerConfig?: ApiProviderConfigInput;
  modelProfile?: Partial<BenchmarkModelProfile>;
  persistRuns?: boolean;
  databaseAvailable?: boolean;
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
  latencyMs: number;
  estimatedCostUsd: number;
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
  averageEstimatedCostUsd: number;
  averageToolErrorRate: number;
  draftAcceptanceRate: number | null;
  averageConfidenceScore: number | null;
  averageTurnLatencyMs: number;
  averageTurnTokens: number;
  averageCompressionRatio: number | null;
  verifierEscalationRate: number | null;
};

export type BenchmarkRunnerResult = {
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
  const locale = input.locale ?? "en";
  const t = translate(locale);
  const provider = getAiProvider(input.providerConfig);
  if (!hasAiProviderCredentials(input.providerConfig)) throw new Error(t("Missing provider credentials.", "请先配置模型服务密钥。"));
  const useLlmJudge = input.useLlmJudge === true;
  const modelProfile = resolveBenchmarkModelProfile(
    input.providerConfig,
    input.modelProfile,
  );
  const benchmarkId = `bench_${randomUUID()}`;
  const tasks = getBenchmarkTasks(locale).filter((task) => input.taskIds.includes(task.id));
  if (!tasks.length || tasks.length !== input.taskIds.length) {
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

  for (const task of tasks) {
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

    for (const mode of input.modes) {
      const runResult = await runBenchmarkTaskMultiTurn(
        task,
        mode,
        modelProfile,
        locale,
        input.providerConfig,
      );

      const metrics = await buildBenchmarkMetrics(
        task,
        mode,
        runResult,
        useLlmJudge,
        modelProfile,
        locale,
        input.providerConfig,
      );
      const runName = `${benchmarkId} · ${getModeLabel(mode, locale)} · ${task.title}`;
      const serializedInput = {
        locale,
        benchmarkId,
        provider,
        mode,
        taskId: task.id,
        taskTitle: task.title,
        category: task.category,
        difficulty: task.difficulty,
        systemPrompt: buildBenchmarkSystemPrompt(task, mode, locale),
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
      };
      const serializedSummary = {
        locale,
        benchmarkId,
        provider,
        taskId: task.id,
        expectedRunCount: tasks.length * input.modes.length,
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

      if (persistenceContext && persistedTask) {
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

      if (input.persistRuns === true && !persisted) {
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
              name: batchName(mode, locale),
              mode:
                mode === "baseline"
                  ? AgentMode.BASELINE
                  : AgentMode.DRAFT_VERIFIER,
              model:
                mode === "baseline"
                  ? modelProfile.baseline
                  : `${modelProfile.draft} -> ${modelProfile.verifier}`,
              systemPrompt: batchDescription(mode, locale),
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

      results.push({
        locale,
        provider,
        benchmarkId,
        runId,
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

function resolveBenchmarkModelProfile(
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
) {
  const configs = new Map<BenchmarkMode, AgentConfig>();

  for (const mode of modes) {
    const config = await prisma.agentConfig.create({
      data: {
        name: `${batchName(mode, locale)} ${Date.now()}`,
        mode: mode === "baseline" ? AgentMode.BASELINE : AgentMode.DRAFT_VERIFIER,
        model:
          mode === "baseline"
            ? modelProfile.baseline
            : `${modelProfile.draft} -> ${modelProfile.verifier}`,
        systemPrompt: batchDescription(mode, locale),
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

function getModeLabel(mode: BenchmarkMode, locale: Locale) {
  const t = translate(locale);
  return mode === "baseline" ? t("Single agent", "单代理") : t("Draft and verify", "草稿加校验");
}

function batchName(mode: BenchmarkMode, locale: Locale) {
  const label = getModeLabel(mode, locale);
  return locale === "zh" ? `${label}批量测试` : `${label} batch`;
}

function batchDescription(mode: BenchmarkMode, locale: Locale) {
  const t = translate(locale);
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
) {
  if (locale === "zh") {
    return [
      "你正在参加一项预设对话内容的多轮任务评测，请用中文回答。",
      mode === "baseline"
        ? "直接解决任务。只有在有助于提高准确性时才调用工具。"
        : "你参与的是先起草再校验的工作流。在保证回答质量的同时控制时延与成本。",
      `任务类别：${task.category}。`,
      `难度：${task.difficulty}。`,
      "收到新的约束时，请及时调整方案。",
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
      toolCalls: runResult.toolCalls,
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
  const confidenceScore = isDraftVerifierRunResult(runResult)
    ? runResult.metrics.confidenceScore
    : null;
  const draftAcceptanceRate =
    mode === "draft_verifier" && isDraftVerifierRunResult(runResult)
      ? runResult.metrics.draftAcceptanceRate
      : null;
  const compressionRatios = runResult.turnTraces
    .map((trace) => trace.context.compressionRatio)
    .filter((value): value is number => value !== null);
  const verifierEscalationRate =
    mode === "draft_verifier" && isDraftVerifierRunResult(runResult)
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
    workflowFallbacks: runResult.turnTraces.flatMap(trace => trace.fallbacks ?? []),
    latencyMs: runResult.latencyMs,
    estimatedCostUsd: runResult.metrics.estimatedCostUsd,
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
    const draftRates = turns.flatMap(turn => turn.draftAccepted == null ? [] : [Number(turn.draftAccepted)]);
    const confidenceScores = turns.flatMap(turn => turn.confidenceScore ?? []);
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
      averageEstimatedCostUsd: roundCurrency(
        average(modeResults.map((result) => result.metrics.estimatedCostUsd)),
      ),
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
): Promise<RunResult | DraftVerifierRunResult> {
  const turns = buildBenchmarkConversation(task);
  const systemPrompt = buildBenchmarkSystemPrompt(task, mode, locale);
  const enabledTools = defaultEnabledToolsForTask(task);
  const transcript: ConversationMessage[] = [];
  const turnResults: Array<RunResult | DraftVerifierRunResult> = [];
  let workingMemory: string | null = null;

  for (const turn of turns) {
    transcript.push({ role: "user", content: turn });

    const runResult: RunResult | DraftVerifierRunResult =
      mode === "baseline"
        ? await runBaselineAgent({
            systemPrompt,
            userPrompt: turn,
            conversation: transcript,
            model: modelProfile.baseline,
            enabledTools,
            benchmarkTaskId: task.id,
            locale,
            providerConfig,
          })
        : await runDraftVerifierAgent({
            systemPrompt,
            userPrompt: turn,
            conversation: transcript,
            workingMemory,
            draftModel: modelProfile.draft,
            verifierModel: modelProfile.verifier,
            enabledTools,
            benchmarkTaskId: task.id,
            locale,
            providerConfig,
          });

    turnResults.push(runResult);
    transcript.push({ role: "assistant", content: runResult.outputText });
    if (isDraftVerifierRunResult(runResult)) {
      workingMemory = runResult.workingMemory;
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
