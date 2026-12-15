import { NextResponse } from "next/server";
import { z } from "zod";

import { isKnownModelCompatibleWithProvider } from "@/lib/ai/catalog";
import { apiProviderConfigSchema } from "@/lib/ai/config";
import { getAiProvider, hasAiProviderCredentials } from "@/lib/ai/provider";
import { runBenchmark } from "@/lib/benchmark/runner";
import { MAX_BENCHMARK_TASKS } from "@/lib/benchmark/task-categories";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import { translate } from "@/lib/locale";
import { getDatabaseState } from "@/lib/db";
import { buildDatabaseState } from "@/lib/database-state";
import { buildStorageInfo } from "@/lib/persistence/state";

const benchmarkRunRequestSchema = z.object({
  locale: z.enum(["en", "zh"]).default("en"),
  taskIds: z
    .array(z.string().min(1))
    .min(1)
    .max(MAX_BENCHMARK_TASKS)
    .refine((ids) => new Set(ids).size === ids.length),
  modes: z
    .array(z.enum(["baseline", "draft_verifier"]))
    .min(1)
    .max(2)
    .refine((modes) => new Set(modes).size === modes.length),
  persistRuns: z.boolean().default(true),
  useLlmJudge: z.boolean().optional(),
  modelProfile: z
    .object({
      baseline: z.string().trim().min(1).max(200).optional(),
      draft: z.string().trim().min(1).max(200).optional(),
      verifier: z.string().trim().min(1).max(200).optional(),
      judge: z.string().trim().min(1).max(200).optional(),
    })
    .optional(),
  providerConfig: apiProviderConfigSchema.optional(),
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

  const parsedRequest = benchmarkRunRequestSchema.safeParse(requestBody);
  const t = translate(
    requestBody &&
      typeof requestBody === "object" &&
      "locale" in requestBody &&
      requestBody.locale === "zh"
      ? "zh"
      : "en",
  );

  if (!parsedRequest.success) {
    return NextResponse.json(
      {
        error: t(
          "Check the tasks, workflows and model settings.",
          "请检查任务、工作流、语言和模型设置。",
        ),
        details: parsedRequest.error.flatten(),
      },
      { status: 400 },
    );
  }

  const { locale, taskIds, modes, useLlmJudge, modelProfile, providerConfig } = parsedRequest.data;
  const validTaskIds = new Set(getBenchmarkTasks(locale).map((task) => task.id));
  const invalidTaskIds = taskIds.filter((taskId) => !validTaskIds.has(taskId));
  let provider;
  try {
    provider = getAiProvider(providerConfig);
  } catch {
    return NextResponse.json(
      {
        error: t(
          "Check the model provider configured on the server.",
          "请检查服务器上的模型服务配置。",
        ),
      },
      { status: 503 },
    );
  }
  if (
    Object.values(modelProfile ?? {}).some(
      (model) => model && !isKnownModelCompatibleWithProvider(model, provider),
    )
  ) {
    return NextResponse.json(
      {
        error: t(
          "The selected model is unavailable from this provider.",
          "当前服务商不支持所选模型。",
        ),
      },
      { status: 400 },
    );
  }

  if (invalidTaskIds.length > 0) {
    return NextResponse.json(
      {
        error: t("One or more task IDs are unknown.", "有任务 ID 无效，请重新选择。"),
        invalidTaskIds,
      },
      { status: 400 },
    );
  }

  if (!hasAiProviderCredentials(providerConfig)) {
    return NextResponse.json(
      {
        error:
          provider === "siliconflow"
            ? t(
                "Save a key in API settings or set SILICONFLOW_API_KEY.",
                "请在 API 设置中保存密钥，或配置 SILICONFLOW_API_KEY。",
              )
            : t(
                "Save a key in API settings or set OPENAI_API_KEY.",
                "请在 API 设置中保存密钥，或配置 OPENAI_API_KEY。",
              ),
        code: provider === "siliconflow" ? "SILICONFLOW_NOT_CONFIGURED" : "OPENAI_NOT_CONFIGURED",
      },
      { status: 503 },
    );
  }

  try {
    const { persistRuns } = parsedRequest.data;
    let databaseState = persistRuns ? await getDatabaseState(locale) : null;
    const result = await runBenchmark({
      locale,
      taskIds,
      modes,
      useLlmJudge,
      modelProfile,
      providerConfig,
      persistRuns,
      databaseAvailable: databaseState?.available,
    });
    let storage = result.storage;

    if (result.persistenceIssue) {
      databaseState = buildDatabaseState("unavailable", result.persistenceIssue, locale);
    }

    if (
      (storage.target === "file" || storage.target === "mixed") &&
      databaseState?.configured &&
      databaseState.message
    ) {
      storage = buildStorageInfo(
        storage.target,
        `${storage.message} ${t("Database status", "数据库状态")} · ${databaseState.message}`,
        locale,
      );
    }

    return NextResponse.json({
      ...result,
      storage,
      persistence: databaseState,
    });
  } catch (error) {
    console.error("Benchmark run route failed", {
      error: error instanceof Error ? error.message : "Unknown error",
    });

    return NextResponse.json(
      {
        error: t("Could not start the batch.", "批量测试启动失败。"),
      },
      { status: 500 },
    );
  }
}
