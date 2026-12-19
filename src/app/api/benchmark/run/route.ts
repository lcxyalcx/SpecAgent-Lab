import { NextResponse } from "next/server";
import { z } from "zod";

import { isKnownModelCompatibleWithProvider } from "@/lib/ai/catalog";
import { apiProviderConfigSchema } from "@/lib/ai/config";
import { getAiProvider, getModelOptions, hasAiProviderCredentials } from "@/lib/ai/provider";
import { checkJudgeControls } from "@/lib/benchmark/judge-controls";
import { configuredLivePrices } from "@/lib/benchmark/live-cost";
import { resolveBenchmarkModelProfile, runBenchmark } from "@/lib/benchmark/runner";
import { modelRoleConflicts } from "@/lib/benchmark/verification";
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
  routingPolicy: z.literal("difficulty").optional(),
  qualityGate: z.boolean().optional(),
  capabilityRouting: z.boolean().optional(),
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

  const { locale, taskIds, modes, useLlmJudge, modelProfile, providerConfig, routingPolicy, qualityGate, capabilityRouting } = parsedRequest.data;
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

  const routed = routingPolicy === "difficulty";
  if (capabilityRouting && !qualityGate) {
    return NextResponse.json({
      error: t("Capability routing requires checks for both models.", "胜任判断需要启用双模型质检。"),
    }, { status: 400 });
  }
  if (qualityGate && !routed) {
    return NextResponse.json({
      error: t("Quality checks require difficulty routing.", "请先启用按难度路由，再开启质量检查。"),
    }, { status: 400 });
  }
  if (routed && (provider === "lab_sim" || modes.length !== 2)) {
    return NextResponse.json({
      error: t(
        "Difficulty routing requires live models and a paired comparison with a single agent.",
        "按难度路由需使用真实模型，并与单代理运行相同的题目。",
      ),
    }, { status: 400 });
  }

  if (!hasAiProviderCredentials(providerConfig)) {
    if (provider === "local") {
      return NextResponse.json({
        error: t("Configure local model endpoints on the server.", "请在服务器配置本地模型端口。"),
        code: "LOCAL_NOT_CONFIGURED",
      }, { status: 503 });
    }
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

  const profile = resolveBenchmarkModelProfile(providerConfig, modelProfile);
  if (routed && Object.values(modelRoleConflicts(profile, Boolean(useLlmJudge))).some(Boolean)) {
    return NextResponse.json({
      error: t(
        "Use the baseline model for large-model answers and review. Select a distinct small model and a separate judge if enabled.",
        "大模型直答和校验须使用基线模型。请另选小模型，启用裁判时须选择独立模型。",
      ),
    }, { status: 400 });
  }
  if (routed && provider === "local") {
    const available = getModelOptions();
    const selected = [profile.baseline, profile.draft, ...(useLlmJudge ? [profile.judge] : [])];
    if (!selected.every(model => available.includes(model))) {
      return NextResponse.json({
        error: t("A selected local model has no configured endpoint.", "所选本地模型缺少可用的服务端口。"),
      }, { status: 400 });
    }
  }

  try {
    const { persistRuns } = parsedRequest.data;
    let databaseState = persistRuns ? await getDatabaseState(locale) : null;
    // Validate the plan and price configuration before sending any control requests.
    const prices = routed ? configuredLivePrices() : undefined;
    const controls = routed && useLlmJudge
      ? await checkJudgeControls(profile.judge, locale, providerConfig)
      : undefined;
    const result = await runBenchmark({
      locale,
      taskIds,
      modes,
      ...(routed && {
        routingPolicy, qualityGate, capabilityRouting, counterbalance: true, toolPolicy: "advisory", prices,
        judgeControlsPassed: controls?.passed,
      }),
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
      ...(controls && { controls }),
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
