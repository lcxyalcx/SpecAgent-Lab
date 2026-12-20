"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  Database,
  Globe2,
  LoaderCircle,
  Play,
  Settings2,
} from "lucide-react";
import { useLocale } from "@/components/locale";
import { translate, type Locale } from "@/lib/locale";
import { EvaluationHeader } from "@/components/app/evaluation-header";
import type { RunResult, RunToolCallRecord } from "@/lib/agents/baseline-agent";
import type { DraftVerifierRunResult } from "@/lib/agents/draft-verifier-agent";
import { RunReview } from "./run-review";
import s from "./playground.module.css";
import { useLocalApiConfig } from "@/hooks/use-local-api-config";
import {
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
  getProviderLabel,
  type AiProvider,
} from "@/lib/ai/catalog";
import type { StorageInfo } from "@/lib/persistence/state";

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
      label: t("Direct answer", "直接回答"),
    },
    {
      value: "draft_verifier",
      label: t("Draft and verify", "起草与复核"),
    },
  ] as const;

  const promptPresets = [
    {
      id: "laptop",
      label: t("Laptop advice", "选购电脑"),
      systemPrompt: t(
        "You are a product advisor. Use tools when needed, explain trade-offs, and give reliable, practical advice.",
        "你是一名产品顾问。请按需调用工具，分析不同选择的利弊，并给出可靠、实用的建议。",
      ),
      userPrompt: t(
        "I carry my laptop to work every day and do some light programming. Battery life matters most. Which laptop would you pick for $1,400 or less, and what would I give up?",
        "我每天都带电脑通勤，偶尔写点程序，最看重续航。预算 1,400 美元，你会推荐哪款笔记本？选它要牺牲什么？",
      ),
      enabledTools: ["productDb", "mockSearch", "calculator"] as EnabledTool[],
    },
    {
      id: "refund",
      label: t("Refund", "退款处理"),
      systemPrompt: t(
        "You work in customer support. Check the facts, explain what the policy allows, and give clear next steps.",
        "你是一名客服专员。请核实事实，解释相关政策，并明确下一步怎么做。",
      ),
      userPrompt: t(
        "An order arrived two days late. Support initially offered compensation, then said the order did not qualify. Draft a response that respects the policy and addresses the customer’s frustration.",
        "订单晚到了两天。客服起初答应赔偿，后来又说订单不符合条件。请写一段符合政策、又能回应顾客不满的回复。",
      ),
      enabledTools: ["mockSearch", "calculator"] as EnabledTool[],
    },
    {
      id: "prd",
      label: t("Requirements", "需求梳理"),
      systemPrompt: t(
        "Help clarify product requirements. Identify users, use cases, goals, non-goals and success metrics before proposing a solution.",
        "请帮我梳理产品需求。提出方案前，先明确用户、使用场景、目标、暂不解决的问题和成功指标。",
      ),
      userPrompt: t(
        "We want to build AI meeting notes, but the requirements are scattered. What should we ask first? Then outline the requirements.",
        "我们想做一个 AI 会议纪要功能，目前需求很零散。应该先问哪些问题？请再列出需求大纲。",
      ),
      enabledTools: ["mockSearch"] as EnabledTool[],
    },
    {
      id: "analysis",
      label: t("Data analysis", "数据分析"),
      systemPrompt: t(
        "You are a careful data analyst. Separate facts from hypotheses and recommendations. Consider multiple possible causes.",
        "你是一名严谨的数据分析师。请区分事实、假设和建议，并考虑多种可能的原因。",
      ),
      userPrompt: t(
        "Conversion suddenly dropped in a new acquisition channel. We suspect lower traffic quality, a page change or a tracking issue. What should we investigate first?",
        "新获客渠道的转化率突然下降。我们怀疑是流量质量下降、页面改版或埋点异常。应该先排查什么？",
      ),
      enabledTools: ["mockSearch", "calculator"] as EnabledTool[],
    },
  ] as const;

  return { toolOptions, modeOptions, promptPresets };
}

type Mode = "baseline" | "draft_verifier";
type EnabledTool = "calculator" | "mockSearch" | "productDb" | "calendar";

export type PlaygroundRunResponse = {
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
  toolCalls: RunToolCallRecord[];
  draftAccepted: boolean | null;
  result: RunResult | DraftVerifierRunResult;
  error?: string;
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

  const results = useRef<HTMLElement>(null);
  const [ranWith, setRanWith] = useState(defaultProvider);
  const simulated = activeProvider === "lab_sim" || isLocalSimulation;
  const ready = Boolean(formState.agentName.trim() && systemPrompt.trim() && userPrompt.trim());
  useEffect(() => {
    if (isSubmitting || (!runResult && !errorMessage) || !results.current) return;
    const section = results.current;
    section.focus({ preventScroll: true });
    section.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [isSubmitting, runResult, errorMessage]);
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isReady || !ready || isSubmitting) return;
    setRanWith(activeProvider);
    setRunResult(null);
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
          model: formState.mode === "baseline" ? formState.model : formState.draftModel,
          draftModel: formState.mode === "draft_verifier" ? formState.draftModel : undefined,
          verifierModel: formState.mode === "draft_verifier" ? formState.verifierModel : undefined,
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
        setErrorMessage(
          `${payload.error ?? t("The run could not finish.", "本次运行未完成。")}${detail}${suffix}`,
        );
        return;
      }

      setRunResult(payload);
    } catch {
      setErrorMessage(t("Connection lost. Please try again.", "连接已断开，请重试。"));
    } finally {
      setIsSubmitting(false);
    }
  }

  const toolIcons = {
    mockSearch: Globe2,
    calendar: CalendarDays,
    calculator: Calculator,
    productDb: Database,
  };
  const modelField = (key: "model" | "draftModel" | "verifierModel", label: string, id: string) => (
    <label className={s.field}>
      {label}
      <span className={s.select}>
        <select
          id={id}
          value={formState[key]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setFormState((current) => ({ ...current, [key]: value }));
          }}
        >
          {availableModels.map((name) => (
            <option value={name} key={name}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown size={15} />
      </span>
    </label>
  );
  return (
    <div className={s.page}>
      <EvaluationHeader
        kind="playground"
        title={t("Playground", "试用台")}
        description={
          isReady ? (
            <span className={s.provider} data-sim={simulated}>
              {getProviderLabel(activeProvider)} ·{" "}
              {simulated
                ? t("Local simulation", "本地模拟")
                : isConfigured
                  ? t("Personal key", "个人密钥")
                  : t("Server settings", "服务器配置")}
            </span>
          ) : (
            t("Loading settings…", "正在读取设置…")
          )
        }
        actions={
          <Link className={s.settings} href="/#settings" prefetch={false}>
            <Settings2 size={15} />
            {t("API settings", "API 设置")}
            <ArrowUpRight size={14} />
          </Link>
        }
      />
      <form className={s.form} onSubmit={handleSubmit}>
        <section className={s.setup} aria-labelledby="agent-mode">
          <h2 id="agent-mode">{t("Workflow", "运行方式")}</h2>
          <div
            className={s.modes}
            data-dual={formState.mode === "draft_verifier"}
            role="group"
            aria-labelledby="agent-mode"
          >
            {modeOptions.map((mode) => (
              <button
                key={mode.value}
                type="button"
                aria-pressed={formState.mode === mode.value}
                onClick={() =>
                  setFormState((current) => ({
                    ...current,
                    mode: mode.value,
                    agentName:
                      current.agentName === getAutoAgentName(current.mode)
                        ? getAutoAgentName(mode.value)
                        : current.agentName,
                  }))
                }
              >
                {mode.label}
              </button>
            ))}
          </div>
          <div className={s.models} key={formState.mode}>
            {formState.mode === "baseline" ? (
              modelField("model", t("Model", "回答模型"), "primary-model")
            ) : (
              <>
                {modelField("draftModel", t("Draft model", "草稿模型"), "draft-model")}
                <ArrowDown aria-hidden size={15} />
                {modelField("verifierModel", t("Verifier", "复核模型"), "verifier-model")}
              </>
            )}
          </div>
          <fieldset>
            <legend>
              {t("Tools", "可用工具")}{" "}
              <span>
                {selectedToolCount} / {toolOptions.length}
              </span>
            </legend>
            <div className={s.tools}>
              {toolOptions.map((tool) => {
                const Icon = toolIcons[tool.id],
                  enabled = formState.enabledTools.includes(tool.id);
                return (
                  <button
                    type="button"
                    title={tool.description}
                    key={tool.id}
                    aria-pressed={enabled}
                    onClick={() =>
                      setFormState((current) => ({
                        ...current,
                        enabledTools: current.enabledTools.includes(tool.id)
                          ? current.enabledTools.filter((value) => value !== tool.id)
                          : [...current.enabledTools, tool.id],
                      }))
                    }
                  >
                    <Icon size={16} />
                    {tool.label}
                    <span>{enabled && <Check size={12} strokeWidth={2.6} />}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <details className={s.advanced}>
            <summary>
              {t("Agent name", "智能体名称")} <ChevronDown size={15} />
            </summary>
            <input
              aria-label={t("Agent name", "智能体名称")}
              id="agent-name"
              maxLength={120}
              value={formState.agentName}
              onChange={(e) => {
                const agentName = e.target.value;
                setFormState((current) => ({ ...current, agentName }));
              }}
            />
          </details>
        </section>
        <section className={s.compose}>
          <h2>{t("Question", "提问")}</h2>
          <div className={s.presets} role="group" aria-label={t("Examples", "示例")}>
            {promptPresets.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={
                  formState.presetId === item.id &&
                  formState.systemPrompt === undefined &&
                  formState.userPrompt === undefined
                }
                onClick={() =>
                  setFormState((current) => ({
                    ...current,
                    presetId: item.id,
                    systemPrompt: undefined,
                    userPrompt: undefined,
                    enabledTools: [...item.enabledTools],
                  }))
                }
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className={s.editor} key={formState.presetId}>
            <label htmlFor="user-prompt" className="sr-only">
              {t("User prompt", "用户问题")}
            </label>
            <textarea
              id="user-prompt"
              value={userPrompt}
              placeholder={t("Write a question…", "输入问题…")}
              maxLength={12000}
              onChange={(e) => {
                const userPrompt = e.target.value;
                setFormState((current) => ({ ...current, userPrompt }));
              }}
            />
            <div className={s.counter}>
              <button
                type="button"
                disabled={!userPrompt}
                onClick={() => {
                  setFormState((current) => ({ ...current, userPrompt: "" }));
                  document.getElementById("user-prompt")?.focus();
                }}
              >
                {t("Clear", "清空")}
              </button>
              <span>{userPrompt.length.toLocaleString("en-US")} / 12,000</span>
            </div>
          </div>
          <details className={s.system}>
            <summary>
              {t("System prompt", "系统提示词")}
              <ChevronDown size={15} />
            </summary>
            <textarea
              aria-label={t("System prompt", "系统提示词")}
              maxLength={12000}
              id="system-prompt"
              value={systemPrompt}
              onChange={(e) => {
                const systemPrompt = e.target.value;
                setFormState((current) => ({ ...current, systemPrompt }));
              }}
            />
          </details>
          <div className={s.submit}>
            <div>
              {isReady &&
                (simulated
                  ? t(
                      "Simulated answer, timing and usage. No charge.",
                      "回答、耗时和用量均为模拟值，不计费。",
                    )
                  : t(
                      "This run uses the selected models and may incur charges.",
                      "本次会调用所选模型，可能产生费用。",
                    ))}
              {!ready && (
                <p role="alert">
                  {!formState.agentName.trim()
                    ? t("Enter the agent name.", "请填写智能体名称。")
                    : !userPrompt.trim()
                      ? t("Enter a question.", "请输入问题。")
                      : t("Enter a system prompt.", "请填写系统提示词。")}
                </p>
              )}
            </div>
            <button type="submit" disabled={!ready || isSubmitting || !isReady}>
              {isSubmitting || !isReady ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Play size={14} fill="currentColor" />
              )}
              {isSubmitting
                ? t("Running…", "运行中…")
                : !isReady
                  ? t("Loading…", "加载中…")
                  : t("Run", "运行")}
            </button>
          </div>
        </section>
      </form>
      {(isSubmitting || errorMessage || runResult) && (
        <section
          id="latest-result"
          className={s.results}
          ref={results}
          tabIndex={-1}
          aria-busy={isSubmitting}
          aria-label={t("Latest run", "最近一次运行")}
        >
          {isSubmitting && (
            <div className={s.loading} role="status">
              <LoaderCircle className="animate-spin" size={16} />
              {t("Waiting for the response…", "正在等待模型返回…")}
            </div>
          )}
          {errorMessage && (
            <p role="alert" className={s.error}>
              {errorMessage}
            </p>
          )}
          {runResult && <RunReview key={runResult.runId} run={runResult} provider={ranWith} />}
        </section>
      )}
    </div>
  );
}
