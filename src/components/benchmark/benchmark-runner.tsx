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
  ListChecks,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Timer,
  TriangleAlert,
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
  benchmarkTaskLibrary,
  type BenchmarkTaskDefinition,
} from "@/lib/benchmark/tasks";
import {
  summarizeBenchmarkVerification,
  type BenchmarkVerificationSummary,
} from "@/lib/benchmark/verification";
import { useLocalApiConfig } from "@/hooks/use-local-api-config";
import {
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
  getProviderLabel,
  type AiProvider,
} from "@/lib/ai/catalog";
import type { StorageInfo } from "@/lib/persistence/state";
import { cn } from "@/lib/utils";

type BenchmarkMode = "baseline" | "draft_verifier";

type BenchmarkModelFormState = {
  baseline: string;
  draft: string;
  verifier: string;
  judge: string;
};

type BenchmarkRunResponse = {
  benchmarkId: string;
  persisted: boolean;
  persistence: {
    status: "ready" | "not_configured" | "unavailable";
    configured: boolean;
    available: boolean;
    message: string | null;
  };
  storage: StorageInfo;
  modelProfile: {
    baseline: string;
    draft: string;
    verifier: string;
    judge: string;
  };
  results: Array<{
    runId: string;
    persisted: boolean;
    taskId: string;
    taskTitle: string;
    category: BenchmarkTaskDefinition["category"];
    difficulty: BenchmarkTaskDefinition["difficulty"];
    mode: BenchmarkMode;
    status: "succeeded" | "failed";
    outputText: string;
    metrics: {
      taskSuccessScore: number;
      reasoningQualityScore: number;
      constraintSatisfactionScore: number;
      toolUseScore: number;
      evaluationExplanation: string;
      evaluationMethod: "heuristic" | "llm_judge";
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
    toolCallCount: number;
    toolErrorCount: number;
    turnCount: number;
    draftAccepted: boolean | null;
    verifierReason: string | null;
    error: string | null;
  }>;
  aggregates: Array<{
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
  }>;
};

function buildVerificationSummary(
  result: BenchmarkRunResponse | null,
  provider: AiProvider,
): BenchmarkVerificationSummary | null {
  if (!result) {
    return null;
  }

  return summarizeBenchmarkVerification({
    provider,
    aggregates: result.aggregates,
    results: result.results,
  });
}

const compactCurrency = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

const modeCards = [
  {
    value: "baseline" as const,
    title: "单代理",
    description: "由单个模型完成整个多轮任务，作为质量、时延与成本基线。",
  },
  {
    value: "draft_verifier" as const,
    title: "Spec Workflow",
    description:
      "先由更快的草稿阶段起草，再按需升级给 verifier 审校，用于验证是否真的带来推理加速。",
  },
];

type ExperimentPack = {
  id: string;
  label: string;
  description: string;
  taskIds: string[];
  modes: BenchmarkMode[];
};

const experimentPacks: ExperimentPack[] = [
  {
    id: "starter",
    label: "入门包",
    description: "覆盖推荐、客服和分析任务，适合快速看多轮对比效果。",
    taskIds: [
      "recommend-laptop-hybrid-work",
      "support-delay-refund-giftcard",
      "analysis-conversion-drop-new-channel",
    ],
    modes: ["baseline", "draft_verifier"],
  },
  {
    id: "spec-core",
    label: "Spec 核心包",
    description: "优先覆盖最能体现多轮规划与压缩收益的任务。",
    taskIds: [
      "travel-japan-family-rail",
      "travel-pet-friendly-weekend",
      "prd-self-service-returns",
    ],
    modes: ["baseline", "draft_verifier"],
  },
  {
    id: "stress",
    label: "高难度包",
    description: "抽取高难任务，检验复杂约束下的稳定性与升级率。",
    taskIds: benchmarkTaskLibrary
      .filter((task) => task.difficulty === "hard")
      .slice(0, 4)
      .map((task) => task.id),
    modes: ["baseline", "draft_verifier"],
  },
];

const defaultExperimentPack = experimentPacks[1];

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
};

export function BenchmarkRunner({ defaultProvider }: BenchmarkRunnerProps) {
  const [selectedTag, setSelectedTag] = useState<string>("全部");
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>(
    defaultExperimentPack.taskIds,
  );
  const [selectedModes, setSelectedModes] = useState<BenchmarkMode[]>(
    defaultExperimentPack.modes,
  );
  const [activePackId, setActivePackId] = useState<string>(defaultExperimentPack.id);
  const [result, setResult] = useState<BenchmarkRunResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [useLlmJudge, setUseLlmJudge] = useState(false);
  const [rawModelFormState, setModelFormState] = useState<BenchmarkModelFormState>(() =>
    buildDefaultModelFormState(defaultProvider),
  );
  const { providerConfig, isConfigured, isReady, isLocalSimulation } =
    useLocalApiConfig();
  const activeProvider = providerConfig?.provider ?? defaultProvider;
  const availableModels = useMemo(
    () => getModelOptionsForProvider(activeProvider),
    [activeProvider],
  );
  const modelFormState = useMemo(
    () => normalizeModelFormState(rawModelFormState, activeProvider),
    [rawModelFormState, activeProvider],
  );

  const selectedTasks = useMemo(
    () => benchmarkTaskLibrary.filter((task) => selectedTaskIds.includes(task.id)),
    [selectedTaskIds],
  );

  const availableTags = useMemo(() => {
    const tags = new Set<string>(["全部"]);
    for (const task of benchmarkTaskLibrary) {
      for (const tag of task.tags) {
        tags.add(tag);
      }
    }
    return Array.from(tags);
  }, []);

  const visibleTasks = useMemo(
    () =>
      selectedTag === "全部"
        ? benchmarkTaskLibrary
        : benchmarkTaskLibrary.filter((task) => task.tags.includes(selectedTag)),
    [selectedTag],
  );

  function applyExperimentPack(pack: ExperimentPack) {
    setActivePackId(pack.id);
    setSelectedTag("全部");
    setSelectedTaskIds(pack.taskIds);
    setSelectedModes(pack.modes);
    setUseLlmJudge(false);
    setResult(null);
    setErrorMessage(null);
  }

  async function handleRunBenchmark() {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/benchmark/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          taskIds: selectedTaskIds,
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
        setErrorMessage(`${payload.error ?? "无法开始这次批量测试。"}${suffix}`);
        return;
      }

      setResult(payload);
    } catch {
      setErrorMessage("启动批量测试时发生网络错误。");
    } finally {
      setIsSubmitting(false);
    }
  }

  const summaryStats = buildSummaryStats(result);
  const failedRuns = result?.results.filter((row) => row.status === "failed") ?? [];
  const headToHead = useMemo(() => buildHeadToHeadSummary(result), [result]);
  const verificationSummary = useMemo(
    () => buildVerificationSummary(result, activeProvider),
    [result, activeProvider],
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="批量测试"
        title="多轮任务 Benchmark"
        description="选择任务，批量运行 baseline 与 spec workflow，对比质量、速度、成本和上下文压缩收益。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="rounded-md px-2.5 py-1">
              已选 {selectedTasks.length} 个任务
            </Badge>
            <Badge variant="outline" className="rounded-md px-2.5 py-1">
              {selectedModes.length} 种模式
            </Badge>
          </div>
        }
      />

      {errorMessage ? (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>批量测试失败</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {isReady ? (
        <Alert>
          <Sparkles className="size-4" aria-hidden="true" />
          <AlertTitle>
            {isConfigured
              ? "检测到浏览器侧运行配置"
              : activeProvider === "lab_sim"
                ? "当前将使用 Lab Sim 运行"
                : "当前未检测到浏览器侧 API 配置"}
          </AlertTitle>
          <AlertDescription>
            {isConfigured
              ? providerConfig?.provider === "lab_sim"
                ? "本次会使用浏览器保存的 Lab Sim，适合验证多轮链路、持久化和前端展示。"
                : `本次会优先使用 ${getProviderLabel(providerConfig?.provider ?? defaultProvider)} 运行所选任务。`
              : activeProvider === "lab_sim"
                ? "当前没有检测到远程模型凭证，因此会直接使用内置 Lab Sim。"
                : `当前会回退使用部署环境中的 ${getProviderLabel(defaultProvider)} 配置。`}
          </AlertDescription>
        </Alert>
      ) : null}

      {activeProvider === "lab_sim" || isLocalSimulation ? (
        <Alert>
          <Sparkles className="size-4" aria-hidden="true" />
          <AlertTitle>当前处于本地模拟模式</AlertTitle>
          <AlertDescription>
            Lab Sim 适合验证 agent workflow 是否真正记录多轮 trace、压缩上下文并减少 verifier 升级。
          </AlertDescription>
        </Alert>
      ) : null}

      {result &&
      result.persisted &&
      (result.storage.target === "file" || result.storage.target === "mixed") ? (
        <Alert>
          <Sparkles className="size-4" aria-hidden="true" />
          <AlertTitle>结果已保存到 {result.storage.label}</AlertTitle>
          <AlertDescription>{result.storage.message}</AlertDescription>
        </Alert>
      ) : null}

      {failedRuns.length > 0 ? (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>部分任务执行失败</AlertTitle>
          <AlertDescription>
            当前有 {failedRuns.length} 条运行失败。你可以在下方结果表查看具体错误。
          </AlertDescription>
        </Alert>
      ) : null}

      <section className="grid gap-5 xl:grid-cols-[24rem_1fr]">
        <aside className="grid gap-5">
          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FlaskConical className="size-4 text-primary" aria-hidden="true" />
                实验包
              </CardTitle>
              <CardDescription>一键载入一组任务与模式。</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {experimentPacks.map((pack) => {
                const active = activePackId === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => applyExperimentPack(pack)}
                    className={cn(
                      "grid gap-2 rounded-lg border px-3 py-3 text-left transition-colors",
                      active
                        ? "border-primary/35 bg-primary/6"
                        : "border-border bg-background hover:bg-muted/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{pack.label}</span>
                      <Badge variant={active ? "default" : "outline"}>
                        {pack.taskIds.length} 任务
                      </Badge>
                    </div>
                    <p className="text-sm leading-6 text-muted-foreground">
                      {pack.description}
                    </p>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ListChecks className="size-4 text-primary" aria-hidden="true" />
                任务选择
              </CardTitle>
              <CardDescription>
                当前任务库覆盖多轮规划、客服、需求澄清、分析和推荐场景。
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                {availableTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(tag)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      selectedTag === tag
                        ? "border-primary/40 bg-primary/8 text-primary"
                        : "border-border bg-background text-muted-foreground hover:bg-muted/40",
                    )}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <div className="text-xs text-muted-foreground">
                当前显示 {visibleTasks.length} 个任务
              </div>
              {visibleTasks.map((task) => {
                const isSelected = selectedTaskIds.includes(task.id);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() =>
                      setSelectedTaskIds((current) =>
                        current.includes(task.id)
                          ? current.filter((value) => value !== task.id)
                          : [...current, task.id],
                      )
                    }
                    className={cn(
                      "grid gap-2 rounded-lg border px-3 py-3 text-left transition-colors",
                      isSelected
                        ? "border-primary/35 bg-primary/6"
                        : "border-border bg-background hover:bg-muted/40",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-medium">
                          {formatTaskTitle(task.id, task.title)}
                        </div>
                        <div className="mt-1 text-sm leading-6 text-muted-foreground">
                          {task.userGoal}
                        </div>
                      </div>
                      <Badge
                        variant={isSelected ? "default" : "outline"}
                        className="capitalize"
                      >
                        {formatDifficulty(task.difficulty)}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Badge variant="secondary" className="capitalize">
                        {formatCategory(task.category)}
                      </Badge>
                      <Badge variant="outline">{task.followUpTurns.length + 1} 轮</Badge>
                      <Badge variant="outline">{task.suggestedTools.length} 工具</Badge>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" aria-hidden="true" />
                运行模式
              </CardTitle>
              <CardDescription>选择本次要对比的工作流。</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {modeCards.map((mode) => {
                const isSelected = selectedModes.includes(mode.value);
                return (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() =>
                      setSelectedModes((current) =>
                        current.includes(mode.value)
                          ? current.filter((value) => value !== mode.value)
                          : [...current, mode.value],
                      )
                    }
                    className={cn(
                      "grid gap-2 rounded-lg border px-3 py-3 text-left transition-colors",
                      isSelected
                        ? "border-primary/35 bg-primary/6"
                        : "border-border bg-background hover:bg-muted/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{mode.title}</span>
                      <Badge variant={isSelected ? "default" : "outline"}>
                        {isSelected ? "已纳入" : "关闭"}
                      </Badge>
                    </div>
                    <p className="text-sm leading-6 text-muted-foreground">
                      {mode.description}
                    </p>
                  </button>
                );
              })}

              <div className="rounded-lg border border-border bg-muted/30 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">本次批量运行</div>
                    <p className="text-sm text-muted-foreground">
                      {selectedTaskIds.length} 个任务 × {selectedModes.length} 种模式
                    </p>
                  </div>
                  <div className="flex size-10 items-center justify-center rounded-lg border border-primary/15 bg-primary/8 text-primary">
                    <FlaskConical className="size-4" aria-hidden="true" />
                  </div>
                </div>

                <div className="mt-4 flex items-start gap-3 rounded-lg border border-border bg-background/80 px-3 py-3">
                  <input
                    id="use-llm-judge"
                    type="checkbox"
                    checked={activeProvider === "lab_sim" ? false : useLlmJudge}
                    onChange={(event) => setUseLlmJudge(event.target.checked)}
                    disabled={activeProvider === "lab_sim"}
                    className="mt-1 size-4 rounded border-input"
                  />
                  <div className="grid gap-1">
                    <Label htmlFor="use-llm-judge" className="text-sm font-medium">
                      启用 LLM Judge
                    </Label>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {activeProvider === "lab_sim"
                        ? "Lab Sim 下固定使用启发式评分。切换到远程 provider 后才能额外启用模型裁判。"
                        : "可额外使用模型裁判补充评分；如果 judge 不可用，会自动回退到启发式评分。"}
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid gap-4 rounded-lg border border-border bg-background/80 px-3 py-3 md:grid-cols-2">
                  <div className="grid gap-2 md:col-span-2">
                    <Label htmlFor="benchmark-baseline-model">Baseline 模型</Label>
                    <Select
                      value={modelFormState.baseline}
                      onValueChange={(value) =>
                        setModelFormState((current) => ({ ...current, baseline: value }))
                      }
                    >
                      <SelectTrigger id="benchmark-baseline-model" className="w-full">
                        <SelectValue placeholder="选择 baseline 模型" />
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

                  <div className="grid gap-2">
                    <Label htmlFor="benchmark-draft-model">Spec 草稿模型</Label>
                    <Select
                      value={modelFormState.draft}
                      onValueChange={(value) =>
                        setModelFormState((current) => ({ ...current, draft: value }))
                      }
                    >
                      <SelectTrigger id="benchmark-draft-model" className="w-full">
                        <SelectValue placeholder="选择草稿模型" />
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

                  <div className="grid gap-2">
                    <Label htmlFor="benchmark-verifier-model">Spec 校验模型</Label>
                    <Select
                      value={modelFormState.verifier}
                      onValueChange={(value) =>
                        setModelFormState((current) => ({ ...current, verifier: value }))
                      }
                    >
                      <SelectTrigger id="benchmark-verifier-model" className="w-full">
                        <SelectValue placeholder="选择校验模型" />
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

                  <div className="grid gap-2 md:col-span-2">
                    <Label htmlFor="benchmark-judge-model">Judge 模型</Label>
                    <Select
                      value={modelFormState.judge}
                      onValueChange={(value) =>
                        setModelFormState((current) => ({ ...current, judge: value }))
                      }
                    >
                      <SelectTrigger id="benchmark-judge-model" className="w-full">
                        <SelectValue placeholder="选择 judge 模型" />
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

                <Button
                  className="mt-4 w-full"
                  size="lg"
                  disabled={
                    isSubmitting ||
                    !isReady ||
                    selectedTaskIds.length === 0 ||
                    selectedModes.length === 0
                  }
                  onClick={handleRunBenchmark}
                >
                  {isSubmitting ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      正在运行
                    </>
                  ) : !isReady ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      正在读取配置
                    </>
                  ) : (
                    <>
                      <Gauge className="size-4" aria-hidden="true" />
                      开始批量测试
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </aside>

        <div className="grid gap-5">
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
            <MetricCard
              icon={CheckCircle2}
              label="平均成功分"
              value={summaryStats.averageSuccess}
              hint="任务成功评分"
            />
            <MetricCard
              icon={Timer}
              label="平均端到端时延"
              value={summaryStats.averageLatency}
              hint="按单次运行计算"
            />
            <MetricCard
              icon={CircleDollarSign}
              label="平均成本"
              value={summaryStats.averageCost}
              hint="估算值"
            />
            <MetricCard
              icon={ShieldCheck}
              label="草稿接受率"
              value={summaryStats.draftAcceptance}
              hint="仅 Spec Workflow"
            />
            <MetricCard
              icon={Layers}
              label="平均压缩率"
              value={summaryStats.averageCompression}
              hint="越低代表压缩越强"
            />
            <MetricCard
              icon={GitBranch}
              label="平均升级率"
              value={summaryStats.averageEscalation}
              hint="越低代表 verifier 介入越少"
            />
          </section>

          <Card className="bg-card/85 shadow-sm">
            <CardHeader>
              <CardTitle>汇总结果</CardTitle>
              <CardDescription>
                按模式查看质量、时延、成本与多轮特征指标。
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
                  <div className="font-medium">本次模型组合</div>
                  <div className="text-muted-foreground">
                    Baseline: <span className="font-mono">{result.modelProfile.baseline}</span>
                  </div>
                  <div className="text-muted-foreground">
                    Spec Workflow: <span className="font-mono">{result.modelProfile.draft}</span>{" "}
                    → <span className="font-mono">{result.modelProfile.verifier}</span>
                  </div>
                  {headToHead ? (
                    <div className="rounded-lg border border-primary/15 bg-background px-3 py-3 text-foreground">
                      {headToHead}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {isSubmitting && !result ? <AggregateLoading /> : null}

              {!isSubmitting && !result ? (
                <div className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-sm leading-6 text-muted-foreground">
                  先从 2 到 3 个任务开始，观察不同模式在真实多轮任务上的表现差异。
                </div>
              ) : null}

              {result ? (
                <div className="grid gap-4 md:grid-cols-2">
                  {result.aggregates.map((aggregate) => (
                    <Card key={aggregate.mode} size="sm" className="bg-muted/20">
                      <CardHeader>
                        <CardTitle className="text-sm">
                          {aggregate.mode === "baseline" ? "单代理" : "Spec Workflow"}
                        </CardTitle>
                        <CardDescription>{aggregate.runCount} 次运行</CardDescription>
                      </CardHeader>
                      <CardContent className="grid gap-3 text-sm">
                        <AggregateRow
                          label="任务成功分"
                          value={formatPercent(aggregate.averageTaskSuccessScore)}
                        />
                        <AggregateRow
                          label="推理质量"
                          value={formatPercent(aggregate.averageReasoningQualityScore)}
                        />
                        <AggregateRow
                          label="约束满足"
                          value={formatPercent(aggregate.averageConstraintSatisfactionScore)}
                        />
                        <AggregateRow
                          label="工具评分"
                          value={formatPercent(aggregate.averageToolUseScore)}
                        />
                        <AggregateRow
                          label="端到端时延"
                          value={formatMs(aggregate.averageLatencyMs)}
                        />
                        <AggregateRow
                          label="每轮时延"
                          value={formatMs(aggregate.averageTurnLatencyMs)}
                        />
                        <AggregateRow
                          label="每轮 Tokens"
                          value={`${aggregate.averageTurnTokens}`}
                        />
                        <AggregateRow
                          label="压缩率"
                          value={
                            aggregate.averageCompressionRatio == null
                              ? "-"
                              : formatPercent(aggregate.averageCompressionRatio)
                          }
                        />
                        <AggregateRow
                          label="升级率"
                          value={
                            aggregate.verifierEscalationRate == null
                              ? "-"
                              : formatPercent(aggregate.verifierEscalationRate)
                          }
                        />
                        <AggregateRow
                          label="草稿接受率"
                          value={
                            aggregate.draftAcceptanceRate == null
                              ? "-"
                              : formatPercent(aggregate.draftAcceptanceRate)
                          }
                        />
                        <AggregateRow
                          label="平均置信度"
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
              <CardTitle>单项结果</CardTitle>
              <CardDescription>
                每条运行都保留了多轮指标，可直接跳转到详情页查看逐轮 trace。
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {isSubmitting && !result ? <ResultsLoading /> : null}

              {result ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>任务</TableHead>
                      <TableHead>模式</TableHead>
                      <TableHead>成功分</TableHead>
                      <TableHead>推理</TableHead>
                      <TableHead>约束</TableHead>
                      <TableHead>工具</TableHead>
                      <TableHead>轮次</TableHead>
                      <TableHead>总时延</TableHead>
                      <TableHead>每轮时延</TableHead>
                      <TableHead>压缩率</TableHead>
                      <TableHead>升级率</TableHead>
                      <TableHead>详情</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.results.map((row) => (
                      <TableRow key={row.runId}>
                        <TableCell className="min-w-80">
                          <div className="font-medium">
                            {formatTaskTitle(row.taskId, row.taskTitle)}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <Badge variant="outline" className="capitalize">
                              {formatCategory(row.category)}
                            </Badge>
                            <Badge variant="secondary" className="capitalize">
                              {formatDifficulty(row.difficulty)}
                            </Badge>
                          </div>
                          {row.verifierReason ? (
                            <div className="mt-2 text-xs leading-5 text-muted-foreground">
                              {row.verifierReason}
                            </div>
                          ) : null}
                          {row.metrics.evaluationExplanation ? (
                            <div className="mt-2 text-xs leading-5 text-muted-foreground">
                              <Badge variant="outline" className="mb-1 mr-2 capitalize">
                                {row.metrics.evaluationMethod.replaceAll("_", " ")}
                              </Badge>
                              {row.metrics.evaluationExplanation}
                            </div>
                          ) : null}
                          {row.error ? (
                            <div className="mt-2 rounded-md border border-destructive/20 bg-destructive/5 px-2.5 py-2 text-xs leading-5 text-destructive">
                              {row.error}
                            </div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {row.mode === "baseline" ? "单代理" : "Spec Workflow"}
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
                                打开
                                <ArrowRight className="size-4" aria-hidden="true" />
                              </Link>
                            </Button>
                          ) : (
                            <span className="text-sm text-muted-foreground">未保存</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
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
    result.results.reduce((sum, row) => sum + row.metrics.latencyMs, 0) /
    result.results.length;
  const averageCost =
    result.results.reduce((sum, row) => sum + row.metrics.estimatedCostUsd, 0) /
    result.results.length;
  const draftRates = result.results
    .map((row) => row.metrics.draftAcceptanceRate)
    .filter((value): value is number => value !== null);
  const compressionRatios = result.results
    .map((row) => row.metrics.averageCompressionRatio)
    .filter((value): value is number => value !== null);
  const escalationRates = result.results
    .map((row) => row.metrics.verifierEscalationRate)
    .filter((value): value is number => value !== null);

  return {
    averageSuccess: formatPercent(averageSuccess),
    averageLatency: formatMs(Math.round(averageLatency)),
    averageCost: compactCurrency.format(averageCost),
    draftAcceptance:
      draftRates.length === 0 ? "-" : formatPercent(average(draftRates)),
    averageCompression:
      compressionRatios.length === 0
        ? "-"
        : formatPercent(average(compressionRatios)),
    averageEscalation:
      escalationRates.length === 0 ? "-" : formatPercent(average(escalationRates)),
  };
}

function buildHeadToHeadSummary(result: BenchmarkRunResponse | null) {
  if (!result) {
    return null;
  }

  const baseline = result.aggregates.find((aggregate) => aggregate.mode === "baseline");
  const spec = result.aggregates.find(
    (aggregate) => aggregate.mode === "draft_verifier",
  );

  if (!baseline || !spec) {
    return null;
  }

  const latencyDelta = relativeDelta(
    baseline.averageLatencyMs,
    spec.averageLatencyMs,
  );
  const successDelta = relativeGain(
    baseline.averageTaskSuccessScore,
    spec.averageTaskSuccessScore,
  );

  const speedLine =
    latencyDelta == null
      ? "当前还没有足够的时延数据。"
      : latencyDelta > 0.03
        ? `Spec workflow 平均比 baseline 快 ${formatSignedDelta(latencyDelta)}。`
        : latencyDelta < -0.03
          ? `当前样本里尚未观察到加速，baseline 反而快 ${formatSignedDelta(latencyDelta)}。`
          : "当前样本里，两种模式的平均时延接近。";

  const qualityLine =
    successDelta == null
      ? "当前还没有足够的成功分数据。"
      : successDelta > 0.03
        ? `同时，Spec workflow 的成功分高 ${formatSignedDelta(successDelta)}。`
        : successDelta < -0.03
          ? `同时，Spec workflow 的成功分低 ${formatSignedDelta(successDelta)}。`
          : "同时，两种模式的成功分接近。";

  const compressionLine =
    spec.averageCompressionRatio == null
      ? "当前没有压缩率数据。"
      : `压缩率约 ${Math.round(spec.averageCompressionRatio * 100)}%，verifier 升级率约 ${
          spec.verifierEscalationRate == null
            ? "-"
            : `${Math.round(spec.verifierEscalationRate * 100)}%`
        }。`;

  return `${speedLine} ${qualityLine} ${compressionLine}`;
}

/*

  if (!result) {
    return null;
  }

  const baseline = result.aggregates.find(
    (aggregate) => aggregate.mode === "baseline",
  );
  const spec = result.aggregates.find(
    (aggregate) => aggregate.mode === "draft_verifier",
  );

  if (!baseline || !spec) {
    return {
      status: "FAIL",
      title: "验证不完整",
      message: "当前结果缺少 baseline 或 Spec Workflow 对照行，无法判断是否存在加速。",
      tone: "destructive",
    };
  }

  const failedRows = result.results.filter((row) => row.status !== "succeeded");
  if (failedRows.length > 0) {
    const sample = failedRows
      .slice(0, 2)
      .map((row) => `${row.taskId}/${row.mode}${row.error ? `: ${row.error}` : ""}`)
      .join("; ");

    return {
      status: "FAIL",
      title: "远端证据未成立",
      message: `至少有一条 benchmark 运行失败，因此当前不能宣称已证明加速。失败样例：${sample}`,
      tone: "destructive",
    };
  }

  const totalLatencyGain = baseline.averageLatencyMs - spec.averageLatencyMs;
  const perTurnLatencyGain = baseline.averageTurnLatencyMs - spec.averageTurnLatencyMs;
  const qualityDelta = spec.averageTaskSuccessScore - baseline.averageTaskSuccessScore;
  const hasCompression =
    spec.averageCompressionRatio != null && spec.averageCompressionRatio < 1;
  const hasEscalationSignal = spec.verifierEscalationRate != null;

  if (provider === "lab_sim") {
    if (totalLatencyGain > 0 && perTurnLatencyGain > 0 && hasCompression && hasEscalationSignal) {
      return {
        status: "PASS",
        title: "本地机制验证通过",
        message:
          "当前结果证明了多轮任务、working memory 压缩与 verifier 升级路径都已生效；但这仍属于 lab_sim 机制验证，不等同于真实 provider 已证明加速。",
        tone: "secondary",
      };
    }

    return {
      status: "FAIL",
      title: "本地机制验证未通过",
      message:
        "当前 lab_sim 结果没有同时满足更低时延与压缩/升级信号，说明 spec workflow 的本地机制证据仍不足。",
      tone: "destructive",
    };
  }

  if (totalLatencyGain > 0 && perTurnLatencyGain > 0 && qualityDelta >= -0.03) {
    return {
      status: "PASS",
      title: "真实 provider 证据成立",
      message:
        "当前远端结果显示 Spec Workflow 相比 baseline 更快，且没有明显成功分回退。这可以视为更强的真实工作流加速证据。",
      tone: "secondary",
    };
  }

  if (hasCompression || hasEscalationSignal) {
    return {
      status: "PARTIAL",
      title: "真实 provider 已运行但未证明显著加速",
      message:
        "当前结果已经走通了 draft/verifier 工作流，但还没有在真实 provider 上形成足够强的速度与质量优势，不能算最终证明。",
      tone: "default",
    };
  }

  return {
    status: "FAIL",
    title: "真实 provider 证据未成立",
    message:
      "当前远端对照没有显示出压缩、升级或时延优势，因此还不能说明 spec workflow 已经实现真实加速。",
    tone: "destructive",
  };
*/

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

function formatCategory(category: string) {
  const labels: Record<string, string> = {
    "travel-planning": "行程规划",
    "customer-support": "客服支持",
    "product-requirement-clarification": "需求澄清",
    "data-analysis": "数据分析",
    "coding-assistant": "代码协作",
    "meeting-summarization": "会议总结",
    "product-recommendation": "产品推荐",
    "budget-planning": "预算规划",
    "multi-constraint-decision-making": "多约束决策",
    "agent-self-correction": "Agent 自纠偏",
  };

  return labels[category] ?? category.replaceAll("-", " ");
}

function formatTaskTitle(taskId: string, fallback: string) {
  const labels: Record<string, string> = {
    "travel-japan-family-rail": "日本亲子铁路行程",
    "travel-pet-friendly-weekend": "宠物友好周末短途",
    "prd-self-service-returns": "自助退货需求澄清",
    "support-delay-refund-giftcard": "退款与礼品卡客服",
    "analysis-conversion-drop-new-channel": "新渠道转化下滑分析",
    "recommend-laptop-hybrid-work": "混合办公笔记本推荐",
  };

  return labels[taskId] ?? fallback;
}

function formatDifficulty(difficulty: BenchmarkTaskDefinition["difficulty"]) {
  const labels: Record<BenchmarkTaskDefinition["difficulty"], string> = {
    easy: "简单",
    medium: "中等",
    hard: "困难",
  };

  return labels[difficulty];
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function formatMs(value: number) {
  return `${value.toLocaleString("zh-CN")} ms`;
}

function average(values: number[]) {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
