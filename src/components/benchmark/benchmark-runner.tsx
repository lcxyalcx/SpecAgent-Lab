"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { EvaluationHeader } from "@/components/app/evaluation-header";
import {
  ArrowRight,
  Check,
  ChevronDown,
  SlidersHorizontal,
  ArrowUpRight,
  Download,
  FlaskConical,
  Link2,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";

import styles from "./benchmark-runner.module.css";
import { QualityCheck } from "./quality-check";
import { workflowNames } from "@/lib/dashboard/routing";
import {
  buildTraceReport,
  linkedSelection,
  planWorkload,
  routeBreakdown,
  type BatchResponse as BenchmarkRunResponse,
  type TaskSelection,
} from "./batch-plan";
import { useLocale } from "@/components/locale";
import { translate, type Locale } from "@/lib/locale";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getBenchmarkCategories,
  formatCategory,
  MAX_BENCHMARK_TASKS,
} from "@/lib/benchmark/task-categories";
import {
  formatBenchmarkTag,
  getBenchmarkTasks,
  type BenchmarkTaskDefinition,
} from "@/lib/benchmark/tasks";
import { modelRoleConflicts, summarizeBenchmarkVerification } from "@/lib/benchmark/verification";
import { useLocalApiConfig } from "@/hooks/use-local-api-config";
import {
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
  getProviderLabel,
  type AiProvider,
} from "@/lib/ai/catalog";
import type {
  BenchmarkMode,
  BenchmarkModelProfile as BenchmarkModelFormState,
} from "@/lib/benchmark/runner";

const compactCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 3,
  maximumFractionDigits: 6,
});

const chineseCounts = {
  task: "道题",
  workflow: "个工作流",
  run: "次运行",
  turn: "轮对话",
  tool: "个工具",
  "tool call": "次工具调用",
  "judge call": "次裁判调用",
  "judge fallback": "次裁判回退",
};

function getModeCards(
  locale: Locale,
  routed: boolean,
  qualityGate: boolean,
  capabilityRouting: boolean,
) {
  const t = translate(locale);
  const names = workflowNames(t, routed ? "difficulty" : undefined, qualityGate, capabilityRouting);
  return [
    {
      value: "baseline" as const,
      title: names.baseline,
      description: routed
        ? t("The large model answers every turn.", "每轮都由大模型直接回答。")
        : t("One model handles every turn.", "每轮都由同一个模型回答。"),
    },
    {
      value: "draft_verifier" as const,
      title: names.draft_verifier,
      description: capabilityRouting
        ? t("Check each answer and allow one retry.", "检查每轮回答，最多重答一次。")
        : qualityGate
          ? t("Retry flagged answers with the large model.", "质检未通过时由大模型重答。")
          : routed
            ? t("Route each turn by difficulty.", "按难度分配每一轮。")
            : t("Review drafts as needed.", "按需复核草稿。"),
    },
  ];
}

type ExperimentPack = {
  id: string;
  label: string;
  description: string;
  taskIds: string[];
  modes: BenchmarkMode[];
};

function getExperimentPacks(locale: Locale): ExperimentPack[] {
  const t = translate(locale);
  return [
    {
      id: "starter",
      label: t("Starter", "入门"),
      description: t(
        "One recommendation, one support case and one analysis task.",
        "商品推荐、客户服务和数据分析各一道。",
      ),
      taskIds: [
        "recommend-laptop-hybrid-work",
        "support-delay-refund-giftcard",
        "analysis-conversion-drop-new-channel",
      ],
      modes: ["baseline", "draft_verifier"],
    },
    {
      id: "spec-core",
      label: t("Core", "核心"),
      description: t(
        "Two travel plans and one product requirements task.",
        "两道旅行规划题，一道产品需求题。",
      ),
      taskIds: [
        "travel-japan-family-rail",
        "travel-pet-friendly-weekend",
        "prd-self-service-returns",
      ],
      modes: ["baseline", "draft_verifier"],
    },
    {
      id: "stress",
      label: t("Challenge", "挑战"),
      description: t("Four tasks with complex constraints.", "四道需要同时满足多项条件的难题。"),
      taskIds: getBenchmarkTasks()
        .filter((task) => task.difficulty === "hard")
        .slice(0, 4)
        .map((task) => task.id),
      modes: ["baseline", "draft_verifier"],
    },
  ];
}

const defaultExperimentPack = getExperimentPacks("en")[1];

function buildDefaultModelFormState(provider: AiProvider): BenchmarkModelFormState {
  return getDefaultModelsForProvider(provider);
}

function normalizeModelFormState(
  formState: BenchmarkModelFormState,
  provider: AiProvider,
): BenchmarkModelFormState {
  const defaults = getDefaultModelsForProvider(provider);
  const providerModels = new Set<string>(getModelOptionsForProvider(provider));
  const resolveModel = (modelId: string, fallback: string) =>
    providerModels.has(modelId) ? modelId : fallback;

  return {
    baseline: resolveModel(formState.baseline, defaults.baseline),
    draft: resolveModel(formState.draft, defaults.draft),
    verifier: resolveModel(formState.verifier, defaults.verifier),
    judge: resolveModel(formState.judge, defaults.judge),
  };
}

type BenchmarkRunnerProps = {
  defaultProvider: AiProvider;
  initialTask?: string;
  initialTasks?: string;
  initialCategory?: string;
};

export function BenchmarkRunner({
  defaultProvider,
  initialTask,
  initialTasks,
  initialCategory,
}: BenchmarkRunnerProps) {
  const { locale, t } = useLocale();
  const benchmarkTaskLibrary = getBenchmarkTasks(locale);
  const benchmarkCategories = getBenchmarkCategories(locale);
  const experimentPacks = getExperimentPacks(locale);
  function countLabel(count: number, label: keyof typeof chineseCounts) {
    return t(`${count} ${label}${count === 1 ? "" : "s"}`, `${count} ${chineseCounts[label]}`);
  }
  const linkedTasks = useMemo(
    () => linkedSelection(initialTask, initialCategory, initialTasks),
    [initialTask, initialCategory, initialTasks],
  );
  const [selection, setSelection] = useState<TaskSelection>(
    () =>
      linkedTasks ?? {
        category: "",
        tag: "",
        ids: defaultExperimentPack.taskIds,
        pack: defaultExperimentPack.id,
      },
  );
  const [selectedModes, setSelectedModes] = useState<BenchmarkMode[]>(defaultExperimentPack.modes);
  const [routed, setRouted] = useState(false);
  const [strategy, setStrategy] = useState<"difficulty" | "quality" | "capability">("difficulty");
  const qualityGate = routed && strategy !== "difficulty";
  const capabilityRouting = routed && strategy === "capability";
  const routingPolicy = routed ? "difficulty" : undefined;
  const modeCards = getModeCards(locale, routed, qualityGate, capabilityRouting);
  const [result, setResult] = useState<BenchmarkRunResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [useLlmJudge, setUseLlmJudge] = useState(false);
  const [persistRuns, setPersistRuns] = useState(true);
  const [rawModelFormState, setModelFormState] = useState<BenchmarkModelFormState>(() =>
    buildDefaultModelFormState(defaultProvider),
  );
  const { providerConfig, isReady } = useLocalApiConfig();
  const activeProvider = providerConfig?.provider ?? defaultProvider;
  const availableModels = useMemo(
    () => getModelOptionsForProvider(activeProvider),
    [activeProvider],
  );
  const modelFormState = useMemo(() => {
    const normalized = normalizeModelFormState(rawModelFormState, activeProvider);
    return routed ? { ...normalized, verifier: normalized.baseline } : normalized;
  }, [rawModelFormState, activeProvider, routed]);

  const group = benchmarkCategories.find((item) => item.id === selection.category);
  const tasks = group?.tasks ?? benchmarkTaskLibrary;
  // Store the English tag as the stable filter key across language switches.
  const availableTags = [
    ...new Set(
      getBenchmarkTasks()
        .filter((task) => !group || task.category === group.id)
        .flatMap((task) => task.tags),
    ),
  ];
  const visibleTasks = tasks.filter(
    (task) => !selection.tag || task.tags.includes(formatBenchmarkTag(selection.tag, locale)),
  );
  // Keep the tasks from the link together at the top, even across categories.
  if (linkedTasks?.ids.length) {
    const pinned = new Set(linkedTasks.ids);
    visibleTasks.sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)));
  }
  const selectedTasks = visibleTasks.filter((task) => selection.ids.includes(task.id));
  const selectedCount = selectedTasks.length;
  const plan = planWorkload(
    selectedTasks,
    selectedModes,
    activeProvider,
    useLlmJudge,
    routingPolicy,
    locale,
    capabilityRouting,
  );
  const hasBaseline = selectedModes.includes("baseline");
  const hasDraft = selectedModes.includes("draft_verifier");
  const conflicts = modelRoleConflicts(modelFormState, plan.useJudge);
  const modelFields = [
    {
      key: "baseline",
      label: capabilityRouting
        ? t("Large model · baseline and retries", "大模型 · 基线、直答与重答")
        : routed
          ? t("Large model · baseline and review", "大模型 · 基线、直答与校验")
          : t("Single agent", "单代理"),
      enabled: hasBaseline,
    },
    {
      key: "draft",
      label: routed ? t("Small model", "小模型") : t("Draft model", "草稿模型"),
      enabled: hasDraft,
    },
    { key: "verifier", label: t("Verifier", "校验模型"), enabled: hasDraft },
    { key: "judge", label: t("Judge", "裁判模型"), enabled: plan.useJudge },
  ] as const;
  const judgeOverlap =
    conflicts.judgeOverlap &&
    modelFields.some(
      ({ key, enabled }) =>
        key !== "judge" && enabled && modelFormState[key] === modelFormState.judge,
    );

  const selectionSummary = benchmarkCategories
    .map(({ id, label }) => {
      const count = selectedTasks.filter((task) => task.category === id).length;
      return count ? `${label} (${count})` : null;
    })
    .filter(Boolean)
    .join(" · ");
  const canRun =
    isReady &&
    !isSubmitting &&
    plan.runs > 0 &&
    selectedCount <= MAX_BENCHMARK_TASKS &&
    (!routed ||
      (activeProvider !== "lab_sim" &&
        hasBaseline &&
        hasDraft &&
        !conflicts.sameDraft &&
        !judgeOverlap));

  function updateSelection(next: TaskSelection) {
    setSelection(next);
    setErrorMessage(null);
  }

  function pickTasks(ids: string[]) {
    updateSelection({ category: selection.category, tag: selection.tag, ids });
  }

  function setFilter(category: string, tag: string) {
    // Keep the request aligned with the visible checkboxes, even after removing a filter.
    const retained = selectedTasks.filter(
      (task) =>
        (!category || task.category === category) &&
        (!tag || task.tags.includes(formatBenchmarkTag(tag, locale))),
    );
    updateSelection({ category, tag, ids: retained.map((task) => task.id) });
  }

  function applyExperimentPack(pack: ExperimentPack) {
    updateSelection({ category: "", tag: "", ids: pack.taskIds, pack: pack.id });
    setSelectedModes(pack.modes);
  }

  async function handleRunBenchmark() {
    if (!canRun) return;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/benchmark/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          locale,
          taskIds: selectedTasks.map((task) => task.id),
          persistRuns,
          modes: selectedModes,
          routingPolicy,
          qualityGate: qualityGate || undefined,
          capabilityRouting: capabilityRouting || undefined,
          useLlmJudge: plan.useJudge,
          modelProfile: modelFormState,
          providerConfig: providerConfig ?? undefined,
        }),
      });

      const payload = (await response.json()) as BenchmarkRunResponse & {
        error?: string;
        code?: string;
      };

      if (!response.ok) {
        const suffix = payload.code ? ` [${payload.code}]` : "";
        setErrorMessage(
          `${payload.error ?? t("Could not start the batch.", "批量测试启动失败。")}${suffix}`,
        );
        return;
      }

      setResult(payload);
    } catch {
      setErrorMessage(
        t(
          "Connection lost. Check your run history before retrying.",
          "连接中断。重试前请先检查运行记录。",
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const failedRuns = result?.results.filter((row) => row.status === "failed") ?? [];
  const judgedRuns =
    result?.results.filter((row) => row.metrics.evaluationMethod === "llm_judge").length ?? 0;
  const ruleScoredRuns =
    result?.results.filter((row) => row.metrics.evaluationMethod === "heuristic").length ?? 0;
  const judgeFallbacks =
    result?.results.filter((row) => row.metrics.evaluationFallback).length ?? 0;
  const failedTaskIds = [...new Set(failedRuns.map((row) => row.taskId))];
  const paired = result?.aggregates.length === 2;
  const routedResult = result?.routingPolicy === "difficulty";
  const resultNames = workflowNames(
    t,
    result?.routingPolicy,
    result?.qualityGate,
    result?.capabilityRouting,
  );
  const controlsFailed = result?.controls?.passed === false;
  const verificationSummary = useMemo(
    () => (result && paired ? summarizeBenchmarkVerification(result, locale) : null),
    [result, paired, locale],
  );
  useEffect(() => {
    if (!result) return;
    const heading = document.getElementById("batch-result");
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  }, [result]);

  return (
    <div className={styles.runner}>
      <EvaluationHeader
        kind="benchmark"
        title={t("Batch testing", "批量测试")}
        description={t(
          `${benchmarkTaskLibrary.length} tasks · ${benchmarkCategories.length} categories · Up to ${MAX_BENCHMARK_TASKS} per batch`,
          `${benchmarkTaskLibrary.length} 道题 · ${benchmarkCategories.length} 类 · 每批最多 ${MAX_BENCHMARK_TASKS} 道`,
        )}
      />
      <fieldset className={styles.setup} disabled={isSubmitting} aria-busy={isSubmitting}>
        <Card>
          <CardHeader className={styles.cardTop}>
            <CardTitle>{t("Choose tasks", "选择任务")}</CardTitle>
            <div className={styles.packs}>
              <label htmlFor="experiment-pack">{t("Preset", "任务包")}</label>
              <select
                id="experiment-pack"
                aria-describedby="pack-help"
                value={selection.pack ?? ""}
                onChange={(event) => {
                  const pack = experimentPacks.find((item) => item.id === event.target.value);
                  if (pack) applyExperimentPack(pack);
                  else pickTasks(selection.ids);
                }}
              >
                <option value="">{t("Custom selection", "自选任务")}</option>
                {experimentPacks.map((pack) => (
                  <option key={pack.id} value={pack.id} title={pack.description}>
                    {pack.label} · {countLabel(pack.taskIds.length, "task")}
                  </option>
                ))}
              </select>
            </div>
          </CardHeader>
          <CardContent className={styles.taskPicker}>
            <div
              className={styles.categories}
              role="group"
              aria-label={t("Task categories", "任务类别")}
            >
              {[
                { id: "", label: t("All tasks", "全部任务"), tasks: benchmarkTaskLibrary },
                ...benchmarkCategories,
              ].map(({ id, label, tasks: items }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selection.category === id}
                  onClick={() => setFilter(id, "")}
                >
                  <span>{label}</span>
                  <small>{items.length}</small>
                </button>
              ))}
            </div>
            <p className={styles.help} id="pack-help">
              {t(
                "Presets reset tasks and workflows. Filtering drops hidden tasks.",
                "切换任务包会重置选题与流程。筛选后只保留可见的选题。",
              )}
            </p>
            <div className={styles.filters}>
              <select
                aria-label={t("Filter tasks by tag", "按标签筛选")}
                value={selection.tag}
                onChange={(event) => setFilter(selection.category, event.target.value)}
              >
                <option value="">{t("All tags", "全部标签")}</option>
                {availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    {formatBenchmarkTag(tag, locale)}
                  </option>
                ))}
              </select>
              <span aria-live="polite">
                {t(
                  `${selectedCount} of ${visibleTasks.length} selected`,
                  `已选 ${selectedCount} / ${visibleTasks.length} 题`,
                )}
              </span>
              {visibleTasks.length <= MAX_BENCHMARK_TASKS && (
                <button
                  type="button"
                  disabled={selectedCount === visibleTasks.length}
                  onClick={() => pickTasks(visibleTasks.map((task) => task.id))}
                >
                  {selection.tag
                    ? t("Select visible", "全选当前结果")
                    : t("Select category", "全选本类")}
                </button>
              )}
              <button type="button" disabled={!selectedCount} onClick={() => pickTasks([])}>
                {t("Clear", "清空")}
              </button>
            </div>
            {selection.warning && (
              <p role="alert" className="text-destructive">
                {selection.warning === "task"
                  ? t(
                      "This task link is invalid. Choose a task below.",
                      "任务链接无效，请在下方重新选择。",
                    )
                  : selection.warning === "category"
                    ? t(
                        "This category link is invalid. Choose a category above.",
                        "分类链接无效，请在上方重新选择。",
                      )
                    : t(
                        `This link is invalid. Select up to ${MAX_BENCHMARK_TASKS} different tasks below.`,
                        `选题链接无效，请在下方重新选择最多 ${MAX_BENCHMARK_TASKS} 道不同的题目。`,
                      )}
              </p>
            )}
            <div
              key={JSON.stringify([selection.category, selection.tag])}
              className={styles.tasks}
              role="group"
              aria-label={t("Task list", "任务列表")}
            >
              {visibleTasks.map((task) => {
                const selected = selection.ids.includes(task.id);
                return (
                  <div key={task.id} className={styles.task} data-level={task.difficulty}>
                    <label>
                      <input
                        id={"pick-" + task.id}
                        type="checkbox"
                        checked={selected}
                        aria-label={task.title}
                        disabled={!selected && selectedCount >= MAX_BENCHMARK_TASKS}
                        onChange={() =>
                          pickTasks(
                            selected
                              ? selection.ids.filter((id) => id !== task.id)
                              : [...selection.ids, task.id],
                          )
                        }
                      />
                      <span>
                        <strong>{task.title}</strong>
                        <small>
                          {formatCategory(task.category, locale)} ·{" "}
                          {countLabel(task.followUpTurns.length + 1, "turn")}
                        </small>
                      </span>
                      <span className={styles.level}>
                        {formatDifficulty(task.difficulty, locale)}
                      </span>
                    </label>
                    <details>
                      <summary aria-label={t("Task details · ", "任务详情 · ") + task.title}>
                        <ChevronDown size={16} aria-hidden />
                      </summary>
                      <p>{task.userGoal}</p>
                      <small>
                        {countLabel(task.suggestedTools.length, "tool")} ·{" "}
                        {task.suggestedTools.join(" / ")}
                      </small>
                    </details>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className={styles.cardTop}>
            <CardTitle>{t("Run settings", "运行设置")}</CardTitle>
            <Link href="/#settings" className={styles.provider} target="_blank" rel="noopener">
              {isReady ? getProviderLabel(activeProvider) : t("API settings", "API 设置")}
              <ArrowUpRight size={14} aria-hidden />
            </Link>
          </CardHeader>
          <CardContent className={styles.options}>
            <div className={styles.modes} role="group" aria-label={t("Workflows", "工作流")}>
              {modeCards.map((mode) => (
                <button
                  type="button"
                  key={mode.value}
                  disabled={routed}
                  aria-pressed={selectedModes.includes(mode.value)}
                  onClick={() => {
                    setSelectedModes((current) =>
                      current.includes(mode.value)
                        ? current.filter((value) => value !== mode.value)
                        : [...current, mode.value],
                    );
                    setErrorMessage(null);
                  }}
                >
                  <span>
                    <i>{selectedModes.includes(mode.value) && <Check size={12} aria-hidden />}</i>
                    {mode.title}
                  </span>
                  <small>{mode.description}</small>
                </button>
              ))}
            </div>
            <div className={styles.switches}>
              <label className={styles.choice}>
                <input
                  type="checkbox"
                  checked={routed}
                  disabled={!isReady || (!routed && activeProvider === "lab_sim")}
                  onChange={(event) => {
                    setRouted(event.target.checked);
                    if (!event.target.checked) setStrategy("difficulty");
                    if (event.target.checked) setSelectedModes(["baseline", "draft_verifier"]);
                    setErrorMessage(null);
                  }}
                />
                {t("Compare routing", "对照路由策略")}
              </label>
              <label className={styles.choice}>
                <input
                  type="checkbox"
                  checked={persistRuns}
                  onChange={(event) => setPersistRuns(event.target.checked)}
                />
                {t("Save history", "保存运行记录")}
              </label>
            </div>
            {routed && (
              <div className={styles.packs}>
                <label htmlFor="routing-strategy">{t("Routing strategy", "路由策略")}</label>
                <select
                  id="routing-strategy"
                  value={strategy}
                  onChange={(event) => {
                    setStrategy(event.target.value as typeof strategy);
                    setErrorMessage(null);
                  }}
                >
                  <option value="difficulty">{t("Difficulty routing", "按难度路由")}</option>
                  <option value="quality">{t("Quality-gated routing", "质检动态路由")}</option>
                  <option value="capability">
                    {t("Capability routing", "胜任判断与双模型质检")}
                  </option>
                </select>
              </div>
            )}
            {activeProvider === "lab_sim" && (
              <p className={styles.help}>
                {t("Routing requires live models.", "路由对照需使用真实模型。")}{" "}
                <Link href="/#settings">{t("API settings", "API 设置")} ↗</Link>
              </p>
            )}
            <details className={styles.advanced}>
              <summary>
                <SlidersHorizontal size={15} aria-hidden />
                {t("Models and scoring", "模型与评分")}
                <ChevronDown size={15} aria-hidden />
              </summary>
              <label className="my-3 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={plan.useJudge}
                  onChange={(event) => setUseLlmJudge(event.target.checked)}
                  disabled={activeProvider === "lab_sim"}
                />
                {t("Use an LLM judge", "使用模型裁判")}
              </label>
              <p className="text-xs leading-5 text-muted-foreground">
                {activeProvider === "lab_sim"
                  ? t(
                      "Lab Sim uses rule-based scoring. An LLM judge requires a model provider.",
                      "Lab Sim 按规则评分。使用模型裁判需先配置真实模型服务。",
                    )
                  : routed
                    ? t(
                        "The judge scores two controls and each run. If it fails the controls, compare the answers manually.",
                        "裁判先评两道对照题，再逐次评分。若未通过对照题，需人工复核回答。",
                      )
                    : t(
                        "Judging adds model costs. If the judge fails, scoring falls back to rules.",
                        "模型裁判会产生额外费用。若调用失败，将改用规则评分。",
                      )}
                {!isSubmitting && (
                  <Link
                    className="ml-1 text-primary underline underline-offset-2"
                    target="_blank"
                    rel="noopener"
                    href="/#settings"
                  >
                    {t("API settings", "API 设置")}
                  </Link>
                )}
              </p>
              <div className={styles.models}>
                {modelFields
                  .filter(({ key }) => !routed || key !== "verifier")
                  .map(({ key, label, enabled }) => (
                    <div key={key} className="grid min-w-0 gap-2">
                      <Label htmlFor={`benchmark-${key}-model`}>{label}</Label>
                      <Select
                        disabled={isSubmitting || !enabled}
                        value={modelFormState[key]}
                        onValueChange={(value) => {
                          setModelFormState((current) => ({ ...current, [key]: value }));
                          setErrorMessage(null);
                        }}
                      >
                        <SelectTrigger id={`benchmark-${key}-model`} className="w-full">
                          <SelectValue />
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
                  ))}
              </div>
            </details>
            <div id="batch-plan" className={styles.summary} tabIndex={-1}>
              <dl aria-live="polite" aria-atomic="true" className={styles.plan}>
                {[
                  [t("Tasks", "已选题目"), selectedCount],
                  [t("Workflows", "工作流"), selectedModes.length],
                  [t("Runs", "运行次数"), plan.runs],
                  [t("Turns", "对话轮次"), plan.turns],
                ].map(([label, n]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd key={n}>{n}</dd>
                  </div>
                ))}
              </dl>
              <TaskMix tasks={selectedTasks} />
              {selectedCount ? (
                <details className={styles.selection}>
                  <summary>
                    {t("Selected tasks", "已选清单")}
                    <ChevronDown size={14} aria-hidden />
                  </summary>
                  <p>{selectionSummary}</p>
                  <ol>
                    {selectedTasks.map((task) => (
                      <li key={task.id}>{task.title}</li>
                    ))}
                  </ol>
                  <CopyTaskLink key={selection.ids.join(",")} ids={selection.ids} />
                </details>
              ) : (
                <span>{t("Choose at least one task.", "请至少选择一道题。")}</span>
              )}
              {!selectedModes.length && (
                <span>{t("Choose at least one workflow.", "请至少选择一种工作流。")}</span>
              )}
              {isReady && plan.runs > 0 && (
                <>
                  <p className={styles.estimate}>
                    {locale === "zh" ? "中文" : "English"} ·{" "}
                    {plan.useJudge
                      ? countLabel(plan.judgments, "judge call")
                      : t("Rule scoring", "规则评分")}
                    {plan.useJudge && routed && t(" (includes 2 controls)", "（含 2 次对照评分）")}
                    {activeProvider === "lab_sim" && t(" · No API charges", " · 不产生 API 费用")}
                  </p>
                  {plan.routes && (
                    <p>
                      {t(
                        `Initial routes · ${plan.routes.small} small · ${plan.routes.large} large · ${plan.routes.review} reviewed`,
                        `实验组计划由小模型回答 ${plan.routes.small} 轮，大模型回答 ${plan.routes.large} 轮，另有 ${plan.routes.review} 轮先起草再校验。`,
                      )}
                    </p>
                  )}
                  {plan.routes && qualityGate && (
                    <p>
                      {t(
                        `Up to ${plan.routes.small + plan.routes.review} turns may need another large-model answer. Timing and usage include all attempts.`,
                        `大模型最多重答 ${plan.routes.small + plan.routes.review} 轮。首次回答和重答都计入耗时和用量。`,
                      )}
                    </p>
                  )}
                  {plan.maxRetries != null && (
                    <p>
                      {t(
                        `Routes depend on earlier checks. Each experimental turn allows one large-model retry, up to ${plan.maxRetries} in total. Timing and usage include every attempt.`,
                        `每轮根据先前质检结果选模型。实验组每轮最多由大模型重答一次，本批最多 ${plan.maxRetries} 次。耗时和用量包含全部尝试。`,
                      )}
                    </p>
                  )}
                  {activeProvider !== "lab_sim" && (
                    <span className={styles.caution}>
                      {activeProvider === "local"
                        ? t("Local inference. ", "本地推理。")
                        : t(
                            `${getProviderLabel(activeProvider)} bills by usage. `,
                            `${getProviderLabel(activeProvider)} 按用量收费。`,
                          )}
                      {t(
                        `A successful batch requires at least ${plan.baseCalls} model calls. Extra checks, rewrites, tools and retries can add calls.`,
                        `完成这批测试至少要调用模型 ${plan.baseCalls} 次。校验、改写、使用工具和重试可能增加调用次数。`,
                      )}
                    </span>
                  )}
                  {hasBaseline && hasDraft && activeProvider !== "lab_sim" && !plan.useJudge && (
                    <span>
                      {t(
                        "Enable an LLM judge in Models and scoring to check the comparison criteria.",
                        "如需验证对照标准，请在「模型与评分」中启用模型裁判。",
                      )}
                    </span>
                  )}
                  {hasBaseline && hasDraft && conflicts.baselineMismatch && (
                    <p className={styles.caution}>
                      {t(
                        "Use the same model for the single agent and verifier to isolate the workflow change.",
                        "要单独比较流程差异，请给单代理和校验步骤选择同一款模型。",
                      )}
                    </p>
                  )}
                  {hasDraft && conflicts.sameDraft && (
                    <p className={styles.caution}>
                      {routed
                        ? t(
                            "Choose a small model different from the large one to start the comparison.",
                            "请为大模型和小模型选择不同的型号，再开始对照。",
                          )
                        : t(
                            "The same model drafts and verifies. Choose different models to test collaboration.",
                            "当前由同一款模型起草和校验。要测试大小模型协作，请为这两步选择不同的模型。",
                          )}
                    </p>
                  )}
                  {judgeOverlap && (
                    <p className={styles.caution}>
                      {t(
                        "The judge would be grading its own answers. Choose a different model to score this batch.",
                        "当前裁判会给自己的回答打分，请换用另一款模型评分。",
                      )}
                    </p>
                  )}
                  {!persistRuns && (
                    <p className={styles.caution}>
                      {t(
                        "History is off. Download the results before leaving or starting another batch.",
                        "已关闭保存记录。离开页面或开始下一批前，请先下载结果。",
                      )}
                    </p>
                  )}
                </>
              )}
            </div>
            <Button
              size="lg"
              disabled={!canRun}
              onClick={handleRunBenchmark}
              className={styles.launch}
            >
              {isSubmitting || !isReady ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  {isSubmitting ? t("Running…", "运行中…") : t("Loading settings…", "加载设置中…")}
                </>
              ) : (
                <>
                  <FlaskConical className="size-4" aria-hidden="true" />
                  {t("Run batch", "开始批量测试")}
                </>
              )}
            </Button>
            {isSubmitting && <ElapsedTime />}
            {errorMessage && (
              <Alert variant="destructive">
                <TriangleAlert className="size-4" aria-hidden="true" />
                <AlertTitle>{t("Batch failed", "批量测试失败")}</AlertTitle>
                <AlertDescription>
                  {errorMessage}
                  <div className="mt-2 flex flex-wrap gap-3">
                    <Link href="/#settings">{t("API settings", "API 设置")}</Link>
                    <Link href="/dashboard">{t("Run history", "运行记录")}</Link>
                  </div>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </fieldset>

      {result && !isSubmitting && (
        <section
          className="grid min-w-0 grid-cols-1 gap-5"
          aria-label={t("Batch results", "批量测试结果")}
        >
          <header className={styles.report}>
            <div>
              <h2 id="batch-result" className="scroll-mt-8" tabIndex={-1}>
                {t("Last batch", "上次批量测试")} ·{" "}
                {t(
                  `${result.results.length - failedRuns.length} of ${result.results.length} runs completed`,
                  `${result.results.length - failedRuns.length} / ${result.results.length} 次运行成功`,
                )}
              </h2>
              <p>
                {getProviderLabel(result.provider)} ·{" "}
                {result.locale === "zh" ? t("Chinese", "中文") : t("English", "英文")} ·{" "}
                {result.storage.label} · {result.storage.message}
              </p>
              <details>
                <summary>{t("Batch ID", "批次编号")}</summary>
                <code>{result.benchmarkId}</code>
              </details>
            </div>
            <div className="flex flex-wrap gap-2 sm:justify-end">
              <Button variant="outline" onClick={() => downloadReport(result)}>
                <Download aria-hidden /> {t("Download traces · JSON", "下载轨迹 · JSON")}
              </Button>
              {result.persisted && (
                <Button asChild>
                  <Link
                    href={`/dashboard?batch=${encodeURIComponent(result.benchmarkId)}&provider=${result.provider}`}
                  >
                    {t("View batch report", "查看批次报告")} <ArrowRight aria-hidden />
                  </Link>
                </Button>
              )}
              <p className="basis-full text-xs sm:text-right">
                {t(
                  "Check prompts, answers and tool outputs before sharing traces.",
                  "分享轨迹前请检查提问、回答和工具输出。",
                )}
              </p>
            </div>
            <p>
              {result.provider === "lab_sim"
                ? t("Timing, usage and cost are estimates", "时延、用量与费用均为估算值")
                : result.aggregates.some((group) => group.averageEstimatedCostUsd === null)
                  ? t(
                      "Measured latency. Pricing or usage incomplete",
                      "时延为实测值，单价或用量不完整",
                    )
                  : t("Measured latency and estimated cost", "实测时延与估算费用")}{" "}
              · {t("Excludes scoring calls", "不含评分调用")}
            </p>
          </header>
          {failedRuns.length > 0 && (
            <Alert variant="destructive">
              <TriangleAlert className="size-4" aria-hidden="true" />
              <AlertTitle>
                {t(
                  `${countLabel(failedRuns.length, "run")} failed across ${countLabel(failedTaskIds.length, "task")}.`,
                  `${failedRuns.length} 次运行失败，涉及 ${failedTaskIds.length} 道题。`,
                )}
              </AlertTitle>
              <AlertDescription>
                {t(
                  "Check the task results for errors. Retest these tasks in a new batch with the original workflows and current settings.",
                  "可在任务结果中查看原因。选中失败的题目后，按原流程和当前设置复测。",
                )}
                <div className="mt-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      updateSelection({ category: "", tag: "", ids: failedTaskIds });
                      setSelectedModes(result.aggregates.map(({ mode }) => mode));
                      setRouted(routedResult);
                      setStrategy(
                        result.capabilityRouting
                          ? "capability"
                          : result.qualityGate
                            ? "quality"
                            : "difficulty",
                      );
                      document.getElementById("batch-plan")?.focus();
                    }}
                  >
                    {t("Select failed tasks", "选中运行失败的题目")}
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}
          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle>
                {paired
                  ? t("Workflow comparison", "工作流对比")
                  : t("Workflow summary", "工作流汇总")}
              </CardTitle>
              <CardDescription>
                {paired
                  ? t(
                      "Each column includes all runs of that workflow. Failed runs score zero.",
                      "每列汇总一种流程的所有结果，运行失败按零分计。",
                    )
                  : t(
                      "This batch ran one workflow. Run both on the same tasks for a paired comparison.",
                      "这批题只测了一种流程。要逐题对比，请同时勾选两种流程。",
                    )}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid min-w-0 gap-3 text-sm">
              {verificationSummary && (
                <div className="rounded-lg border border-border bg-background p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-medium">{verificationSummary.title}</div>
                    <Badge variant={verificationSummary.tone}>{verificationSummary.status}</Badge>
                  </div>
                  <p className="mt-1 leading-6 text-muted-foreground">
                    {verificationSummary.message}
                  </p>
                </div>
              )}
              <div className="text-muted-foreground [overflow-wrap:anywhere]">
                {t("Scoring", "评分")} ·{" "}
                {[
                  judgedRuns > 0 &&
                    t(
                      `${countLabel(judgedRuns, "run")} scored by ${result.modelProfile.judge}`,
                      `${judgedRuns} 次由 ${result.modelProfile.judge} 评分`,
                    ),
                  ruleScoredRuns > 0 &&
                    t(
                      `${countLabel(ruleScoredRuns, "run")} scored by rules`,
                      `${ruleScoredRuns} 次按规则评分`,
                    ),
                  judgeFallbacks > 0 && countLabel(judgeFallbacks, "judge fallback"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {result.controls && (
                <p className="text-muted-foreground">
                  {controlsFailed
                    ? t(
                        "Judge controls failed. Scores are hidden. Review the conversation traces.",
                        "裁判未通过对照题，已隐藏分数。请复核对话轨迹。",
                      )
                    : t("The judge passed both controls.", "裁判通过两道对照题。")}
                </p>
              )}
              <WorkflowMetrics result={result} />
            </CardContent>
          </Card>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle>{t("Task results", "任务结果")}</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Task", "任务")}</TableHead>
                    <TableHead>{t("Score", "得分")}</TableHead>
                    <TableHead>{t("Reasoning", "推理质量")}</TableHead>
                    <TableHead>{t("Constraints", "约束")}</TableHead>
                    <TableHead>{t("Tools", "工具")}</TableHead>
                    <TableHead>{t("Turns", "轮次")}</TableHead>
                    <TableHead>{t("Latency", "时延")}</TableHead>
                    <TableHead>{t("Time per turn", "每轮时延")}</TableHead>
                    {!routedResult && <TableHead>{t("Context ratio", "上下文占比")}</TableHead>}
                    <TableHead>
                      {routedResult
                        ? t("Large model use", "大模型介入率")
                        : t("Verifier use", "校验介入率")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.results.map((row) => (
                    <TableRow key={row.runId}>
                      <TableCell className="min-w-72 max-w-md whitespace-normal [overflow-wrap:anywhere]">
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <Badge variant="outline">{resultNames[row.mode]}</Badge>
                          {row.persisted && (
                            <Link
                              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                              href={`/runs/${encodeURIComponent(row.runId)}`}
                            >
                              {t("Open run", "查看运行")}
                              <ArrowRight className="size-3" aria-hidden />
                            </Link>
                          )}
                        </div>
                        <div className="font-medium" lang={row.locale}>
                          {row.taskTitle}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          {row.status === "failed" && (
                            <Badge variant="destructive">{t("Run failed", "运行失败")}</Badge>
                          )}
                          <Badge variant="outline">{formatCategory(row.category, locale)}</Badge>
                          <Badge variant="secondary">
                            {formatDifficulty(row.difficulty, locale)}
                          </Badge>
                        </div>
                        <details className="mt-2 max-w-md whitespace-normal text-xs leading-5">
                          <summary className="cursor-pointer">
                            {t(
                              `Conversation · ${countLabel(row.toolCallCount, "tool call")}, ${row.toolErrorCount} failed`,
                              `对话详情 · 调用工具 ${row.toolCallCount} 次，失败 ${row.toolErrorCount} 次`,
                            )}
                          </summary>
                          {row.turnTraces.map((turn) => (
                            <div key={turn.turnNumber} className="mt-3 space-y-2 border-t pt-2">
                              <p className="font-medium">
                                {turn.status === "failed" && (
                                  <Badge variant="destructive">{t("Failed", "失败")}</Badge>
                                )}{" "}
                                {t(`Turn ${turn.turnNumber}`, `第 ${turn.turnNumber} 轮`)} ·{" "}
                                <span lang={row.locale}>{turn.userPrompt}</span>
                              </p>
                              <p className="text-muted-foreground">
                                {formatMs(turn.latencyMs)} · {turn.totalTokens}{" "}
                                {t("tokens", "Token")}
                                {turn.routing && (
                                  <>
                                    {" · "}
                                    {turn.routing.route === "small"
                                      ? turn.qualityCheck?.escalated
                                        ? t("Small model first", "先用小模型")
                                        : t("Small model direct", "小模型直答")
                                      : turn.routing.route === "large"
                                        ? turn.qualityCheck?.escalated
                                          ? t("Large model first", "先用大模型")
                                          : t("Large model direct", "大模型直答")
                                        : t("Second pass", "二次校验")}
                                    {" · "}
                                    <span lang={row.locale}>{turn.routing.reason}</span>
                                  </>
                                )}
                                {turn.status === "succeeded" &&
                                  !turn.qualityCheck?.escalated &&
                                  (!turn.routing || turn.routing.route === "review") &&
                                  row.mode === "draft_verifier" &&
                                  turn.verifierEscalated != null && (
                                    <>
                                      {" · "}
                                      {turn.verifierEscalated
                                        ? turn.draftAccepted
                                          ? t("Accepted after review", "校验后采纳")
                                          : t("Rewritten after review", "校验后改写")
                                        : t("Skipped review", "跳过校验")}
                                    </>
                                  )}
                              </p>
                              {turn.qualityCheck && (
                                <QualityCheck check={turn.qualityCheck} locale={locale} />
                              )}
                              <p
                                lang={turn.assistantResponse ? row.locale : locale}
                                className="whitespace-pre-wrap break-words"
                              >
                                {turn.assistantResponse || t("No response", "无回答")}
                              </p>
                              {row.toolCalls
                                .filter((call) => call.turnNumber === turn.turnNumber)
                                .map((call, index) => (
                                  <details key={index}>
                                    <summary className="cursor-pointer">
                                      {call.toolName} ·{" "}
                                      {call.rejectedCandidate &&
                                        t("Rejected candidate · ", "被替换的回答 · ")}
                                      {call.success ? t("Succeeded", "成功") : t("Failed", "失败")}
                                    </summary>
                                    <pre className="whitespace-pre-wrap break-all">
                                      {JSON.stringify(
                                        {
                                          input: call.input,
                                          output: call.output,
                                          error: call.error,
                                        },
                                        null,
                                        2,
                                      )}
                                    </pre>
                                  </details>
                                ))}
                            </div>
                          ))}
                          {row.verifierReason ? (
                            <div className="mt-2 text-xs leading-5 text-muted-foreground">
                              {t("Final turn", "末轮")} · {row.verifierReason}
                            </div>
                          ) : null}
                          {row.metrics.evaluationExplanation && !controlsFailed ? (
                            <div className="mt-2 text-xs leading-5 text-muted-foreground">
                              <Badge variant="outline" className="mb-1 mr-2">
                                {row.metrics.evaluationMethod === "llm_judge"
                                  ? t("LLM judge", "模型裁判")
                                  : t("Rules", "规则评分")}
                              </Badge>
                              <span lang={row.locale}>{row.metrics.evaluationExplanation}</span>
                            </div>
                          ) : null}
                        </details>
                        {row.metrics.workflowFallbacks.length ? (
                          <p>
                            {t("Workflow fallback", "工作流回退")} ·{" "}
                            {row.metrics.workflowFallbacks.join(", ")}
                          </p>
                        ) : null}
                        {row.error ? (
                          <div className="mt-2 rounded-md border border-destructive/20 bg-destructive/5 px-2.5 py-2 text-xs leading-5 text-destructive">
                            {row.error}
                          </div>
                        ) : null}
                      </TableCell>
                      {controlsFailed ? (
                        <TableCell colSpan={4}>{t("Needs review", "待复核")}</TableCell>
                      ) : (
                        <>
                          <TableCell>{formatPercent(row.metrics.taskSuccessScore)}</TableCell>
                          <TableCell>{formatPercent(row.metrics.reasoningQualityScore)}</TableCell>
                          <TableCell>
                            {formatPercent(row.metrics.constraintSatisfactionScore)}
                          </TableCell>
                          <TableCell>{formatPercent(row.metrics.toolUseScore)}</TableCell>
                        </>
                      )}
                      <TableCell>{row.turnCount}</TableCell>
                      <TableCell>{formatMs(row.metrics.latencyMs)}</TableCell>
                      <TableCell>{formatMs(row.metrics.averageTurnLatencyMs)}</TableCell>
                      {!routedResult && (
                        <TableCell>{formatRate(row.metrics.averageCompressionRatio)}</TableCell>
                      )}
                      <TableCell>
                        {routedResult
                          ? row.mode === "baseline"
                            ? "—"
                            : formatRate(routeBreakdown(row.turnTraces).largeRate)
                          : formatRate(row.metrics.verifierEscalationRate)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}

const difficultyLevels = ["easy", "medium", "hard"] as const;

function TaskMix({ tasks }: { tasks: BenchmarkTaskDefinition[] }) {
  const { locale, t } = useLocale();
  const [highlight, setHighlight] = useState<string | null>(null);
  const active = tasks.find((task) => task.id === highlight);
  return (
    <div className={styles.mix}>
      <div
        role="group"
        className={styles.slots}
        aria-label={t("Selected tasks by difficulty", "已选题目难度分布")}
      >
        {tasks.map((task) => (
          <button
            type="button"
            key={task.id}
            data-level={task.difficulty}
            aria-label={
              t("Locate task · ", "定位任务 · ") +
              task.title +
              " · " +
              formatDifficulty(task.difficulty, locale)
            }
            onFocus={() => setHighlight(task.id)}
            onBlur={() => setHighlight(null)}
            onPointerEnter={(event) => {
              if (event.pointerType !== "touch") setHighlight(task.id);
            }}
            onPointerLeave={() => setHighlight(null)}
            onClick={() => {
              const field = document.getElementById("pick-" + task.id);
              field?.scrollIntoView({ block: "nearest" });
              field?.focus({ preventScroll: true });
              setHighlight(null);
            }}
          >
            <i />
          </button>
        ))}
        {Array.from({ length: MAX_BENCHMARK_TASKS - tasks.length }, (_, i) => (
          <span key={i}>
            <i />
          </span>
        ))}
      </div>
      <div className={styles.key}>
        {active ? (
          <span data-level={active.difficulty}>
            <i />
            {active.title}
          </span>
        ) : (
          difficultyLevels.map((level) => (
            <span data-level={level} key={level}>
              <i />
              {formatDifficulty(level, locale)}{" "}
              {tasks.filter((task) => task.difficulty === level).length}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

function WorkflowMetrics({ result }: { result: BenchmarkRunResponse }) {
  const { t } = useLocale();
  const { modelProfile, aggregates } = result;
  const draft = aggregates.find((group) => group.mode === "draft_verifier");
  const routed = result.routingPolicy === "difficulty";
  const names = workflowNames(
    t,
    result.routingPolicy,
    result.qualityGate,
    result.capabilityRouting,
  );
  const turns = result.results
    .filter((row) => row.mode === "draft_verifier")
    .flatMap((row) => row.turnTraces);
  const routes = routed ? routeBreakdown(turns) : undefined;
  const checks = turns.flatMap((turn) => turn.qualityCheck ?? []);
  const retries = checks.filter((check) => check.escalated);
  const score = (value: number) => (result.controls?.passed === false ? "—" : formatPercent(value));
  const [expanded, setExpanded] = useState(false);
  const metrics: [
    string,
    (group: BenchmarkRunResponse["aggregates"][number]) => string | number,
  ][] = [
    [t("Runs", "运行次数"), (group) => group.runCount],
    [t("Mean score", "平均得分"), (group) => score(group.averageTaskSuccessScore)],
    [t("Mean latency", "平均总时延"), (group) => formatMs(group.averageLatencyMs)],
    [
      t("Mean cost per run", "平均费用"),
      (group) =>
        group.averageEstimatedCostUsd === null
          ? t("Unpriced", "未定价")
          : compactCurrency.format(group.averageEstimatedCostUsd),
    ],
    [t("Latency per turn", "每轮时延"), (group) => formatMs(group.averageTurnLatencyMs)],
    [t("Tokens per turn", "每轮 Token 数"), (group) => group.averageTurnTokens],
    [t("Reasoning", "推理质量"), (group) => score(group.averageReasoningQualityScore)],
    [
      t("Constraints met", "约束满足度"),
      (group) => score(group.averageConstraintSatisfactionScore),
    ],
    [t("Tool use", "工具使用"), (group) => score(group.averageToolUseScore)],
    [t("Tool error rate", "工具错误率"), (group) => formatPercent(group.averageToolErrorRate)],
  ];
  const bars = [
    (g: (typeof aggregates)[number]) => g.runCount,
    (g: (typeof aggregates)[number]) =>
      result.controls?.passed === false ? null : g.averageTaskSuccessScore,
    (g: (typeof aggregates)[number]) => g.averageLatencyMs,
    (g: (typeof aggregates)[number]) => g.averageEstimatedCostUsd,
  ];
  return (
    <>
      <table className={styles.workflowMetrics}>
        <thead>
          <tr>
            <th scope="col">{t("Metric", "指标")}</th>
            {aggregates.map(({ mode }) => (
              <th scope="col" key={mode}>
                {names[mode]}
                <small>
                  {mode === "baseline"
                    ? modelProfile.baseline
                    : routed
                      ? `${modelProfile.draft} / ${modelProfile.verifier}`
                      : `${modelProfile.draft} → ${modelProfile.verifier}`}
                </small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {metrics.slice(0, expanded ? undefined : bars.length).map(([label, value], i) => {
            const measure = bars[i];
            const max =
              i === 1
                ? 1
                : measure && Math.max(0, ...aggregates.map((group) => measure(group) ?? 0));
            return (
              <tr key={label}>
                <th scope="row">{label}</th>
                {aggregates.map((group) => {
                  const n = measure?.(group);
                  return (
                    <td key={group.mode}>
                      {value(group)}
                      {n != null && (
                        <span className={styles.bar} aria-hidden>
                          <i
                            data-mode={group.mode}
                            style={{ width: (max ? (n / max) * 100 : 0) + "%" }}
                          />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <button
        className={styles.metricsToggle}
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? t("Fewer metrics", "收起指标") : t("All metrics", "全部指标")}
        <ChevronDown size={14} aria-hidden />
      </button>
      {routes && (
        <>
          <dl className={styles.draftMetrics}>
            <div>
              <dt>
                {result.qualityGate
                  ? t("Small model first", "先用小模型")
                  : t("Small model direct", "小模型直答")}
              </dt>
              <dd>{routes.small}</dd>
            </div>
            <div>
              <dt>
                {result.capabilityRouting
                  ? t("Large model first", "先用大模型")
                  : t("Large model direct", "大模型直答")}
              </dt>
              <dd>{routes.large}</dd>
            </div>
            {result.capabilityRouting ? (
              <div>
                <dt>{t("Final answers flagged", "最终回答仍有风险")}</dt>
                <dd>{checks.filter((c) => c.finalReasons?.length).length}</dd>
              </div>
            ) : (
              <div>
                <dt>{t("Second pass", "二次校验")}</dt>
                <dd>{routes.review}</dd>
              </div>
            )}
            <div>
              <dt>{t("Large model use", "大模型介入率")}</dt>
              <dd>{formatRate(routes.largeRate)}</dd>
            </div>
          </dl>
          {result.qualityGate && (
            <dl className={styles.draftMetrics}>
              <div>
                <dt>
                  {result.capabilityRouting
                    ? t("Initial checks", "首答质检")
                    : t("Quality checks", "质量检查")}
                </dt>
                <dd>{checks.length}</dd>
              </div>
              <div>
                <dt>{t("Large-model retries", "大模型重答")}</dt>
                <dd>{retries.length}</dd>
              </div>
              <div>
                <dt>{t("Rejected candidate time", "被替换回答总耗时")}</dt>
                <dd>{formatMs(Math.round(retries.reduce((sum, r) => sum + r.candidateMs, 0)))}</dd>
              </div>
              <div>
                <dt>{t("Retry time", "重答总耗时")}</dt>
                <dd>{formatMs(Math.round(retries.reduce((sum, r) => sum + r.rescueMs, 0)))}</dd>
              </div>
            </dl>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            {result.capabilityRouting
              ? t(
                  "The first row counts initial assignments. Each turn counts once for large-model use. Total latency includes generation, both checks and any retries.",
                  "首行统计每轮最先使用的模型。总耗时包括首次回答、检查、重答和复检。每轮最多计一次大模型介入。",
                )
              : result.qualityGate
                ? t(
                    "Initial routes are shown above. Turn totals include rejected candidates, checks and retries. Large-model use counts each turn once.",
                    "首行统计每轮最初的分配结果。每轮耗时包括首次回答、检查和重答。每轮最多计一次大模型介入。",
                  )
                : t(
                    "Counts cover routed turns. Large model use includes direct answers, reviews and rewrites, counted once per turn.",
                    "以上按实验组轮次统计。大模型直答、校验和改写均计入介入率，每轮最多计一次。",
                  )}
            {result.routerVersion && ` · ${result.routerVersion}`}
          </p>
        </>
      )}
      {draft && !routed && (
        <>
          <dl className={styles.draftMetrics}>
            {(
              [
                [t("Verifier use", "校验介入率"), draft.verifierEscalationRate],
                [t("Draft acceptance", "草稿采纳率"), draft.draftAcceptanceRate],
                [t("Draft context", "草稿上下文占比"), draft.averageCompressionRatio],
                [t("Mean confidence", "平均置信度"), draft.averageConfidenceScore],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value == null ? "—" : formatPercent(value)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs leading-5 text-muted-foreground">
            {t(
              "Draft acceptance includes drafts approved after review. Context is measured against the full history and can exceed 100%.",
              "校验后原样通过的草稿也算采纳。草稿上下文与完整对话历史相比，占比可能超过 100%。",
            )}
          </p>
        </>
      )}
    </>
  );
}

function ElapsedTime() {
  const { t } = useLocale();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const startedAt = performance.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((performance.now() - startedAt) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <div className={styles.elapsed}>
      <i aria-hidden />
      <span role="timer">{t(`${seconds}s elapsed`, `已等待 ${seconds} 秒`)}</span> ·{" "}
      {t("Keep this page open until the batch finishes.", "请保持页面打开，整批结束后显示结果。")}
    </div>
  );
}

function CopyTaskLink({ ids }: { ids: string[] }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");
  async function copy() {
    const url = new URL("/benchmark", window.location.origin);
    url.searchParams.set("tasks", ids.join(","));
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
      setManualLink("");
    } catch {
      setCopied(false);
      setManualLink(url.href);
    }
  }
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={copy}>
        <Link2 aria-hidden />
        {copied ? t("Task link copied", "选题链接已复制") : t("Copy task link", "复制选题链接")}
      </Button>
      {manualLink && (
        <input
          readOnly
          value={manualLink}
          aria-label={t("Copy this task link", "复制此选题链接")}
          onFocus={(event) => event.currentTarget.select()}
          className="mt-2 w-full rounded border bg-background p-2"
        />
      )}
    </>
  );
}

function downloadReport(result: BenchmarkRunResponse) {
  const report = buildTraceReport(result);
  const link = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  link.href = url;
  link.download = `specagent-traces-${result.benchmarkId}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatDifficulty(difficulty: BenchmarkTaskDefinition["difficulty"], locale: Locale) {
  const t = translate(locale);
  const labels: Record<BenchmarkTaskDefinition["difficulty"], string> = {
    easy: t("Easy", "简单"),
    medium: t("Medium", "中等"),
    hard: t("Hard", "困难"),
  };

  return labels[difficulty];
}

function formatPercent(value: number) {
  return `${Math.round(value * 1000) / 10}%`;
}

function formatRate(value: number | null) {
  return value == null ? "—" : formatPercent(value);
}

function formatMs(value: number) {
  return `${value.toLocaleString("en-US")} ms`;
}
