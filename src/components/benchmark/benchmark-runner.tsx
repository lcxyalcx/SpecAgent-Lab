"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  FlaskConical,
  Gauge,
  GitBranch,
  Layers,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Timer,
  TriangleAlert,
} from "lucide-react";

import styles from "./benchmark-runner.module.css";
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
import { Skeleton } from "@/components/ui/skeleton";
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
import { summarizeBenchmarkVerification } from "@/lib/benchmark/verification";
import { useLocalApiConfig } from "@/hooks/use-local-api-config";
import {
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
  getProviderLabel,
  type AiProvider,
} from "@/lib/ai/catalog";
import type { BenchmarkRunnerResult } from "@/lib/benchmark/runner";

type BenchmarkMode = "baseline" | "draft_verifier";

type BenchmarkModelFormState = {
  baseline: string;
  draft: string;
  verifier: string;
  judge: string;
};

type BenchmarkRunResponse = BenchmarkRunnerResult;

const compactCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

const chineseCounts = {
  task: "道题",
  workflow: "个工作流",
  run: "次运行",
  turn: "轮对话",
  tool: "个工具",
  "tool call": "次工具调用",
  "judge fallback": "次裁判回退",
};

function getModeCards(locale: Locale) {
  const t = translate(locale);
  return [
    {
      value: "baseline" as const,
      title: t("Single agent", "单代理"),
      description: t("One model handles every turn.", "由同一个模型完成所有轮次。"),
    },
    {
      value: "draft_verifier" as const,
      title: t("Draft and verify", "草稿加校验"),
      description: t(
        "A second model reviews drafts when needed.",
        "先起草回答，必要时交给校验模型复核。",
      ),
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
      description: t("Four tasks with complex constraints.", "四道包含复杂限制条件的高难度任务。"),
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

type TaskSelection = {
  category: string;
  tag: string;
  ids: string[];
  pack?: string;
  warning?: "task" | "category";
};

function initialSelection(taskId?: string, category?: string): TaskSelection {
  const empty = { category: "", tag: "", ids: [] };
  if (taskId !== undefined) {
    const task = getBenchmarkTasks().find((item) => item.id === taskId);
    return task
      ? { ...empty, category: task.category, ids: [task.id] }
      : { ...empty, warning: "task" };
  }
  if (category !== undefined) {
    const group = getBenchmarkCategories().find((item) => item.id === category);
    return group
      ? { ...empty, category: group.id, ids: group.tasks.map((task) => task.id) }
      : { ...empty, warning: "category" };
  }
  return { ...empty, ids: defaultExperimentPack.taskIds, pack: defaultExperimentPack.id };
}

type BenchmarkRunnerProps = {
  defaultProvider: AiProvider;
  initialTask?: string;
  initialCategory?: string;
};

export function BenchmarkRunner({
  defaultProvider,
  initialTask,
  initialCategory,
}: BenchmarkRunnerProps) {
  const { locale, t } = useLocale();
  const benchmarkTaskLibrary = getBenchmarkTasks(locale);
  const benchmarkCategories = getBenchmarkCategories(locale);
  const modeCards = getModeCards(locale);
  const experimentPacks = getExperimentPacks(locale);
  function countLabel(count: number, label: keyof typeof chineseCounts) {
    return t(`${count} ${label}${count === 1 ? "" : "s"}`, `${count} ${chineseCounts[label]}`);
  }
  const [selection, setSelection] = useState(() => initialSelection(initialTask, initialCategory));
  const [selectedModes, setSelectedModes] = useState<BenchmarkMode[]>(defaultExperimentPack.modes);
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
  const modelFormState = useMemo(
    () => normalizeModelFormState(rawModelFormState, activeProvider),
    [rawModelFormState, activeProvider],
  );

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
  // A deep-linked task should be visible without scrolling to the end of a category.
  if (initialTask && group) {
    visibleTasks.sort((a, b) => Number(b.id === initialTask) - Number(a.id === initialTask));
  }
  const selectedTasks = visibleTasks.filter((task) => selection.ids.includes(task.id));
  const selectedCount = selectedTasks.length;
  const runCount = selectedCount * selectedModes.length;
  const activePack = experimentPacks.find((pack) => pack.id === selection.pack);
  const selectionSummary = benchmarkCategories
    .map(({ id, label }) => {
      const count = selectedTasks.filter((task) => task.category === id).length;
      return count ? `${label} (${count})` : null;
    })
    .filter(Boolean)
    .join(" · ");
  const canRun = isReady && !isSubmitting && runCount > 0 && selectedCount <= MAX_BENCHMARK_TASKS;

  function updateSelection(next: TaskSelection) {
    setSelection(next);
    setResult(null);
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
    setUseLlmJudge(false);
  }

  async function handleRunBenchmark() {
    if (!canRun) return;
    setIsSubmitting(true);
    setResult(null);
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
          useLlmJudge: activeProvider === "lab_sim" ? false : useLlmJudge,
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

  const summaryStats = buildSummaryStats(result);
  const failedRuns = result?.results.filter((row) => row.status === "failed") ?? [];
  const judgedRuns =
    result?.results.filter((row) => row.metrics.evaluationMethod === "llm_judge").length ?? 0;
  const ruleScoredRuns =
    result?.results.filter((row) => row.metrics.evaluationMethod === "heuristic").length ?? 0;
  const judgeFallbacks =
    result?.results.filter((row) => row.metrics.evaluationFallback).length ?? 0;
  const headToHead = useMemo(() => buildHeadToHeadSummary(result, locale), [result, locale]);
  const verificationSummary = useMemo(
    () => (result ? summarizeBenchmarkVerification(result, locale) : null),
    [result, locale],
  );

  return (
    <div className={styles.runner}>
      <header className={styles.heading}>
        <h1>{t("Batch testing", "批量测试")}</h1>
        <span>
          {t(
            `${benchmarkCategories.length} categories · ${benchmarkTaskLibrary.length} multi-turn tasks`,
            `${benchmarkCategories.length} 个类别 · ${benchmarkTaskLibrary.length} 道多轮任务`,
          )}
        </span>
      </header>

      {errorMessage ? (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>{t("Batch failed", "批量测试失败")}</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {result ? (
        <Alert>
          <Sparkles className="size-4" aria-hidden="true" />
          <AlertTitle>
            {t("Storage", "保存位置")} · {result.storage.label}
            {!result.persisted && result.storage.target !== "none"
              ? t(" (partially saved)", "（部分保存）")
              : ""}
          </AlertTitle>
          <AlertDescription>{result.storage.message}</AlertDescription>
        </Alert>
      ) : null}

      {failedRuns.length > 0 ? (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>{t("Run errors", "运行出错")}</AlertTitle>
          <AlertDescription>
            {t(
              `${countLabel(failedRuns.length, "run")} failed. See the task results below.`,
              `${failedRuns.length} 次运行失败。请在下方任务结果中查看原因。`,
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <fieldset className={styles.setup} disabled={isSubmitting}>
        <Card>
          <CardHeader>
            <CardTitle>{t("Choose tasks", "选择任务")}</CardTitle>
            <CardDescription>
              {t(
                `Select up to ${MAX_BENCHMARK_TASKS} tasks. Changing filters clears any tasks hidden by the new filter.`,
                `最多选择 ${MAX_BENCHMARK_TASKS} 道题。更改筛选条件后，会取消选择不再显示的题目。`,
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className={`${styles.taskPicker} grid min-w-0 gap-3`}>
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
                  : t(
                      "This category link is invalid. Choose a category above.",
                      "分类链接无效，请在上方重新选择。",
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
                  <label key={task.id}>
                    <input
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
                    <span className="grid min-w-0 gap-1">
                      <strong>{task.title}</strong>
                      <span>{task.userGoal}</span>
                      <small>
                        {formatCategory(task.category, locale)} ·{" "}
                        {formatDifficulty(task.difficulty, locale)} ·{" "}
                        {countLabel(task.followUpTurns.length + 1, "turn")} ·{" "}
                        {countLabel(task.suggestedTools.length, "tool")}
                      </small>
                    </span>
                  </label>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("Run settings", "运行设置")}</CardTitle>
            <CardDescription>
              {t(
                "Run one workflow or compare both on the same tasks.",
                "可单独运行，也可用相同任务比较两种工作流。",
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid min-w-0 gap-3">
            <div className={styles.packs}>
              <label htmlFor="experiment-pack">{t("Preset", "任务包")}</label>
              <select
                id="experiment-pack"
                value={selection.pack ?? ""}
                onChange={(event) => {
                  const pack = experimentPacks.find((item) => item.id === event.target.value);
                  if (pack) applyExperimentPack(pack);
                  else pickTasks(selection.ids);
                }}
              >
                <option value="">{t("Custom selection", "自选任务")}</option>
                {experimentPacks.map((pack) => (
                  <option key={pack.id} value={pack.id}>
                    {pack.label} · {countLabel(pack.taskIds.length, "task")}
                  </option>
                ))}
              </select>
              <p>
                {activePack?.description ??
                  t(
                    "A preset replaces the current tasks and workflows.",
                    "选择任务包会替换当前任务和工作流。",
                  )}
              </p>
            </div>
            <div className={styles.modes} role="group" aria-label={t("Workflows", "工作流")}>
              {modeCards.map((mode) => (
                <button
                  type="button"
                  key={mode.value}
                  aria-pressed={selectedModes.includes(mode.value)}
                  onClick={() => {
                    setSelectedModes((current) =>
                      current.includes(mode.value)
                        ? current.filter((value) => value !== mode.value)
                        : [...current, mode.value],
                    );
                    setResult(null);
                    setErrorMessage(null);
                  }}
                >
                  <span>{mode.title}</span>
                  <small>{mode.description}</small>
                </button>
              ))}
            </div>
            <details className={styles.advanced}>
              <summary>{t("Models and scoring", "模型与评分")}</summary>
              <label className="my-3 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={activeProvider !== "lab_sim" && useLlmJudge}
                  onChange={(event) => setUseLlmJudge(event.target.checked)}
                  disabled={activeProvider === "lab_sim"}
                />
                {t("Use an LLM judge", "使用模型裁判")}
              </label>
              <p className="text-xs leading-5 text-muted-foreground">
                {activeProvider === "lab_sim"
                  ? t(
                      "Lab Sim uses rule-based scoring. An LLM judge requires a model provider.",
                      "Lab Sim 按规则评分。使用模型裁判需先配置远程服务。",
                    )
                  : t(
                      "Judging adds model costs. If the judge fails, scoring falls back to rules.",
                      "模型裁判会产生额外费用。若调用失败，将改用规则评分。",
                    )}
              </p>
              <div className={styles.models}>
                <div className="grid min-w-0 gap-2">
                  <Label htmlFor="benchmark-baseline-model">{t("Single agent", "单代理")}</Label>
                  <Select
                    disabled={isSubmitting}
                    value={modelFormState.baseline}
                    onValueChange={(value) =>
                      setModelFormState((current) => ({ ...current, baseline: value }))
                    }
                  >
                    <SelectTrigger id="benchmark-baseline-model" className="w-full">
                      <SelectValue placeholder={t("Select a model", "选择模型")} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableModels.map((model) => (
                        <SelectItem key={`baseline-${model}`} value={model}>
                          {model}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid min-w-0 gap-2">
                  <Label htmlFor="benchmark-draft-model">{t("Draft model", "草稿模型")}</Label>
                  <Select
                    disabled={isSubmitting}
                    value={modelFormState.draft}
                    onValueChange={(value) =>
                      setModelFormState((current) => ({ ...current, draft: value }))
                    }
                  >
                    <SelectTrigger id="benchmark-draft-model" className="w-full">
                      <SelectValue placeholder={t("Select a draft model", "选择草稿模型")} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableModels.map((model) => (
                        <SelectItem key={`draft-${model}`} value={model}>
                          {model}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid min-w-0 gap-2">
                  <Label htmlFor="benchmark-verifier-model">{t("Verifier", "校验模型")}</Label>
                  <Select
                    disabled={isSubmitting}
                    value={modelFormState.verifier}
                    onValueChange={(value) =>
                      setModelFormState((current) => ({ ...current, verifier: value }))
                    }
                  >
                    <SelectTrigger id="benchmark-verifier-model" className="w-full">
                      <SelectValue placeholder={t("Select a verifier", "选择校验模型")} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableModels.map((model) => (
                        <SelectItem key={`verifier-${model}`} value={model}>
                          {model}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid min-w-0 gap-2">
                  <Label htmlFor="benchmark-judge-model">{t("Judge", "裁判模型")}</Label>
                  <Select
                    disabled={isSubmitting}
                    value={modelFormState.judge}
                    onValueChange={(value) =>
                      setModelFormState((current) => ({ ...current, judge: value }))
                    }
                  >
                    <SelectTrigger id="benchmark-judge-model" className="w-full">
                      <SelectValue placeholder={t("Select a judge", "选择裁判模型")} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableModels.map((model) => (
                        <SelectItem key={`judge-${model}`} value={model}>
                          {model}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </details>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={persistRuns}
                onChange={(event) => setPersistRuns(event.target.checked)}
              />
              {t("Save run history", "保存运行记录")}
            </label>
            <div className={styles.summary} aria-live="polite">
              <strong>
                {countLabel(selectedCount, "task")} × {countLabel(selectedModes.length, "workflow")}{" "}
                · {countLabel(runCount, "run")}
              </strong>
              {selectedCount ? (
                <details>
                  <summary>
                    {selectionSummary} · {t("View tasks", "查看题目")}
                  </summary>
                  <ol>
                    {selectedTasks.map((task) => (
                      <li key={task.id}>{task.title}</li>
                    ))}
                  </ol>
                </details>
              ) : (
                <span>{t("Choose at least one task.", "请至少选择一道题。")}</span>
              )}
              {!selectedModes.length && (
                <span>{t("Choose at least one workflow.", "请至少选择一种工作流。")}</span>
              )}
              {isReady && (
                <span>
                  {activeProvider === "lab_sim"
                    ? t("Lab Sim · No API charges", "Lab Sim · 不产生 API 费用")
                    : t(
                        `${getProviderLabel(activeProvider)} bills for model usage. Each run makes multiple calls.`,
                        `${getProviderLabel(activeProvider)} 按用量收费，每次运行会多次调用模型。`,
                      )}
                </span>
              )}
            </div>
            <Button size="lg" disabled={!canRun} onClick={handleRunBenchmark}>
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
          </CardContent>
        </Card>
      </fieldset>

      {(result || isSubmitting) && (
        <section className="grid min-w-0 gap-5" aria-label={t("Batch results", "批量测试结果")}>
          {result ? (
            <div className="break-all text-sm text-muted-foreground">
              {getProviderLabel(result.provider)} ·{" "}
              {result.locale === "zh" ? t("Chinese", "中文") : t("English", "英文")} ·{" "}
              {result.benchmarkId} ·{" "}
              {result.provider === "lab_sim"
                ? t("Timing, usage and cost are estimates", "时延、用量与费用均为估算值")
                : t("Measured latency and estimated cost", "实测时延与估算费用")}{" "}
              · {t("Excludes scoring calls", "不含评分调用")}
            </div>
          ) : null}
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
            <MetricCard
              icon={CheckCircle2}
              label={t("Mean score", "平均得分")}
              value={summaryStats.averageSuccess}
              hint={t("Across runs", "按运行次数计算")}
            />
            <MetricCard
              icon={Timer}
              label={t("Mean latency", "平均时延")}
              value={summaryStats.averageLatency}
              hint={t("First to last turn", "首轮至末轮")}
            />
            <MetricCard
              icon={CircleDollarSign}
              label={t("Mean cost", "平均费用")}
              value={summaryStats.averageCost}
              hint={t("Estimated per run", "每次运行的估算费用")}
            />
            <MetricCard
              icon={ShieldCheck}
              label={t("Draft acceptance", "草稿采纳率")}
              value={summaryStats.draftAcceptance}
              hint={t("Draft and verify only", "仅统计草稿加校验")}
            />
            <MetricCard
              icon={Layers}
              label={t("Draft context", "草稿上下文占比")}
              value={summaryStats.averageCompression}
              hint={t("Share of full history. Can exceed 100%.", "相对完整历史，可能超过 100%。")}
            />
            <MetricCard
              icon={GitBranch}
              label={t("Verifier use", "校验介入率")}
              value={summaryStats.averageEscalation}
              hint={t("Share of turns sent for review", "进入校验的轮次占比")}
            />
          </section>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle>{t("Workflow comparison", "工作流对比")}</CardTitle>
              <CardDescription>
                {t(
                  "Compare scores, latency and costs across workflows.",
                  "对比不同工作流的得分、时延和费用。",
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {result ? (
                <div className="mb-4 grid gap-3 rounded-lg border border-border bg-muted/20 p-4 text-sm">
                  {verificationSummary ? (
                    <div className="rounded-lg border border-border bg-background px-3 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="font-medium">{verificationSummary.title}</div>
                        <Badge variant={verificationSummary.tone}>
                          {verificationSummary.status}
                        </Badge>
                      </div>
                      <div className="mt-2 text-sm leading-6 text-muted-foreground">
                        {verificationSummary.message}
                      </div>
                    </div>
                  ) : null}
                  <div className="font-medium">{t("Models", "模型")}</div>
                  {result.aggregates.map(({ mode }) => (
                    <div key={mode} className="text-muted-foreground">
                      {mode === "baseline"
                        ? t("Single agent", "单代理")
                        : t("Draft and verify", "草稿加校验")}{" "}
                      ·{" "}
                      <span className="break-all font-mono">
                        {mode === "baseline"
                          ? result.modelProfile.baseline
                          : `${result.modelProfile.draft} → ${result.modelProfile.verifier}`}
                      </span>
                    </div>
                  ))}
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
                  {headToHead ? (
                    <div className="rounded-lg border border-primary/15 bg-background px-3 py-3 text-foreground">
                      {headToHead}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {isSubmitting && !result ? <AggregateLoading /> : null}

              {result ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {result.aggregates.map((aggregate) => (
                    <Card key={aggregate.mode} size="sm" className="bg-muted/20">
                      <CardHeader>
                        <CardTitle className="text-sm">
                          {aggregate.mode === "baseline"
                            ? t("Single agent", "单代理")
                            : t("Draft and verify", "草稿加校验")}
                        </CardTitle>
                        <CardDescription>{countLabel(aggregate.runCount, "run")}</CardDescription>
                      </CardHeader>
                      <CardContent className="grid gap-3 text-sm">
                        <AggregateRow
                          label={t("Mean score", "平均得分")}
                          value={formatPercent(aggregate.averageTaskSuccessScore)}
                        />
                        <AggregateRow
                          label={t("Reasoning", "推理质量")}
                          value={formatPercent(aggregate.averageReasoningQualityScore)}
                        />
                        <AggregateRow
                          label={t("Constraints met", "约束满足度")}
                          value={formatPercent(aggregate.averageConstraintSatisfactionScore)}
                        />
                        <AggregateRow
                          label={t("Tool use", "工具使用")}
                          value={formatPercent(aggregate.averageToolUseScore)}
                        />
                        <AggregateRow
                          label={t("End-to-end latency", "总时延")}
                          value={formatMs(aggregate.averageLatencyMs)}
                        />
                        <AggregateRow
                          label={t("Latency per turn", "每轮时延")}
                          value={formatMs(aggregate.averageTurnLatencyMs)}
                        />
                        <AggregateRow
                          label={t("Tokens per turn", "每轮 Token 数")}
                          value={`${aggregate.averageTurnTokens}`}
                        />
                        <AggregateRow
                          label={t("Context ratio", "上下文占比")}
                          value={
                            aggregate.averageCompressionRatio == null
                              ? "-"
                              : formatPercent(aggregate.averageCompressionRatio)
                          }
                        />
                        <AggregateRow
                          label={t("Verifier use", "校验介入率")}
                          value={
                            aggregate.verifierEscalationRate == null
                              ? "-"
                              : formatPercent(aggregate.verifierEscalationRate)
                          }
                        />
                        <AggregateRow
                          label={t("Draft acceptance", "草稿采纳率")}
                          value={
                            aggregate.draftAcceptanceRate == null
                              ? "-"
                              : formatPercent(aggregate.draftAcceptanceRate)
                          }
                        />
                        <AggregateRow
                          label={t("Mean confidence", "平均置信度")}
                          value={
                            aggregate.averageConfidenceScore == null
                              ? "-"
                              : formatPercent(aggregate.averageConfidenceScore)
                          }
                        />
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle>{t("Task results", "任务结果")}</CardTitle>
              <CardDescription>
                {t(
                  "Expand a conversation to inspect prompts, responses and tool outputs.",
                  "展开对话可查看各轮提问、回答和工具输出。",
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {isSubmitting && !result ? <ResultsLoading /> : null}

              {result ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Task", "任务")}</TableHead>
                      <TableHead>{t("Workflow", "工作流")}</TableHead>
                      <TableHead>{t("Score", "得分")}</TableHead>
                      <TableHead>{t("Reasoning", "推理质量")}</TableHead>
                      <TableHead>{t("Constraints", "约束")}</TableHead>
                      <TableHead>{t("Tools", "工具")}</TableHead>
                      <TableHead>{t("Turns", "轮次")}</TableHead>
                      <TableHead>{t("Latency", "时延")}</TableHead>
                      <TableHead>{t("Time per turn", "每轮时延")}</TableHead>
                      <TableHead>{t("Context ratio", "上下文占比")}</TableHead>
                      <TableHead>{t("Verifier use", "校验介入率")}</TableHead>
                      <TableHead>{t("Details", "详情")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.results.map((row) => (
                      <TableRow key={row.runId}>
                        <TableCell className="min-w-72 max-w-md whitespace-normal [overflow-wrap:anywhere]">
                          <div className="font-medium" lang={row.locale}>
                            {row.taskTitle}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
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
                                  {t(`Turn ${turn.turnNumber}`, `第 ${turn.turnNumber} 轮`)} ·{" "}
                                  <span lang={row.locale}>{turn.userPrompt}</span>
                                </p>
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
                                        {call.success
                                          ? t("Succeeded", "成功")
                                          : t("Failed", "失败")}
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
                          </details>
                          {row.verifierReason ? (
                            <div className="mt-2 text-xs leading-5 text-muted-foreground">
                              {row.verifierReason}
                            </div>
                          ) : null}
                          {row.metrics.evaluationExplanation ? (
                            <div className="mt-2 text-xs leading-5 text-muted-foreground">
                              <Badge variant="outline" className="mb-1 mr-2">
                                {row.metrics.evaluationMethod === "llm_judge"
                                  ? t("LLM judge", "模型裁判")
                                  : t("Rules", "规则评分")}
                              </Badge>
                              <span lang={row.locale}>{row.metrics.evaluationExplanation}</span>
                            </div>
                          ) : null}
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
                        <TableCell>
                          <Badge variant="outline">
                            {row.mode === "baseline"
                              ? t("Single agent", "单代理")
                              : t("Draft and verify", "草稿加校验")}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatPercent(row.metrics.taskSuccessScore)}</TableCell>
                        <TableCell>{formatPercent(row.metrics.reasoningQualityScore)}</TableCell>
                        <TableCell>
                          {formatPercent(row.metrics.constraintSatisfactionScore)}
                        </TableCell>
                        <TableCell>{formatPercent(row.metrics.toolUseScore)}</TableCell>
                        <TableCell>{row.turnCount}</TableCell>
                        <TableCell>{formatMs(row.metrics.latencyMs)}</TableCell>
                        <TableCell>{formatMs(row.metrics.averageTurnLatencyMs)}</TableCell>
                        <TableCell>
                          {row.metrics.averageCompressionRatio == null
                            ? "-"
                            : formatPercent(row.metrics.averageCompressionRatio)}
                        </TableCell>
                        <TableCell>
                          {row.metrics.verifierEscalationRate == null
                            ? "-"
                            : formatPercent(row.metrics.verifierEscalationRate)}
                        </TableCell>
                        <TableCell className="text-right">
                          {row.persisted ? (
                            <Button asChild size="sm" variant="outline">
                              <Link href={`/runs/${encodeURIComponent(row.runId)}`}>
                                {t("Open", "查看")}
                                <ArrowRight className="size-4" aria-hidden="true" />
                              </Link>
                            </Button>
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              {t("Unsaved", "未保存")}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Gauge;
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

function AggregateRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function AggregateLoading() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Skeleton className="h-64 w-full rounded-lg" />
      <Skeleton className="h-64 w-full rounded-lg" />
    </div>
  );
}

function ResultsLoading() {
  return (
    <div className="grid gap-3">
      <Skeleton className="h-12 w-full rounded-lg" />
      <Skeleton className="h-12 w-full rounded-lg" />
      <Skeleton className="h-12 w-full rounded-lg" />
    </div>
  );
}

function buildSummaryStats(result: BenchmarkRunResponse | null) {
  if (!result || result.results.length === 0) {
    return {
      averageSuccess: "-",
      averageLatency: "-",
      averageCost: "-",
      draftAcceptance: "-",
      averageCompression: "-",
      averageEscalation: "-",
    };
  }

  const averageSuccess =
    result.results.reduce((sum, row) => sum + row.metrics.taskSuccessScore, 0) /
    result.results.length;
  const averageLatency =
    result.results.reduce((sum, row) => sum + row.metrics.latencyMs, 0) / result.results.length;
  const averageCost =
    result.results.reduce((sum, row) => sum + row.metrics.estimatedCostUsd, 0) /
    result.results.length;
  const spec = result.aggregates.find((row) => row.mode === "draft_verifier");
  return {
    averageSuccess: formatPercent(averageSuccess),
    averageLatency: formatMs(Math.round(averageLatency)),
    averageCost: compactCurrency.format(averageCost),
    draftAcceptance:
      spec?.draftAcceptanceRate == null ? "-" : formatPercent(spec.draftAcceptanceRate),
    averageCompression:
      spec?.averageCompressionRatio == null ? "-" : formatPercent(spec.averageCompressionRatio),
    averageEscalation:
      spec?.verifierEscalationRate == null ? "-" : formatPercent(spec.verifierEscalationRate),
  };
}

function buildHeadToHeadSummary(result: BenchmarkRunResponse | null, locale: Locale) {
  const t = translate(locale);
  if (!result) {
    return null;
  }

  const baseline = result.aggregates.find((aggregate) => aggregate.mode === "baseline");
  const spec = result.aggregates.find((aggregate) => aggregate.mode === "draft_verifier");

  if (
    !baseline ||
    !spec ||
    result.provider === "lab_sim" ||
    result.results.some((row) => row.status !== "succeeded" || row.metrics.evaluationFallback)
  ) {
    return null;
  }

  const latencyDelta = relativeDelta(baseline.averageLatencyMs, spec.averageLatencyMs);
  const successDelta = relativeGain(baseline.averageTaskSuccessScore, spec.averageTaskSuccessScore);

  const speedLine =
    latencyDelta == null
      ? t("There is not enough latency data for a comparison.", "时延数据不足，暂时无法比较。")
      : latencyDelta > 0.03
        ? t(
            `Draft and verify took ${formatSignedDelta(latencyDelta)} less time on average than the single agent.`,
            `与单代理相比，草稿加校验的平均时延降低了 ${formatSignedDelta(latencyDelta)}。`,
          )
        : latencyDelta < -0.03
          ? t(
              `Draft and verify took ${formatSignedDelta(latencyDelta)} more time on average than the single agent.`,
              `与单代理相比，草稿加校验的平均时延增加了 ${formatSignedDelta(latencyDelta)}。`,
            )
          : t("Average latency was similar for both workflows.", "两种工作流的平均时延接近。");

  const qualityLine =
    successDelta == null
      ? t("There are too few scores for a comparison.", "得分数据不足，暂时无法比较。")
      : successDelta > 0.03
        ? t(
            `Draft and verify scored ${formatSignedDelta(successDelta)} higher on average than the single agent.`,
            `草稿加校验的平均得分比单代理高 ${formatSignedDelta(successDelta)}。`,
          )
        : successDelta < -0.03
          ? t(
              `Draft and verify scored ${formatSignedDelta(successDelta)} lower on average than the single agent.`,
              `草稿加校验的平均得分比单代理低 ${formatSignedDelta(successDelta)}。`,
            )
          : t("Both workflows had similar average scores.", "两种工作流的平均得分接近。");

  const compressionLine =
    spec.averageCompressionRatio == null
      ? t("The context ratio was unavailable.", "缺少上下文占比数据。")
      : t(
          `Draft context averaged ${formatPercent(spec.averageCompressionRatio)} of the full history.`,
          `草稿上下文平均占完整历史的 ${formatPercent(spec.averageCompressionRatio)}。`,
        );
  const reviewLine =
    spec.verifierEscalationRate == null
      ? ""
      : t(
          `Verifier use was about ${formatPercent(spec.verifierEscalationRate)}.`,
          `校验介入率约为 ${formatPercent(spec.verifierEscalationRate)}。`,
        );

  return `${speedLine} ${qualityLine} ${compressionLine} ${reviewLine}`.trim();
}

function relativeDelta(baseline: number, candidate: number) {
  if (!Number.isFinite(baseline) || baseline <= 0 || !Number.isFinite(candidate)) {
    return null;
  }

  return (baseline - candidate) / baseline;
}

function relativeGain(baseline: number, candidate: number) {
  if (!Number.isFinite(baseline) || baseline <= 0 || !Number.isFinite(candidate)) {
    return null;
  }

  return (candidate - baseline) / baseline;
}

function formatSignedDelta(value: number) {
  return `${Math.round(Math.abs(value) * 100)}%`;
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
  return `${Math.round(value * 100)}%`;
}

function formatMs(value: number) {
  return `${value.toLocaleString("en-US")} ms`;
}
