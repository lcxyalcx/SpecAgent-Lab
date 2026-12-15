import {
  AgentMode,
  Prisma,
  RunStatus,
  ToolCallStatus,
} from "@prisma/client";
import { translate } from "@/lib/locale";
import { NextResponse } from "next/server";
import { z } from "zod";

import {
  runBaselineAgent,
  type RunResult,
} from "@/lib/agents/baseline-agent";
import {
  runDraftVerifierAgent,
  type DraftVerifierRunResult,
} from "@/lib/agents/draft-verifier-agent";
import {
  apiProviderConfigSchema,
  sanitizeApiProviderConfig,
} from "@/lib/ai/config";
import {
  getModelOptionsForProvider,
  getProviderLabel,
  isKnownModelCompatibleWithProvider,
  type AiProvider,
} from "@/lib/ai/catalog";
import {
  getAiProvider,
  hasAiProviderCredentials,
} from "@/lib/ai/provider";
import {
  formatDatabaseError,
  getDatabaseState,
  getPrisma,
  resetDatabaseStateCache,
  withDatabaseTimeout,
} from "@/lib/db";
import {
  buildDatabaseState,
  type DatabaseState,
} from "@/lib/database-state";
import { persistRunRecordToFile } from "@/lib/persistence/file-store";
import {
  buildStorageInfo,
  type StorageInfo,
} from "@/lib/persistence/state";

const enabledToolSchema = z.enum([
  "calculator",
  "mockSearch",
  "productDb",
  "calendar",
]);

const agentRunRequestSchema = z
  .object({
    locale: z.enum(["en", "zh"]).default("en"),
    agentName: z.string().min(1).max(120),
    mode: z.enum(["baseline", "draft_verifier"]),
    systemPrompt: z.string().min(1).max(12_000),
    userPrompt: z.string().min(1).max(12_000),
    model: z.string().min(1).max(200),
    draftModel: z.string().min(1).max(200).optional(),
    verifierModel: z.string().min(1).max(200).optional(),
    enabledTools: z.array(enabledToolSchema).max(8).default([]),
    providerConfig: apiProviderConfigSchema.optional(),
  })
  .superRefine((value, context) => {
    if (value.mode === "draft_verifier") {
      const t = translate(value.locale);
      if (!value.draftModel) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["draftModel"],
          message: t("draftModel is required when mode is draft_verifier.", "草稿加校验模式需要指定草稿模型。"),
        });
      }

      if (!value.verifierModel) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["verifierModel"],
          message: t("verifierModel is required when mode is draft_verifier.", "草稿加校验模式需要指定审核模型。"),
        });
      }
    }
  });

export async function POST(request: Request) {
  let requestBody: unknown;

  try {
    requestBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: "The request body must be valid JSON.",
      },
      { status: 400 },
    );
  }

  const parsedRequest = agentRunRequestSchema.safeParse(requestBody);

  if (!parsedRequest.success) {
    const t = translate(requestBody && typeof requestBody === "object" && "locale" in requestBody && requestBody.locale === "zh" ? "zh" : "en");
    return NextResponse.json(
      {
        error: t("Some run settings are missing or invalid.", "部分运行设置缺失或无效。"),
        details: parsedRequest.error.flatten(),
      },
      { status: 400 },
    );
  }

  const input = parsedRequest.data;
  const { locale } = input;
  const t = translate(locale);
  const provider = getAiProvider(input.providerConfig);

  const modelCompatibilityError = getModelCompatibilityError(input, provider);
  if (modelCompatibilityError) {
    return NextResponse.json(
      {
        error: modelCompatibilityError,
        code: "MODEL_PROVIDER_MISMATCH",
      },
      { status: 400 },
    );
  }

  if (!hasAiProviderCredentials(input.providerConfig)) {
    return NextResponse.json(
      {
        error:
          provider === "siliconflow"
            ? t("Add your SiliconFlow key in API settings or set SILICONFLOW_API_KEY on the server.", "请在 API 设置中填写 SiliconFlow 密钥，或在服务器配置 SILICONFLOW_API_KEY。")
            : t("Add your OpenAI key in API settings or set OPENAI_API_KEY on the server.", "请在 API 设置中填写 OpenAI 密钥，或在服务器配置 OPENAI_API_KEY。"),
        code:
          provider === "siliconflow"
            ? "SILICONFLOW_NOT_CONFIGURED"
            : "OPENAI_NOT_CONFIGURED",
      },
      { status: 503 },
    );
  }

  try {
    let databaseState = await getDatabaseState(locale);
    const runName =
      input.mode === "baseline"
        ? t("Playground · Single agent", "试用台 · 单代理")
        : t("Playground · Draft and verify", "试用台 · 草稿加校验");
    const runResult =
      input.mode === "baseline"
        ? await runBaselineAgent({
            locale,
            systemPrompt: input.systemPrompt,
            userPrompt: input.userPrompt,
            model: input.model,
            enabledTools: input.enabledTools,
            providerConfig: input.providerConfig,
          })
        : await runDraftVerifierAgent({
            locale,
            systemPrompt: input.systemPrompt,
            userPrompt: input.userPrompt,
            draftModel: input.draftModel!,
            verifierModel: input.verifierModel!,
            enabledTools: input.enabledTools,
            providerConfig: input.providerConfig,
          });

    let runId = createTransientRunId();
    let persisted = false;
    let storage = buildStorageInfo(
      "none",
      databaseState.message ?? t("This run has not been saved.", "本次运行尚未保存。"),
      locale,
    );

    if (databaseState.available) {
      try {
        const prisma = getPrisma();
        const agentConfig = await withDatabaseTimeout(
          prisma.agentConfig.create({
            data: {
              name: input.agentName,
              mode:
                input.mode === "baseline"
                  ? AgentMode.BASELINE
                  : AgentMode.DRAFT_VERIFIER,
              model:
                input.mode === "baseline"
                  ? input.model
                  : `${input.draftModel} -> ${input.verifierModel}`,
              systemPrompt: input.systemPrompt,
              enabledTools: toJsonValue(input.enabledTools),
              toolConfig: toJsonValue({
                source: "playground",
                requestedMode: input.mode,
                agentName: input.agentName,
                providerConfig: sanitizeApiProviderConfig(input.providerConfig),
              }),
            },
          }),
        );

        const persistedRun = await withDatabaseTimeout(
          prisma.run.create({
            data: {
              name: runName,
              agentConfigId: agentConfig.id,
              status:
                runResult.status === "succeeded"
                  ? RunStatus.SUCCEEDED
                  : RunStatus.FAILED,
              input: toJsonValue({
                locale,
                mode: input.mode,
                agentName: input.agentName,
                systemPrompt: input.systemPrompt,
                userPrompt: input.userPrompt,
                conversation: runResult.conversation,
                model: input.model,
                draftModel: input.draftModel ?? null,
                verifierModel: input.verifierModel ?? null,
                enabledTools: input.enabledTools,
                providerConfig: sanitizeApiProviderConfig(input.providerConfig),
              }),
              output: toJsonValue(buildRunOutput(runResult)),
              summary: toJsonValue(buildRunSummary(input.mode, runResult)),
              metrics: toJsonValue(runResult.metrics),
              startedAt: new Date(runResult.startedAt),
              finishedAt: new Date(runResult.finishedAt),
            },
          }),
        );

        if (runResult.toolCalls.length > 0) {
          await withDatabaseTimeout(
            prisma.toolCall.createMany({
              data: runResult.toolCalls.map((toolCall, index) => ({
                runId: persistedRun.id,
                toolName: toolCall.toolName,
                sequence: index + 1,
                status: toolCall.success
                  ? ToolCallStatus.SUCCEEDED
                  : ToolCallStatus.FAILED,
                input: toJsonValue(toolCall.input),
                output: toJsonValue(toolCall.output),
                error: toJsonValue(
                  toolCall.error
                    ? {
                        message: toolCall.error,
                      }
                    : null,
                ),
                latencyMs: toolCall.latencyMs,
              })),
            }),
          );
        }

        runId = persistedRun.id;
        persisted = true;
        storage = buildStorageInfo("database", undefined, locale);
      } catch (error) {
        resetDatabaseStateCache();
        databaseState = buildDatabaseState(
          "unavailable",
          formatDatabaseError(error, locale),
          locale,
        );
        console.error("Playground persistence failed", {
          mode: input.mode,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    if (!persisted) {
      try {
        const filePersistence = await persistRunRecordToFile({
          id: runId,
          name: runName,
          status:
            runResult.status === "succeeded"
              ? RunStatus.SUCCEEDED
              : RunStatus.FAILED,
          input: {
            locale,
            mode: input.mode,
            agentName: input.agentName,
            systemPrompt: input.systemPrompt,
            userPrompt: input.userPrompt,
            conversation: runResult.conversation,
            model: input.model,
            draftModel: input.draftModel ?? null,
            verifierModel: input.verifierModel ?? null,
            enabledTools: input.enabledTools,
            providerConfig: sanitizeApiProviderConfig(input.providerConfig),
          },
          output: buildRunOutput(runResult),
          summary: buildRunSummary(input.mode, runResult),
          metrics: runResult.metrics,
          startedAt: new Date(runResult.startedAt),
          finishedAt: new Date(runResult.finishedAt),
          agentConfig: {
            name: input.agentName,
            mode:
              input.mode === "baseline"
                ? AgentMode.BASELINE
                : AgentMode.DRAFT_VERIFIER,
            model:
              input.mode === "baseline"
                ? input.model
                : `${input.draftModel} -> ${input.verifierModel}`,
            systemPrompt: input.systemPrompt,
            enabledTools: input.enabledTools,
            toolConfig: {
              source: "playground",
              requestedMode: input.mode,
              agentName: input.agentName,
              providerConfig: sanitizeApiProviderConfig(input.providerConfig),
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
            error: toolCall.error
              ? {
                  message: toolCall.error,
                }
              : null,
            latencyMs: toolCall.latencyMs,
          })),
        });
        runId = filePersistence.runId;
        persisted = true;
        const fileStorage = buildStorageInfo("file", undefined, locale);
        storage = databaseState.message && databaseState.status !== "ready"
          ? { ...fileStorage, message: `${fileStorage.message} ${databaseState.message}` }
          : fileStorage;
      } catch (error) {
        storage = buildStorageInfo(
          "none",
          t("Could not save to the database or a local file. Copy the results before refreshing.", "数据库和本地文件均无法保存，请在刷新前复制结果。"),
          locale,
        );
        console.error("Playground file persistence failed", {
          mode: input.mode,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    const responseBody = buildResponseBody(
      runId,
      persisted,
      databaseState,
      storage,
      input.mode,
      runResult,
    );

    if (runResult.status === "failed") {
      return NextResponse.json(
        {
          ...responseBody,
          error: runResult.error ?? t("The agent run failed.", "智能体运行失败。"),
        },
        { status: 500 },
      );
    }

    return NextResponse.json(responseBody);
  } catch (error) {
    console.error("Agent run route failed", {
      mode: input.mode,
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return NextResponse.json(
      {
        error: t("Could not run this prompt.", "无法运行此提示词。"),
      },
      { status: 500 },
    );
  }
}

function buildResponseBody(
  runId: string,
  persisted: boolean,
  persistence: DatabaseState,
  storage: StorageInfo,
  mode: "baseline" | "draft_verifier",
  runResult: RunResult | DraftVerifierRunResult,
) {
  const draftAccepted =
    mode === "draft_verifier" && "workflow" in runResult
      ? runResult.metrics.draftAccepted
      : null;

  return {
    runId,
    persisted,
    persistence,
    storage,
    mode,
    status: runResult.status,
    output: runResult.outputText,
    latency: runResult.latencyMs,
    cost: runResult.metrics.estimatedCostUsd,
    toolCalls: runResult.toolCalls,
    draftAccepted,
    result: runResult,
  };
}

function createTransientRunId() {
  return `playground_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildRunOutput(runResult: RunResult | DraftVerifierRunResult) {
  if ("workflow" in runResult) {
    return {
      outputText: runResult.outputText,
      context: runResult.context,
      turnTrace: runResult.turnTrace,
      turnTraces: runResult.turnTraces,
      draft: runResult.draft,
      verifier: runResult.verifier,
      workingMemory: runResult.workingMemory,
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

function buildRunSummary(
  mode: "baseline" | "draft_verifier",
  runResult: RunResult | DraftVerifierRunResult,
) {
  return {
    mode,
    status: runResult.status,
    latencyMs: runResult.latencyMs,
    estimatedCostUsd: runResult.metrics.estimatedCostUsd,
    toolCallCount: runResult.metrics.toolCallCount,
    toolErrorCount: runResult.metrics.toolErrorCount,
    turnCount: runResult.turnTraces.length,
    draftAccepted:
      mode === "draft_verifier" && "workflow" in runResult
        ? runResult.metrics.draftAccepted
        : null,
  };
}

function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

function getModelCompatibilityError(
  input: z.infer<typeof agentRunRequestSchema>,
  provider: AiProvider,
) {
  const t = translate(input.locale);
  const checks =
    input.mode === "baseline"
      ? [{ field: t("model", "模型"), value: input.model }]
      : [
          { field: t("draft model", "草稿模型"), value: input.draftModel ?? "" },
          { field: t("verifier model", "审核模型"), value: input.verifierModel ?? "" },
        ];

  const mismatch = checks.find(
    (entry) =>
      entry.value &&
      !isKnownModelCompatibleWithProvider(entry.value, provider),
  );

  if (!mismatch) {
    return null;
  }

  return [
    t(`${getProviderLabel(provider)} does not support the selected ${mismatch.field} “${mismatch.value}”. `, `${getProviderLabel(provider)} 不支持所选的${mismatch.field}「${mismatch.value}」。`),
    t(`Choose ${getModelOptionsForProvider(provider).join(" / ")} or switch providers.`, `请选择 ${getModelOptionsForProvider(provider).join(" / ")} 或切换服务商。`),
  ].join("");
}
