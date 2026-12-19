"use client";

import Link from "next/link";
import { useLocale } from "@/components/locale";
import { translate, type Locale } from "@/lib/locale";
import { useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Brain,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Cpu,
  Sparkles,
  TriangleAlert,
  Wrench,
  Zap,
} from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useLocalApiConfig } from "@/hooks/use-local-api-config";
import {
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
  getProviderLabel,
  type AiProvider,
} from "@/lib/ai/catalog";
import type { StorageInfo } from "@/lib/persistence/state";
import { cn } from "@/lib/utils";

function getPlaygroundOptions(locale: Locale) {
  const t = translate(locale);
  const toolOptions = [
    {
      id: "calculator",
      label: t("Calculator", "计算器"),
      description: t("Evaluate arithmetic expressions with input checks.", "检查算式并计算结果。"),
    },
    {
      id: "mockSearch",
      label: t("Local search", "本地搜索"),
      description: t("Look up information in the sample knowledge base.", "查询示例知识库。"),
    },
    {
      id: "productDb",
      label: t("Product catalog", "商品目录"),
      description: t("Look up prices and specifications.", "查询商品价格和规格。"),
    },
    {
      id: "calendar",
      label: t("Calendar", "日历"),
      description: t("Find open slots in a sample calendar.", "查看示例日历中的空闲时段。"),
    },
  ] as const;

  const modeOptions = [
    {
      value: "baseline",
      label: t("Single agent", "单代理"),
      description: t("One agent answers and calls tools as needed.", "一个智能体负责回答，并按需调用工具。"),
    },
    {
      value: "draft_verifier",
      label: t("Draft and verify", "草稿加校验"),
      description: t("A second model reviews the draft before responding.", "一个模型生成草稿，另一个模型审核后再回复。"),
    },
  ] as const;

  const promptPresets = [
    {
      id: "laptop",
      label: t("Laptop advice", "选购电脑"),
      systemPrompt:
        t("You are a product advisor. Use tools when needed, explain trade-offs, and give reliable, practical advice.", "你是一名产品顾问。请按需调用工具，分析不同选择的利弊，并给出可靠、实用的建议。"),
      userPrompt:
        t("I travel often for work and do some light coding. My budget is $1,400 and battery life matters most. Which laptop would you choose, and what would I give up?", "我经常出差，偶尔写点代码。预算 1,400 美元，最在意续航。你会推荐哪款笔记本电脑？我需要做哪些取舍？"),
      enabledTools: ["productDb", "mockSearch", "calculator"] as EnabledTool[],
    },
    {
      id: "refund",
      label: t("Refund", "退款处理"),
      systemPrompt:
        t("You work in customer support. Check the facts, explain what the policy allows, and give clear next steps.", "你是一名客服专员。请核实事实，解释相关政策，并明确下一步怎么做。"),
      userPrompt:
        t("An order arrived two days late. Support initially offered compensation, then said the order did not qualify. Draft a response that respects the policy and addresses the customer’s frustration.", "订单晚到了两天。客服起初答应赔偿，后来又说订单不符合条件。请写一段符合政策、又能回应顾客不满的回复。"),
      enabledTools: ["mockSearch", "calculator"] as EnabledTool[],
    },
    {
      id: "prd",
      label: t("Requirements", "需求梳理"),
      systemPrompt:
        t("Help clarify product requirements. Identify users, use cases, goals, non-goals and success metrics before proposing a solution.", "请帮我梳理产品需求。提出方案前，先明确用户、使用场景、目标、暂不解决的问题和成功指标。"),
      userPrompt:
        t("We want to build AI meeting notes, but the requirements are scattered. What should we ask first? Then outline the requirements.", "我们想做一个 AI 会议纪要功能，目前需求很零散。应该先问哪些问题？请再列出需求大纲。"),
      enabledTools: ["mockSearch"] as EnabledTool[],
    },
    {
      id: "analysis",
      label: t("Data analysis", "数据分析"),
      systemPrompt:
        t("You are a careful data analyst. Separate facts from hypotheses and recommendations. Consider multiple possible causes.", "你是一名严谨的数据分析师。请区分事实、假设和建议，并考虑多种可能的原因。"),
      userPrompt:
        t("Conversion suddenly dropped in a new acquisition channel. We suspect lower traffic quality, a page change or a tracking issue. What should we investigate first?", "新获客渠道的转化率突然下降。我们怀疑是流量质量下降、页面改版或埋点异常。应该先排查什么？"),
      enabledTools: ["mockSearch", "calculator"] as EnabledTool[],
    },
  ] as const;

  return { toolOptions, modeOptions, promptPresets };
}

type Mode = "baseline" | "draft_verifier";
type EnabledTool = "calculator" | "mockSearch" | "productDb" | "calendar";

type PlaygroundRunResponse = {
  runId: string;
  persisted: boolean;
  persistence: {
    status: "ready" | "not_configured" | "unavailable";
    configured: boolean;
    available: boolean;
    message: string | null;
  };
  storage: StorageInfo;
  mode: Mode;
  status: "succeeded" | "failed";
  output: string;
  latency: number;
  cost: number;
  toolCalls: ToolCallRecord[];
  draftAccepted: boolean | null;
  result: BaselineRunResult | DraftVerifierRunResult;
  error?: string;
};

type ToolCallRecord = {
  toolCallId: string;
  toolName: string;
  stepNumber: number | null;
  input: unknown;
  output: unknown | null;
  success: boolean;
  latencyMs: number;
  error: string | null;
};

type BaselineRunResult = {
  status: "succeeded" | "failed";
  model: string;
  outputText: string;
  error: string | null;
  latencyMs: number;
  toolCalls: ToolCallRecord[];
  metrics: {
    toolCallCount: number;
    toolErrorCount: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
};

type DraftVerifierRunResult = BaselineRunResult & {
  workflow: "speculative-style draft-verifier";
  draftModel: string;
  verifierModel: string;
  draft: {
    draftAnswer: string;
    draftPlan: string[];
    expectedToolCalls: string[];
    latencyMs: number;
  };
  verifier: {
    decision: "accept" | "revise" | "reject";
    reason: string;
    confidenceScore: number;
    latencyMs: number;
  };
  metrics: BaselineRunResult["metrics"] & {
    draftLatencyMs: number;
    verifierLatencyMs: number;
    totalLatencyMs: number;
    draftAccepted: boolean;
    draftAcceptanceRate: number;
    confidenceScore: number;
  };
};

type FormState = {
  agentName: string;
  mode: Mode;
  presetId: string;
  systemPrompt?: string;
  userPrompt?: string;
  model: string;
  draftModel: string;
  verifierModel: string;
  enabledTools: EnabledTool[];
};

function getAutoAgentName(mode: Mode) {
  return mode === "baseline" ? "SpecAgent Playground" : "SpecAgent Draft + Verify";
}

function buildDefaultFormState(provider: AiProvider): FormState {
  const defaults = getDefaultModelsForProvider(provider);

  return {
    agentName: getAutoAgentName("baseline"),
    mode: "baseline",
    presetId: "laptop",
    model: defaults.baseline,
    draftModel: defaults.draft,
    verifierModel: defaults.verifier,
    enabledTools: ["productDb", "mockSearch", "calculator"],
  };
}

function normalizeFormState(formState: FormState, provider: AiProvider): FormState {
  const defaults = getDefaultModelsForProvider(provider);
  const providerModels = new Set<string>(getModelOptionsForProvider(provider));
  const resolveModel = (modelId: string, fallback: string) =>
    providerModels.has(modelId) ? modelId : fallback;

  return {
    ...formState,
    model: resolveModel(formState.model, defaults.baseline),
    draftModel: resolveModel(formState.draftModel, defaults.draft),
    verifierModel: resolveModel(formState.verifierModel, defaults.verifier),
  };
}

const compactCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

type AgentPlaygroundProps = {
  defaultProvider: AiProvider;
};

function isPlaygroundRunResponse(
  value: PlaygroundRunResponse | { error?: string; code?: string },
): value is PlaygroundRunResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "toolCalls" in value &&
    Array.isArray(value.toolCalls) &&
    "result" in value &&
    typeof value.result === "object" &&
    value.result !== null
  );
}

export function AgentPlayground({ defaultProvider }: AgentPlaygroundProps) {
  const { locale, t } = useLocale();
  const { toolOptions, modeOptions, promptPresets } = getPlaygroundOptions(locale);
  const [rawFormState, setFormState] = useState<FormState>(() =>
    buildDefaultFormState(defaultProvider),
  );
  const [runResult, setRunResult] = useState<PlaygroundRunResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { providerConfig, isConfigured, isReady, isLocalSimulation } = useLocalApiConfig();
  const activeProvider = providerConfig?.provider ?? defaultProvider;
  const availableModels = useMemo(
    () => getModelOptionsForProvider(activeProvider),
    [activeProvider],
  );
  const formState = useMemo(
    () => normalizeFormState(rawFormState, activeProvider),
    [rawFormState, activeProvider],
  );

  const preset = promptPresets.find((item) => item.id === formState.presetId) ?? promptPresets[0];
  const systemPrompt = formState.systemPrompt ?? preset.systemPrompt;
  const userPrompt = formState.userPrompt ?? preset.userPrompt;
  const selectedToolCount = formState.enabledTools.length;

  const toolHealth = useMemo(() => {
    if (!runResult) {
      return 100;
    }

    if (runResult.toolCalls.length === 0) {
      return 100;
    }

    const successfulCalls = runResult.toolCalls.filter((toolCall) => toolCall.success).length;
    return Math.round((successfulCalls / runResult.toolCalls.length) * 100);
  }, [runResult]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/agent/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          locale,
          agentName: formState.agentName,
          mode: formState.mode,
          systemPrompt,
          userPrompt,
          model:
            formState.mode === "baseline" ? formState.model : formState.draftModel,
          draftModel:
            formState.mode === "draft_verifier" ? formState.draftModel : undefined,
          verifierModel:
            formState.mode === "draft_verifier"
              ? formState.verifierModel
              : undefined,
          enabledTools: formState.enabledTools,
          providerConfig: providerConfig ?? undefined,
        }),
      });

      const payload = (await response.json()) as PlaygroundRunResponse & {
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        if (isPlaygroundRunResponse(payload)) {
          setRunResult(payload);
        }
        const suffix = payload.code ? ` [${payload.code}]` : "";
        const detail =
          isPlaygroundRunResponse(payload) &&
          payload.result?.error &&
          payload.result.error !== payload.error
            ? ` ${payload.result.error}`
            : "";
        setErrorMessage(`${payload.error ?? t("The run could not finish.", "本次运行未完成。")}${detail}${suffix}`);
        return;
      }

      setRunResult(payload);
    } catch {
      setErrorMessage(t("Connection lost. Please try again.", "连接已断开，请重试。"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("Workflow evaluation", "工作流评测")}
        title={t("Playground", "试用台")}
        description={t("Run a sample or ask your own question to see how the model uses tools.", "用示例或自己的问题测试模型，看看它调用了哪些工具。")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="rounded-md border-primary/25 bg-primary/5 px-2.5 py-1 text-primary">
              {t("Built-in tools", "内置工具")}
            </Badge>
            <Badge variant="outline" className="rounded-md px-2.5 py-1">
              {t("Custom prompts", "自定义提示词")}
            </Badge>
          </div>
        }
      />

      <section className="grid gap-5 xl:grid-cols-[25rem_1fr]">
        <Card className="bg-card/85 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bot className="size-4 text-primary" aria-hidden="true" />
              {t("Run settings", "运行设置")}
            </CardTitle>
            <CardDescription>{t("Start with the defaults or change the prompt, model and tools.", "可以先用默认设置试一次，再调整提示词、模型和工具。")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-5" onSubmit={handleSubmit}>
              <div className="grid gap-2">
                <Label htmlFor="agent-name">{t("Agent name", "智能体名称")}</Label>
                <Input
                  id="agent-name"
                  value={formState.agentName}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      agentName: event.target.value,
                    }))
                  }
                  placeholder={t("Travel assistant", "旅行助手")}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="agent-mode">{t("Mode", "运行模式")}</Label>
                <Select
                  key={locale}
                  value={formState.mode}
                  onValueChange={(value: Mode) =>
                    setFormState((current) => ({
                      ...current,
                      mode: value,
                      agentName: getAutoAgentName(value),
                    }))
                  }
                >
                  <SelectTrigger id="agent-mode" className="w-full">
                    <SelectValue placeholder={t("Select a mode", "选择模式")} />
                  </SelectTrigger>
                  <SelectContent>
                    {modeOptions.map((mode) => (
                      <SelectItem key={mode.value} value={mode.value}>
                        {mode.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground">
                  {modeOptions.find((mode) => mode.value === formState.mode)?.description}
                </p>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="system-prompt">{t("System prompt", "系统提示词")}</Label>
                <div className="flex flex-wrap gap-2">
                  {promptPresets.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setFormState((current) => ({
                          ...current,
                          presetId: preset.id,
                          systemPrompt: undefined,
                          userPrompt: undefined,
                          enabledTools: [...preset.enabledTools],
                        }))
                      }
                    >
                      {preset.label}
                    </Button>
                  ))}
                </div>
                <Textarea
                  id="system-prompt"
                  className="min-h-40"
                  value={systemPrompt}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      systemPrompt: event.target.value,
                    }))
                  }
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="user-prompt">{t("User prompt", "用户提示词")}</Label>
                <Textarea
                  id="user-prompt"
                  className="min-h-32"
                  value={userPrompt}
                  onChange={(event) =>
                    setFormState((current) => ({
                      ...current,
                      userPrompt: event.target.value,
                    }))
                  }
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {formState.mode === "baseline" ? (
                  <div className="grid gap-2 md:col-span-2">
                    <Label htmlFor="primary-model">{t("Model", "模型")}</Label>
                    <Select
                      value={formState.model}
                      onValueChange={(value) =>
                        setFormState((current) => ({ ...current, model: value }))
                      }
                    >
                      <SelectTrigger id="primary-model" className="w-full">
                        <SelectValue placeholder={t("Choose a model", "选择模型")} />
                      </SelectTrigger>
                      <SelectContent>
                        {availableModels.map((model) => (
                          <SelectItem key={model} value={model}>
                            {model}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="draft-model">{t("Draft model", "草稿模型")}</Label>
                      <Select
                        value={formState.draftModel}
                        onValueChange={(value) =>
                          setFormState((current) => ({ ...current, draftModel: value }))
                        }
                      >
                        <SelectTrigger id="draft-model" className="w-full">
                          <SelectValue placeholder={t("Choose a draft model", "选择草稿模型")} />
                        </SelectTrigger>
                        <SelectContent>
                          {availableModels.map((model) => (
                            <SelectItem key={model} value={model}>
                              {model}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2 md:col-span-2">
                      <Label htmlFor="verifier-model">{t("Verifier", "审核模型")}</Label>
                      <Select
                        value={formState.verifierModel}
                        onValueChange={(value) =>
                          setFormState((current) => ({
                            ...current,
                            verifierModel: value,
                          }))
                        }
                      >
                        <SelectTrigger id="verifier-model" className="w-full">
                          <SelectValue placeholder={t("Choose a verifier", "选择审核模型")} />
                        </SelectTrigger>
                        <SelectContent>
                          {availableModels.map((model) => (
                            <SelectItem key={model} value={model}>
                              {model}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </>
                )}
              </div>

              <div className="grid gap-3">
                <div className="flex items-center justify-between gap-3">
                  <Label>{t("Tools", "工具")}</Label>
                  <Badge variant="secondary" className="rounded-md px-2.5 py-1">
                    {t(`${selectedToolCount} selected`, `已选 ${selectedToolCount} 个`)}
                  </Badge>
                </div>
                <div className="grid gap-3">
                  {toolOptions.map((tool) => {
                    const isSelected = formState.enabledTools.includes(tool.id);

                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() =>
                          setFormState((current) => ({
                            ...current,
                            enabledTools: current.enabledTools.includes(tool.id)
                              ? current.enabledTools.filter((value) => value !== tool.id)
                              : [...current.enabledTools, tool.id],
                          }))
                        }
                        className={cn(
                          "grid gap-1 rounded-lg border px-3 py-3 text-left transition-colors",
                          isSelected
                            ? "border-primary/35 bg-primary/6"
                            : "border-border bg-background hover:bg-muted/40",
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-medium">{tool.label}</span>
                          <Badge
                            variant={isSelected ? "default" : "outline"}
                            className="rounded-md px-2 py-0.5"
                          >
                            {isSelected ? t("On", "已启用") : t("Off", "已关闭")}
                          </Badge>
                        </div>
                        <p className="text-sm leading-6 text-muted-foreground">
                          {tool.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-foreground">{t("Run summary", "运行方式")}</div>
                    <p className="text-sm text-muted-foreground">
                      {formState.mode === "baseline"
                        ? t(`A ${getProviderLabel(activeProvider)} model will answer and log each tool call.`, `由 ${getProviderLabel(activeProvider)} 模型回答，并记录每次工具调用。`)
                        : t(`One ${getProviderLabel(activeProvider)} model will draft the answer and another will review it.`, `由一个 ${getProviderLabel(activeProvider)} 模型起草回答，另一个模型负责审核。`)}
                    </p>
                  </div>
                  <div className="flex size-10 items-center justify-center rounded-lg border border-primary/20 bg-primary/8 text-primary">
                    {formState.mode === "baseline" ? (
                      <Cpu className="size-4" aria-hidden="true" />
                    ) : (
                      <Sparkles className="size-4" aria-hidden="true" />
                    )}
                  </div>
                </div>
                <Button type="submit" size="lg" disabled={isSubmitting || !isReady}>
                  {isSubmitting ? (
                    <>
                      <Activity className="size-4 animate-spin" aria-hidden="true" />
                      {t("Running…", "运行中…")}
                    </>
                  ) : !isReady ? (
                    <>
                      <Activity className="size-4 animate-spin" aria-hidden="true" />
                      {t("Loading…", "加载中…")}
                    </>
                  ) : (
                    <>
                      <Zap className="size-4" aria-hidden="true" />
                      {t("Run", "运行")}
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-5">
          {errorMessage ? (
            <Alert variant="destructive">
              <TriangleAlert className="size-4" aria-hidden="true" />
              <AlertTitle>{t("Run failed", "运行失败")}</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          {isReady ? (
            <Alert>
              <Sparkles className="size-4" aria-hidden="true" />
              <AlertTitle>
                {isConfigured
                  ? t("Browser settings", "浏览器配置")
                  : activeProvider === "lab_sim"
                    ? "Lab Sim"
                    : t("Server settings", "服务器配置")}
              </AlertTitle>
              <AlertDescription>
                {isConfigured
                  ? providerConfig?.provider === "lab_sim"
                    ? t("Lab Sim runs locally without an API key or model charges.", "Lab Sim 在本地运行，无需 API 密钥，不产生模型费用。")
                    : t(`This run will use your saved ${getProviderLabel(providerConfig?.provider ?? defaultProvider)} key. Usage charges may apply.`, `将使用已保存的 ${getProviderLabel(providerConfig?.provider ?? defaultProvider)} 密钥，可能产生费用。`)
                  : activeProvider === "lab_sim"
                    ? t("No provider selected. Local runs need no API key and incur no model charges.", "未选择服务商。本地运行无需 API 密钥，不产生模型费用。")
                    : t(`This run uses the server’s ${getProviderLabel(defaultProvider)} key. If unavailable, save a key first. Usage charges may apply.`, `将使用服务器上的 ${getProviderLabel(defaultProvider)} 密钥，可能产生费用。如果不可用，请先保存密钥。`)}
                <Link href="/#settings" className="underline underline-offset-4">{t("Open API settings", "打开 API 设置")}</Link>
              </AlertDescription>
            </Alert>
          ) : null}

          {activeProvider === "lab_sim" || isLocalSimulation ? (
            <Alert>
              <Sparkles className="size-4" aria-hidden="true" />
              <AlertTitle>{t("How the local run works", "本地运行原理")}</AlertTitle>
              <AlertDescription>
                {t("Fixed rules generate responses and tool calls. Timing and usage estimates cannot predict live performance.", "Lab Sim 按固定规则回答和调用工具。耗时和用量是模拟值，不能预测真实模型表现。")}
              </AlertDescription>
            </Alert>
          ) : null}

          {runResult && runResult.persisted ? (
            <Alert>
              <Sparkles className="size-4" aria-hidden="true" />
              <AlertTitle>
                {runResult.storage.target === "file"
                  ? t(`Saved to ${runResult.storage.label}`, `已保存至${runResult.storage.label}`)
                  : t("Run saved", "运行记录已保存")}
              </AlertTitle>
              <AlertDescription className="flex flex-wrap items-center gap-3">
                <span>{runResult.storage.message}</span>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/runs/${encodeURIComponent(runResult.runId)}`}>
                    {t("Run details", "运行详情")}
                  </Link>
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}

          {runResult && !runResult.persisted ? (
            <Alert>
              <TriangleAlert className="size-4" aria-hidden="true" />
              <AlertTitle>{t("Run not saved", "运行记录未保存")}</AlertTitle>
              <AlertDescription>
                {runResult.storage.message ??
                  (runResult.persistence.status === "not_configured"
                    ? t("DATABASE_URL is missing. Copy any results you need before refreshing.", "尚未配置 DATABASE_URL，请在刷新前复制所需结果。")
                    : runResult.persistence.message ??
                      t("Database unavailable. Copy any results you need before refreshing.", "数据库不可用，请在刷新前复制所需结果。"))}
              </AlertDescription>
            </Alert>
          ) : null}

          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              icon={Clock3}
              label={t("Total time", "总耗时")}
              value={runResult ? formatMs(runResult.latency) : "—"}
              hint={t("End-to-end latency", "端到端延迟")}
            />
            <MetricCard
              icon={CircleDollarSign}
              label={t("Estimated cost", "预估费用")}
              value={runResult ? compactCurrency.format(runResult.cost) : "—"}
              hint={t("USD based on tokens", "按 token 用量估算，单位为美元")}
            />
            <MetricCard
              icon={Wrench}
              label={t("Tool calls", "工具调用")}
              value={runResult ? String(runResult.toolCalls.length) : "—"}
              hint={t("Includes failed calls", "含失败的调用")}
            />
            <MetricCard
              icon={CheckCircle2}
              label={t("Draft status", "草稿状态")}
              value={
                !runResult
                  ? "—"
                  : runResult.draftAccepted === null
                    ? t("N/A", "不适用")
                    : runResult.draftAccepted
                      ? t("Accepted", "通过")
                      : t("Rejected", "未通过")
              }
              hint={t("Verifier decision", "审核结论")}
            />
          </section>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Brain className="size-4 text-primary" aria-hidden="true" />
                {t("Results", "运行结果")}
              </CardTitle>
              <CardDescription>
                {t("Inspect the response, timeline and tools.", "查看回答、时间线和工具调用。")}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5">
              {isSubmitting && !runResult ? <ResultLoading /> : null}

              {!isSubmitting && !runResult ? (
                <div className="grid gap-4 rounded-lg border border-dashed border-border bg-muted/30 p-6">
                  <div className="flex size-11 items-center justify-center rounded-lg border border-primary/15 bg-primary/6 text-primary">
                    <Bot className="size-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-lg font-medium">{t("No results yet", "暂无结果")}</h2>
                    <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                      {t("Choose a prompt and select Run.", "选择提示词后点击「运行」。")}
                    </p>
                  </div>
                </div>
              ) : null}

              {runResult ? (
                <Tabs defaultValue="answer" className="gap-4">
                  <TabsList variant="line">
                    <TabsTrigger value="answer">{t("Answer", "回答")}</TabsTrigger>
                    <TabsTrigger value="timeline">{t("Timeline", "时间线")}</TabsTrigger>
                    <TabsTrigger value="tools">{t("Tools", "工具")}</TabsTrigger>
                  </TabsList>

                  <TabsContent value="answer" className="grid gap-5">
                    <Card size="sm" className="bg-muted/20">
                      <CardHeader>
                        <CardTitle className="text-sm">{t("Final answer", "最终回答")}</CardTitle>
                        <CardDescription>{t("Check the answer against the user’s requirements.", "对照用户需求检查回答。")}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="rounded-lg border border-border bg-background p-4 text-sm leading-7 text-foreground whitespace-pre-wrap">
                          {runResult.output || t("The model returned no answer.", "模型返回了空白内容。")}
                        </div>

                        {"workflow" in runResult.result ? (
                          <div className="grid gap-4 md:grid-cols-2">
                            <div className="rounded-lg border border-border bg-background p-4">
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-sm font-medium">{t("Draft review", "草稿审核")}</span>
                                <Badge
                                  variant={
                                    runResult.result.metrics.draftAccepted
                                      ? "default"
                                      : "secondary"
                                  }
                                  className="rounded-md px-2 py-0.5"
                                >
                                  {runResult.result.metrics.draftAccepted
                                    ? t("Accepted", "通过")
                                    : formatVerifierDecision(runResult.result.verifier.decision, locale)}
                                </Badge>
                              </div>
                              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                                {runResult.result.verifier.reason}
                              </p>
                            </div>
                            <div className="rounded-lg border border-border bg-background p-4">
                              <div className="text-sm font-medium">{t("Verifier confidence", "审核置信度")}</div>
                              <div className="mt-3 space-y-2">
                                <Progress value={runResult.result.verifier.confidenceScore * 100} />
                                <div className="text-sm text-muted-foreground">
                                  {Math.round(runResult.result.verifier.confidenceScore * 100)}%
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  </TabsContent>

                  <TabsContent value="timeline">
                    <RunTimeline runResult={runResult} />
                  </TabsContent>

                  <TabsContent value="tools">
                    <ToolCallPanel toolCalls={runResult.toolCalls} />
                  </TabsContent>
                </Tabs>
              ) : null}
            </CardContent>
          </Card>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="size-4 text-primary" aria-hidden="true" />
                {t("Tool activity", "工具使用情况")}
              </CardTitle>
              <CardDescription>{t("The success rate defaults to 100% until the first tool call.", "首次调用工具前，成功率默认显示为 100%。")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{t("Tool success rate", "工具调用成功率")}</span>
                <span className="font-medium">{toolHealth}%</span>
              </div>
              <Progress value={toolHealth} />
              <div className="flex flex-wrap gap-2">
                {toolOptions.map((tool) => (
                  <Badge
                    key={tool.id}
                    variant={
                      formState.enabledTools.includes(tool.id) ? "secondary" : "outline"
                    }
                    className="rounded-md px-2.5 py-1"
                  >
                    {tool.label}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card size="sm" className="bg-card/85 shadow-sm">
      <CardContent className="grid gap-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {label}
          </span>
          <span className="flex size-9 items-center justify-center rounded-lg border border-primary/15 bg-primary/8 text-primary">
            <Icon className="size-4" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-3xl font-semibold tracking-normal">{value}</div>
          <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ResultLoading() {
  return (
    <div className="grid gap-4">
      <Skeleton className="h-28 w-full rounded-lg" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-24 w-full rounded-lg" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    </div>
  );
}

function ToolCallPanel({ toolCalls }: { toolCalls: ToolCallRecord[] }) {
  const { t } = useLocale();
  if (toolCalls.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/20 p-6 text-sm text-muted-foreground">
        {t("No tools were called.", "本次没有调用工具。")}
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {toolCalls.map((toolCall, index) => (
        <Card key={toolCall.toolCallId} size="sm" className="bg-muted/20">
          <CardContent className="grid gap-3 py-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="rounded-md px-2 py-0.5 font-mono">
                  {toolCall.toolName}
                </Badge>
                <span className="text-sm text-muted-foreground">{t(`Call ${index + 1}`, `第 ${index + 1} 次调用`)}</span>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={toolCall.success ? "secondary" : "destructive"}
                  className="rounded-md px-2 py-0.5"
                >
                  {toolCall.success ? t("Success", "成功") : t("Failed", "失败")}
                </Badge>
                <span className="text-sm text-muted-foreground">
                  {formatMs(toolCall.latencyMs)}
                </span>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <JsonPanel label={t("Input", "输入")} value={toolCall.input} />
              <JsonPanel
                label={toolCall.success ? t("Output", "输出") : t("Error", "错误")}
                value={toolCall.success ? toolCall.output : toolCall.error}
              />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function RunTimeline({ runResult }: { runResult: PlaygroundRunResponse }) {
  const { locale, t } = useLocale();
  const items =
    "workflow" in runResult.result
      ? [
          {
            title: t("Draft", "草稿"),
            badge: runResult.result.draftModel,
            tone: "default" as const,
            body: runResult.result.draft.draftAnswer,
            meta: t(`${formatMs(runResult.result.draft.latencyMs)} · Planned calls · ${runResult.result.draft.expectedToolCalls.length}`, `${formatMs(runResult.result.draft.latencyMs)} · 计划调用 ${runResult.result.draft.expectedToolCalls.length} 次`),
          },
          ...runResult.toolCalls.map((toolCall) => ({
            title: t(`Tool · ${toolCall.toolName}`, `工具 · ${toolCall.toolName}`),
            badge: toolCall.success ? t("Success", "成功") : t("Failed", "失败"),
            tone: toolCall.success ? ("default" as const) : ("destructive" as const),
            body: JSON.stringify(toolCall.input, null, 2),
            meta: t(`${formatMs(toolCall.latencyMs)} · Step ${toolCall.stepNumber ?? "unknown"}`, `${formatMs(toolCall.latencyMs)} · 步骤 ${toolCall.stepNumber ?? "未知"}`),
          })),
          {
            title: t("Verification", "审核"),
            badge: formatVerifierDecision(runResult.result.verifier.decision, locale),
            tone:
              runResult.result.verifier.decision === "accept"
                ? ("secondary" as const)
                : runResult.result.verifier.decision === "reject"
                  ? ("destructive" as const)
                  : ("outline" as const),
            body: runResult.result.verifier.reason,
            meta: `${formatMs(runResult.result.verifier.latencyMs)} · ${Math.round(
              runResult.result.verifier.confidenceScore * 100,
            )}% ${t("confidence", "置信度")}`,
          },
          {
            title: t("Final answer", "最终回答"),
            badge: t("Returned", "已返回"),
            tone: "secondary" as const,
            body: runResult.output,
            meta: t(`Total time ${formatMs(runResult.latency)}`, `总耗时 ${formatMs(runResult.latency)}`),
          },
        ]
      : [
          {
            title: t("Single agent", "单代理"),
            badge: runResult.result.model,
            tone: "default" as const,
            body: runResult.output,
            meta: t(`Total time ${formatMs(runResult.latency)}`, `总耗时 ${formatMs(runResult.latency)}`),
          },
          ...runResult.toolCalls.map((toolCall) => ({
            title: t(`Tool · ${toolCall.toolName}`, `工具 · ${toolCall.toolName}`),
            badge: toolCall.success ? t("Success", "成功") : t("Failed", "失败"),
            tone: toolCall.success ? ("default" as const) : ("destructive" as const),
            body: JSON.stringify(toolCall.input, null, 2),
            meta: t(`${formatMs(toolCall.latencyMs)} · Step ${toolCall.stepNumber ?? "unknown"}`, `${formatMs(toolCall.latencyMs)} · 步骤 ${toolCall.stepNumber ?? "未知"}`),
          })),
        ];

  return (
    <div className="grid gap-3">
      {items.map((item, index) => (
        <div
          key={`${item.title}-${index}`}
          className="grid gap-3 rounded-lg border border-border bg-muted/20 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex size-8 items-center justify-center rounded-full border border-primary/20 bg-primary/8 text-primary">
                {index + 1}
              </div>
              <div>
                <div className="font-medium">{item.title}</div>
                <div className="text-sm text-muted-foreground">{item.meta}</div>
              </div>
            </div>
            <Badge variant={item.tone} className="rounded-md px-2 py-0.5">
              {item.badge}
            </Badge>
          </div>
          <Separator />
          <div className="text-sm leading-6 text-foreground whitespace-pre-wrap">
            {item.body}
          </div>
        </div>
      ))}
    </div>
  );
}

function JsonPanel({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <div className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      <pre className="mt-3 overflow-x-auto text-xs leading-6 text-foreground">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

function formatMs(value: number) {
  return `${value.toLocaleString("en-US")} ms`;
}

function formatVerifierDecision(decision: DraftVerifierRunResult["verifier"]["decision"], locale: Locale) {
  const t = translate(locale);
  if (decision === "accept") {
    return t("Accept", "通过");
  }

  if (decision === "revise") {
    return t("Rewrite", "改写");
  }

  return t("Reject", "拒绝");
}
