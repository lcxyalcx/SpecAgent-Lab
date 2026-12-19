import Link from "next/link";
import { translate, type Locale } from "@/lib/locale";
import { getLocale } from "@/lib/locale-server";
import { formatCategory } from "@/lib/benchmark/task-categories";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  FileJson,
  GitBranch,
  Layers,
  Lightbulb,
  MessageSquare,
  RotateCcw,
  Timer,
  TriangleAlert,
  Wrench,
} from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { QualityCheck } from "@/components/benchmark/quality-check";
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
import { Separator } from "@/components/ui/separator";
import { formatDatabaseError, getPrisma, withDatabaseTimeout } from "@/lib/db";
import { isDatabaseConfigured } from "@/lib/env";
import { getFileRunById, toRunDetailRow } from "@/lib/persistence/file-store";
import { buildStorageInfo } from "@/lib/persistence/state";
import {
  buildRunDetailViewModel,
  formatDecision,
  formatFallback,
  formatRunName,
  formatTurnRoute,
  buildTimelineSteps,
  type TurnTraceView,
  type TimelineStepKind,
} from "@/lib/runs/run-detail";
import { cn } from "@/lib/utils";

type RunDetailPageProps = {
  params: Promise<{ id: string }>;
};

function DemoRunFallback({ displayId, locale }: { displayId: string; locale: Locale }) {
  const t = translate(locale);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={t("Scenario tools", "工作流工具")}
        title={t("Run details preview", "运行详情预览")}
        description={t("Open a saved run to inspect its conversation, tool calls and scores.", "打开已保存的运行记录，查看对话、工具调用和得分。")}
      />
      <Card>
        <CardContent className="grid gap-3 pt-6 text-sm leading-6 text-muted-foreground">
          <p>
            {t("Start a run in ", "前往")}<Link className="underline" href="/playground">{t("Playground", "试用台")}</Link>
            {t(" or try several tasks in ", "运行一个任务，或前往")}<Link className="underline" href="/benchmark">{t("Batch tests", "批量测试")}</Link>{t(".", "对比多个任务。")}
          </p>
          <p className="text-xs">
            {t("Request ID", "请求 ID")} <span className="font-mono">{displayId}</span>
          </p>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/dashboard">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("Dashboard", "评测结果")}
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/benchmark">{t("Batch tests", "批量测试")}</Link>
        </Button>
      </div>
    </div>
  );
}

export async function generateMetadata({
  params,
}: RunDetailPageProps): Promise<Metadata> {
  const locale = await getLocale();
  const t = translate(locale);
  const { id } = await params;
  const displayId = decodeURIComponent(id);

  if (displayId === "demo-run") {
    return { title: t("Run preview · SpecAgent Lab", "运行预览 · SpecAgent Lab") };
  }

  if (!isDatabaseConfigured()) {
    const fileRun = await getFileRunById(displayId);
    if (fileRun) {
      return { title: `${formatRunName(fileRun.name, locale)} · SpecAgent Lab` };
    }

    return { title: t("Run details · SpecAgent Lab", "运行详情 · SpecAgent Lab") };
  }

  try {
    const run = await withDatabaseTimeout(
      getPrisma().run.findUnique({
        where: { id: displayId },
        select: { name: true },
      }),
    );

    if (run) {
      return { title: `${formatRunName(run.name, locale)} · SpecAgent Lab` };
    }
  } catch {
    // ignore
  }

  const fileRun = await getFileRunById(displayId);
  if (fileRun) {
    return { title: `${formatRunName(fileRun.name, locale)} · SpecAgent Lab` };
  }

  return { title: t(`Run ${displayId.slice(0, 8)} · SpecAgent Lab`, `运行 ${displayId.slice(0, 8)} · SpecAgent Lab`) };
}

export default async function RunDetailPage({ params }: RunDetailPageProps) {
  const locale = await getLocale();
  const t = translate(locale);
  const { id } = await params;
  const displayId = decodeURIComponent(id);

  if (displayId === "demo-run") {
    return <DemoRunFallback displayId={displayId} locale={locale} />;
  }

  let run = null;
  let loadError: string | null = null;
  let runSource: "database" | "file" | null = null;
  const databaseConfigured = isDatabaseConfigured();

  if (databaseConfigured) {
    try {
      run = await withDatabaseTimeout(
        getPrisma().run.findUnique({
          where: { id: displayId },
          include: {
            agentConfig: true,
            benchmarkTask: true,
            toolCalls: { orderBy: { sequence: "asc" } },
          },
        }),
      );

      if (run) {
        runSource = "database";
      }
    } catch (error) {
      loadError = formatDatabaseError(error, locale);
    }
  }

  if (!run) {
    const fileRun = await getFileRunById(displayId);
    if (fileRun) {
      run = toRunDetailRow(fileRun);
      runSource = "file";
    }
  }

  if (!run && !databaseConfigured) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow={t("Scenario tools", "工作流工具")}
          title={t("No saved run found", "未找到运行记录")}
          description={t("The database is not configured, and there is no local file for this run.", "尚未配置数据库，本地也没有这次运行的文件。")}
        />
        <Card>
          <CardContent className="grid gap-3 pt-6 text-sm leading-6 text-muted-foreground">
            <p>
              {t("You can save runs to local files without configuring DATABASE_URL.", "无需配置 DATABASE_URL 也可以将运行结果保存到本地文件。")}
            </p>
            <p className="text-xs">
              {t("Request ID", "请求 ID")} <span className="font-mono">{displayId}</span>
            </p>
          </CardContent>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/dashboard">
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t("Dashboard", "评测结果")}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/benchmark">{t("Batch tests", "批量测试")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (loadError && !run) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow={t("Scenario tools", "工作流工具")}
          title={t("Database unavailable", "数据库不可用")}
          description={t("Could not read this run from the configured database or find a local copy.", "无法从数据库读取此次记录，也未找到本地副本。")}
        />
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {loadError}
          </CardContent>
        </Card>
        <Button asChild variant="outline">
          <Link href="/benchmark">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("Back to batch tests", "返回批量测试")}
          </Link>
        </Button>
      </div>
    );
  }

  if (!run) {
    notFound();
  }

  const vm = buildRunDetailViewModel(run, locale);
  const timeline = buildTimelineSteps(vm, locale);
  const finalTrace = vm.turnTraces.find(trace => trace.turnNumber === vm.turnCount);
  const simulation = vm.benchmarkMeta.provider === "lab_sim";
  const statusVariant =
    run.status === "SUCCEEDED"
      ? "secondary"
      : run.status === "FAILED"
        ? "destructive"
        : "outline";

  return (
    <div className="flex min-w-0 flex-col gap-6 [overflow-wrap:anywhere]">
      <PageHeader
        eyebrow={t("Scenario tools", "工作流工具")}
        title={vm.benchmarkMeta.taskTitle || vm.name}
        description={simulation
          ? t("Lab Sim replay. Latency, token usage and costs are estimates.", "Lab Sim 本地模拟回放。耗时、Token 用量与费用均为估算值。")
          : t("Review the conversation, tool calls and scoring evidence.", "查看对话、工具调用和评分依据。")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={vm.dashboardHref}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                {vm.benchmarkMeta.benchmarkId && vm.benchmarkMeta.provider ? t("Back to batch", "返回本批次结果") : t("Dashboard", "评测结果")}
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href={vm.rerunHref ?? "/benchmark"}>
                {vm.rerunHref && <RotateCcw className="size-4" aria-hidden="true" />}
                {vm.rerunHref ? t("Retest this task", "复测此题") : t("Batch tests", "批量测试")}
              </Link>
            </Button>
            <Badge variant={statusVariant} className="rounded-md">
              {formatRunStatus(run.status, locale)}
            </Badge>
            <Badge variant="outline" className="rounded-md">
              {vm.modeLabel}
            </Badge>
            {vm.benchmarkMeta.locale && (
              <Badge variant="outline">
                {vm.benchmarkMeta.locale === "zh" ? t("Chinese task", "中文任务") : t("English task", "英文任务")}
              </Badge>
            )}
            {vm.evaluationMethod && (
              <a href="#scores" className="text-sm text-primary underline underline-offset-4">
                {formatEvaluationMethod(vm.evaluationMethod, locale)}
                {vm.evaluationFallback && t(" · Judge fallback", " · 裁判回退")}
              </a>
            )}
            {vm.rerunHref && vm.benchmarkMeta.locale && vm.benchmarkMeta.locale !== locale && (
              <p className="w-full text-sm text-muted-foreground">
                {t("Retesting uses the current language. Switch to Chinese to repeat the original task.", "复测使用当前界面语言。切换至英文可复测原语言的任务。")}
              </p>
            )}
            {vm.rerunHref && vm.routingPolicy === "difficulty" && (
              <p className="w-full text-sm text-muted-foreground">
                {vm.capabilityRouting ? t("Retesting selects the task only. Choose a live provider and Capability routing.",
                  "复测只带入题号。请配置真实模型服务并选择「胜任判断与双模型质检」。") :
                vm.qualityGate ? t("Retesting selects the task only. Choose a live provider and Quality-gated routing.",
                  "复测只带入题号。请配置真实模型服务并选择「质检动态路由」。") : t("Retesting selects the task only. Configure a live provider and enable difficulty routing.",
                  "复测只带入题号。请配置真实模型服务并勾选按难度路由。")}
              </p>
            )}
          </div>
        }
      />

      {vm.turnTraces.length > 0 && (
        <nav id="turns" aria-label={t("Jump to a turn", "跳至指定轮次")} className="grid scroll-mt-24 gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-heading text-lg font-medium">{t("Conversation replay", "逐轮回放")}</h2>
            <span className="text-xs text-muted-foreground">
              {t("Select a turn to see the answer and tool evidence.", "选择轮次查看回答与工具证据。")}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {vm.turnTraces.map(trace => (
              <a
                key={trace.turnNumber}
                href={`#turn-${trace.turnNumber}`}
                className={cn(
                  "grid gap-1 rounded-lg border bg-card px-3 py-2 text-sm transition-colors hover:border-primary focus-visible:outline-primary",
                  trace.status === "failed" || trace.toolErrorCount > 0 || !!trace.qualityCheck?.finalReasons?.length
                    ? "border-destructive/50 bg-destructive/5"
                    : (trace.qualityCheck?.escalated || trace.fallbacks.length > 0) && "border-primary/60 bg-primary/5",
                )}
              >
                <span className="flex flex-wrap items-center justify-between gap-1">
                  <strong>{t(`Turn ${trace.turnNumber}`, `第 ${trace.turnNumber} 轮`)}</strong>
                  <span className="text-xs tabular-nums text-muted-foreground">{formatDuration(trace.latencyMs)}</span>
                </span>
                <span className="text-xs">
                  {vm.workflowMode === "draft_verifier" ? formatTurnRoute(trace, locale) : formatTurnStatus(trace, locale)}
                  {!!trace.qualityCheck?.finalReasons?.length && <strong className="block text-destructive">
                    {t("Final answer flagged", "最终回答仍有风险")}
                  </strong>}
                </span>
                {trace.toolErrorCount > 0 && <span className="text-xs text-destructive">{t("Tool error", "工具报错")}</span>}
                {trace.fallbacks.length > 0 && <span className="text-xs text-primary">{t("Fallback", "发生回退")}</span>}
              </a>
            ))}
          </div>
        </nav>
      )}

      {vm.workflowFallbacks.length > 0 && (
        <p className="text-sm text-primary">
          {t("Workflow fallbacks", "工作流回退")} · {vm.workflowFallbacks.map(code => formatFallback(code, locale)).join(" · ")}
        </p>
      )}

      {runSource === "file" ? (
        <Alert>
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>
            {loadError
              ? t("Database offline. Showing a saved file.", "数据库离线，当前显示已保存的文件。")
              : t("Loaded from a saved file", "已从保存的文件中读取")}
          </AlertTitle>
          <AlertDescription>
            {buildStorageInfo("file", undefined, locale).message} {loadError}
          </AlertDescription>
        </Alert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          icon={Timer}
          label={t("Total latency", "总耗时")}
          value={vm.latencyMs != null ? formatDuration(vm.latencyMs) : "-"}
        />
        <MetricTile
          icon={CircleDollarSign}
          label={t("Estimated cost", "预估费用")}
          value={vm.costUsd != null ? `$${vm.costUsd.toFixed(4)}` : "-"}
        />
        <MetricTile
          icon={CheckCircle2}
          label={t("Task score", "任务得分")}
          value={vm.judgeControlsFailed ? t("Needs review", "待复核")
            : vm.taskSuccessScore != null ? `${Math.round(vm.taskSuccessScore * 100)}%` : "-"}
        />
        <MetricTile
          icon={Wrench}
          label={t("Tool errors", "工具调用失败")}
          value={
            vm.toolCallCount > 0
              ? `${vm.toolErrorCount}/${vm.toolCallCount} (${Math.round((vm.toolErrorRate ?? 0) * 100)}%)`
              : t("No calls", "无调用")
          }
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricTile icon={Clock3} label={t("Turns", "对话轮数")} value={`${vm.turnCount}`} />
        <MetricTile
          icon={Timer}
          label={t("Latency per turn", "每轮耗时")}
          value={vm.averageTurnLatencyMs != null ? formatDuration(vm.averageTurnLatencyMs) : "-"}
        />
        <MetricTile
          icon={Brain}
          label={t("Tokens per turn", "每轮 token 数")}
          value={vm.averageTurnTokens != null ? `${vm.averageTurnTokens}` : "-"}
        />
        <MetricTile
          icon={Layers}
          label={t("Context retained", "上下文保留比例")}
          value={
            vm.averageCompressionRatio != null
              ? `${Math.round(vm.averageCompressionRatio * 100)}%`
              : "-"
          }
        />
        <MetricTile
          icon={GitBranch}
          label={vm.routingSummary ? t("Large model involvement", "大模型介入率") : t("Sent for review", "送审率")}
          value={
            vm.verifierEscalationRate != null
              ? `${Math.round(vm.verifierEscalationRate * 100)}%`
              : "-"
          }
        />
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <Card className="bg-card/85 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <GitBranch className="size-4 text-primary" aria-hidden="true" />
              {t("Run settings", "运行设置")}
            </CardTitle>
            <CardDescription>{t("Models and task details for this run.", "本次运行使用的模型和任务信息。")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <InfoRow label={t("Mode", "运行模式")} value={vm.modeLabel} />
            {vm.routerVersion && <InfoRow label={t("Router version", "路由版本")} value={vm.routerVersion} />}
            {vm.routingSummary && (
              <InfoRow label={t("Routes", "逐轮路由")} value={vm.capabilityRouting ? t(
                `Small model directly · ${vm.routingSummary.counts.small} / Large model directly · ${vm.routingSummary.counts.large}`,
                `小模型直答 ${vm.routingSummary.counts.small} 轮 · 大模型直答 ${vm.routingSummary.counts.large} 轮`,
              ) : t(
                `Small model directly · ${vm.routingSummary.counts.small} / Large model directly · ${vm.routingSummary.counts.large} / Second pass · ${vm.routingSummary.counts.review}`,
                `小模型直答 ${vm.routingSummary.counts.small} 轮 · 大模型直答 ${vm.routingSummary.counts.large} 轮 · 二次校验 ${vm.routingSummary.counts.review} 轮`
              )} />
            )}
            {vm.routingSummary && vm.qualityGate && (
              <InfoRow label={t("Large-model retries", "质检后大模型重答")} value={String(vm.routingSummary.counts.rescue)} />
            )}
            {vm.benchmarkMeta.provider && (
              <InfoRow label={t("Provider", "服务商")} value={simulation ? "Lab Sim" : vm.benchmarkMeta.provider} />
            )}
            <InfoRow label={t("Models", "模型")} value={vm.modelsLabel} />
            <InfoRow label={t("Agent name", "智能体名称")} value={run.agentConfig.name} />
            {vm.benchmarkMeta.benchmarkId ? (
              <InfoRow label={t("Batch", "批次")} value={vm.benchmarkMeta.benchmarkId} />
            ) : null}
            {vm.benchmarkMeta.taskTitle ? (
              <InfoRow label={t("Task", "任务")} value={vm.benchmarkMeta.taskTitle} />
            ) : null}
            {vm.benchmarkMeta.category ? (
              <InfoRow label={t("Category", "分类")} value={formatCategory(String(vm.benchmarkMeta.category), locale)} />
            ) : null}
            {vm.benchmarkMeta.difficulty != null ? (
              <InfoRow label={t("Difficulty", "难度")} value={String(vm.benchmarkMeta.difficulty)} />
            ) : null}
          </CardContent>
        </Card>

        <Card id="scores" className="scroll-mt-24 bg-card/85 shadow-sm target:ring-2 target:ring-primary">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Brain className="size-4 text-primary" aria-hidden="true" />
              {t("Scores", "评分")}
            </CardTitle>
            <CardDescription>{vm.judgeControlsFailed
              ? t("The judge failed a control. Scores are hidden. The raw assessment below may contain errors.",
                "裁判未通过对照题，已隐藏分数。以下原始评语可能有误，请复核回答。")
              : vm.evaluationMethod === "heuristic"
              ? t("Rules measure keyword coverage, answer structure and tool errors.", "规则评分参考关键词覆盖、回答结构与工具错误。")
              : t("Scores for the full conversation.", "对整段对话的评分。")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid grid-cols-3 gap-2">
              <MiniScore label={t("Reasoning", "推理")} value={vm.reasoningQualityScore} />
              <MiniScore label={t("Constraints", "约束满足")} value={vm.constraintSatisfactionScore} />
              <MiniScore label={t("Tools", "工具使用")} value={vm.toolUseScore} />
            </div>
            {vm.evaluationMethod && <InfoRow label={t("Scored by", "实际评分方式")} value={formatEvaluationMethod(vm.evaluationMethod, locale)} />}
            {vm.judgeModel && <InfoRow label={t("Configured judge", "配置的裁判模型")} value={vm.judgeModel} />}
            {vm.evaluationFallback && (
              <p className="rounded-md bg-primary/10 px-3 py-2 text-sm text-primary">
                {t("Judge fallback", "裁判回退")} · {formatFallback(vm.evaluationFallback, locale)}
              </p>
            )}
            {vm.evaluationExplanation ? (
              <p className="rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6 text-muted-foreground">
                {vm.evaluationExplanation}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t("No evaluation notes.", "暂无评分说明。")}</p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <Card className="bg-card/85 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="size-4 text-primary" aria-hidden="true" />
              {t("Input", "输入")}
            </CardTitle>
            <CardDescription>{t("Prompts and the original request.", "提示词和原始请求。")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {vm.userPrompt ? (
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("User prompt", "用户提示词")}
                </div>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                  {vm.userPrompt}
                </pre>
              </div>
            ) : null}
            {vm.systemPrompt ? (
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("System prompt", "系统提示词")}
                </div>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
                  {vm.systemPrompt}
                </pre>
              </div>
            ) : null}
            <details className="group rounded-lg border border-border bg-muted/20">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                <FileJson className="size-4 text-muted-foreground" aria-hidden="true" />
                {t("Raw input JSON", "原始输入 JSON")}
              </summary>
              <pre className="max-h-72 overflow-auto border-t border-border p-3 text-xs leading-relaxed">
                {safeStringify(vm.rawInput)}
              </pre>
            </details>
          </CardContent>
        </Card>

        <Card className="bg-card/85 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="size-4 text-primary" aria-hidden="true" />
              {t("Response", "回答")}
            </CardTitle>
            <CardDescription>{t("Final answer and saved output.", "最终回答和保存的输出内容。")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {vm.finalAnswer ? (
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                {vm.finalAnswer}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">{t("No final answer recorded.", "未记录最终回答。")}</p>
            )}
            {vm.errorMessage ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {vm.errorMessage}
              </p>
            ) : null}
            <details className="group rounded-lg border border-border bg-muted/20">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                <FileJson className="size-4 text-muted-foreground" aria-hidden="true" />
                {t("Raw output JSON", "原始输出 JSON")}
              </summary>
              <pre className="max-h-72 overflow-auto border-t border-border p-3 text-xs leading-relaxed">
                {safeStringify(vm.rawOutput)}
              </pre>
            </details>
          </CardContent>
        </Card>
      </section>

      {vm.draftVerifier ? (
        <Card className="border-primary/20 bg-primary/[0.03] shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">{t("Final turn draft", "末轮草稿")}</CardTitle>
            <CardDescription>{vm.routingSummary
              ? t("This draft and review cover the final turn only.", "草稿和校验记录仅对应最后一轮。")
              : t("The saved draft and decision cover the last turn. The acceptance rate covers the full conversation.", "草稿和处理方式对应最后一轮，采纳率按整段对话计算。")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-2">
            <div className="grid gap-2 text-sm">
              <InfoRow
                label={t("Draft handling", "草稿处理")}
                value={finalTrace ? formatTurnRoute(finalTrace, locale) : formatDecision(vm.draftVerifier.verifierDecision, locale)}
              />
              <InfoRow
                label={t("Draft accepted", "采纳草稿")}
                value={
                  vm.draftVerifier.draftAccepted === null
                    ? t("Unknown", "未知")
                    : vm.draftVerifier.draftAccepted
                      ? t("Yes", "是")
                      : t("No", "否")
                }
              />
              {vm.summaryHints.draftAcceptanceRate != null ? (
                <InfoRow
                  label={t("Overall acceptance", "全程采纳率")}
                  value={`${Math.round(vm.summaryHints.draftAcceptanceRate * 100)}%`}
                />
              ) : null}
              <InfoRow
                label={t("Confidence", "置信度")}
                value={`${Math.round(vm.draftVerifier.confidenceScore * 100)}%`}
              />
            </div>
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t("Decision notes", "处理说明")}
              </div>
              <p className="mt-2 rounded-lg border border-border bg-background p-3 text-sm leading-6">
                {vm.draftVerifier.verifierReason}
              </p>
            </div>
            {vm.draftVerifier.draftAnswer.trim() ? (
              <div className="lg:col-span-2">
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {t("Original draft", "原始草稿")}
                </div>
                <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                  {vm.draftVerifier.draftAnswer}
                </pre>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {vm.workingMemory ? (
        <Card className="bg-card/85 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">{t("Working Memory", "工作记忆")}</CardTitle>
            <CardDescription>{t("Context retained between turns.", "各轮之间保留的上下文。")}</CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
              {vm.workingMemory}
            </pre>
          </CardContent>
        </Card>
      ) : null}

      <Card className="bg-card/85 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock3 className="size-4 text-primary" aria-hidden="true" />
            {t("Timeline", "时间线")}
          </CardTitle>
          <CardDescription>{t("Follow the run from prompt to answer.", "从输入提示词到生成回答的完整过程。")}</CardDescription>
        </CardHeader>
        <CardContent>
          <details open={vm.turnTraces.length === 0}>
            <summary className="cursor-pointer text-sm font-medium text-primary">
              {t("Full transcript", "完整对话记录")}
            </summary>
            <div className="pt-4"><RunTimeline steps={timeline} /></div>
          </details>
        </CardContent>
      </Card>

      <Card className="bg-card/85 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="size-4 text-primary" aria-hidden="true" />
            {t("Turn history", "逐轮记录")}
          </CardTitle>
          <CardDescription>{t("Inspect each turn and its tool activity.", "查看各轮对话和工具调用情况。")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {vm.turnTraces.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("No turn history was saved.", "未保存逐轮记录。")}</p>
          ) : (
            vm.turnTraces.map((trace) => (
              <Card
                key={trace.turnNumber}
                id={`turn-${trace.turnNumber}`}
                tabIndex={-1}
                size="sm"
                className="scroll-mt-24 bg-muted/20 target:bg-primary/5 target:ring-2 target:ring-primary"
              >
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <a href={`#turn-${trace.turnNumber}`}>{t(`Turn ${trace.turnNumber}`, `第 ${trace.turnNumber} 轮`)}</a>
                    <a href="#turns" className="text-xs text-primary underline underline-offset-4">{t("All turns", "全部轮次")}</a>
                  </CardTitle>
                  <CardDescription>
                    {formatTurnStatus(trace, locale)} ·{" "}
                    {formatDuration(trace.latencyMs)} · {trace.totalTokens} tokens
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4">
                  <div className={cn("grid grid-cols-2 gap-2", vm.workflowMode === "draft_verifier" ? "md:grid-cols-4" : "md:grid-cols-3")}>
                    <MiniMetric label={t("Tool calls", "工具调用")} value={`${trace.toolCallCount}`} />
                    <MiniMetric label={t("Tool errors", "工具调用失败")} value={`${trace.toolErrorCount}`} />
                    <MiniMetric
                      label={t("Context retained", "上下文保留比例")}
                      value={
                        trace.context.compressionRatio != null
                          ? `${Math.round(trace.context.compressionRatio * 100)}%`
                          : "-"
                      }
                    />
                    {vm.workflowMode === "draft_verifier" && (
                      <MiniMetric label={vm.routingSummary ? t("Route", "本轮路由") : t("Draft handling", "草稿处理")} value={formatTurnRoute(trace, locale)} />
                    )}
                  </div>
                  {trace.routing?.reason && (
                    <p className="text-sm text-muted-foreground">
                      {t("Routing reason", "路由依据")} · {trace.routing.reason}
                    </p>
                  )}
                  {trace.qualityCheck && <QualityCheck check={trace.qualityCheck} locale={locale} />}
                  {trace.status === "succeeded" && !trace.qualityCheck?.escalated && (!vm.routingSummary || trace.routing?.route === "review") &&
                    trace.verifierEscalated && trace.verifierDecision &&
                    !trace.fallbacks.includes("review_rewrite") && (
                    <p className="text-sm text-muted-foreground">
                      {t("Verifier decision", "校验结论")} · {formatDecision(trace.verifierDecision, locale)}
                      {trace.confidenceScore != null && (
                        <span> · {t("Confidence", "置信度")} {Math.round(trace.confidenceScore * 100)}%</span>
                      )}
                    </p>
                  )}
                  {trace.fallbacks.length > 0 && (
                    <p className="text-sm text-primary">
                      {t("Fallback", "回退")} · {trace.fallbacks.map(code => formatFallback(code, locale)).join(" · ")}
                    </p>
                  )}

                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      {t("User prompt", "用户提示词")}
                    </div>
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                      {trace.userPrompt || t("(empty)", "（空）")}
                    </pre>
                  </div>

                  {trace.toolCallCount > 0 && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {t("Tool evidence", "工具证据")}
                      {vm.toolCalls.filter(call => call.turnNumber === trace.turnNumber).map(call => (
                        <a
                          key={call.id}
                          href={`#tool-${call.sequence}`}
                          className={cn("underline underline-offset-4", call.status === "SUCCEEDED" ? "text-primary" : "text-destructive")}
                        >
                          #{call.sequence} {call.toolName}
                          {call.rejectedCandidate && t(" (rejected candidate)", "（被替换的回答）")}
                        </a>
                      ))}
                      {!vm.toolCalls.some(call => call.turnNumber === trace.turnNumber) && (
                        <a href="#tools" className="text-primary underline underline-offset-4">
                          {t("No turn mapping saved · All calls", "未保存轮次关联 · 查看全部调用")}
                        </a>
                      )}
                    </div>
                  )}
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      {t("Assistant response", "助手回答")}
                    </div>
                    <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                      {trace.assistantResponse || t("(empty)", "（空）")}
                    </pre>
                  </div>

                  <details className="group rounded-lg border border-border bg-background">
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                      <FileJson className="size-4 text-muted-foreground" aria-hidden="true" />
                      {t("Context Snapshot", "上下文快照")}
                    </summary>
                    <pre className="max-h-64 overflow-auto border-t border-border p-3 text-xs leading-relaxed">
                      {safeStringify(trace.context)}
                    </pre>
                  </details>
                </CardContent>
              </Card>
            ))
          )}
        </CardContent>
      </Card>

      <Card id="tools" className="scroll-mt-24 bg-card/85 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wrench className="size-4 text-primary" aria-hidden="true" />
            {t("Tool calls", "工具调用")}
          </CardTitle>
          <CardDescription>{t("Status, latency and payload for each call.", "每次调用的状态、耗时和数据。")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {vm.toolCalls.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("No tool calls recorded.", "未记录工具调用。")}</p>
          ) : (
            vm.toolCalls.map((call) => (
              <details
                key={call.id}
                id={`tool-${call.sequence}`}
                className="scroll-mt-24 rounded-lg border border-border bg-background open:bg-muted/20 target:ring-2 target:ring-primary"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm font-medium">
                  <span>
                    {call.sequence}. {call.toolName}
                    {call.turnNumber != null && t(` · Turn ${call.turnNumber}`, ` · 第 ${call.turnNumber} 轮`)}
                  </span>
                  <div className="flex items-center gap-2">
                    {call.latencyMs != null ? (
                      <span className="text-xs font-normal text-muted-foreground">
                        {call.latencyMs} ms
                      </span>
                    ) : null}
                    <Badge variant={call.status === "SUCCEEDED" ? "secondary" : "destructive"}>
                      {formatRunStatus(call.status, locale)}
                    </Badge>
                  </div>
                </summary>
                <div className="grid gap-2 border-t border-border px-3 py-3 text-xs">
                  {call.turnNumber != null && (
                    <a href={`#turn-${call.turnNumber}`} className="text-primary underline underline-offset-4">
                      {t(`Back to turn ${call.turnNumber}`, `返回第 ${call.turnNumber} 轮`)}
                    </a>
                  )}
                  <div>
                    <span className="font-medium text-muted-foreground">{t("Input", "输入")}</span>
                    <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted/50 p-2">
                      {safeStringify(call.input)}
                    </pre>
                  </div>
                  <div>
                    <span className="font-medium text-muted-foreground">{t("Output", "输出")}</span>
                    <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted/50 p-2">
                      {safeStringify(call.output)}
                    </pre>
                  </div>
                  {call.error != null ? (
                    <div>
                      <span className="font-medium text-destructive">{t("Error", "错误")}</span>
                      <pre className="mt-1 max-h-32 overflow-auto rounded-md bg-destructive/5 p-2 text-destructive">
                        {safeStringify(call.error)}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </details>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="border-border shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lightbulb className="size-5 text-primary" aria-hidden="true" />
            {t("Findings", "结果解读")}
          </CardTitle>
          <CardDescription>
            {t("Highlights from this run’s status, scores and timing.", "根据本次运行的状态、评分和耗时汇总。")}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ul className="grid gap-3 text-sm leading-7 text-foreground">
            {vm.productInterpretation.map((paragraph, index) => (
              <li key={index} className="flex gap-3">
                <span
                  className="mt-2 size-1.5 shrink-0 rounded-full bg-primary"
                  aria-hidden="true"
                />
                <span>{paragraph}</span>
              </li>
            ))}
          </ul>
          <Separator />
          <p className="text-xs leading-5 text-muted-foreground">
            {t("Run ID", "运行 ID")} <span className="font-mono">{run.id}</span> ·{" "}
            {new Date(vm.createdAt).toLocaleString(t("en-US", "zh-CN"))}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function MetricTile({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Timer;
  label: string;
  value: string;
}) {
  return (
    <Card size="sm" className="bg-card/85 shadow-sm">
      <CardContent className="grid gap-2 pt-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
            {label}
          </span>
          <Icon className="size-4 text-primary" aria-hidden="true" />
        </div>
        <div className="text-xl font-semibold tracking-tight">{value}</div>
      </CardContent>
    </Card>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2 text-center">
      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-sm font-semibold">{value}</div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="max-w-[65%] text-right text-sm font-medium">{value}</span>
    </div>
  );
}

function MiniScore({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-lg border border-border bg-background px-2 py-2 text-center">
      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold">
        {value == null ? "-" : `${Math.round(value * 100)}%`}
      </div>
    </div>
  );
}

function RunTimeline({
  steps,
}: {
  steps: ReturnType<typeof buildTimelineSteps>;
}) {
  return (
    <ol className="relative ms-2 border-s border-border ps-6">
      {steps.map((step, index) => (
        <li key={`${step.kind}-${index}`} className="mb-10 last:mb-2">
          <span
            className={cn(
              "absolute -start-[5px] mt-1.5 size-2.5 rounded-full border-2 border-background ring-2",
              stepKindRing(step.kind),
            )}
            aria-hidden="true"
          />
          <div className="text-sm font-semibold">{step.title}</div>
          {step.meta ? (
            <div className="mt-0.5 text-xs text-muted-foreground">{step.meta}</div>
          ) : null}
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 text-sm leading-6">
            {step.body}
          </pre>
        </li>
      ))}
    </ol>
  );
}

function stepKindRing(kind: TimelineStepKind): string {
  switch (kind) {
    case "user":
      return "bg-chart-2 ring-chart-2/30";
    case "draft":
      return "bg-chart-3 ring-chart-3/30";
    case "tool":
      return "bg-chart-4 ring-chart-4/30";
    case "verifier":
      return "bg-chart-5 ring-chart-5/30";
    case "final":
      return "bg-primary ring-primary/30";
    default:
      return "bg-muted-foreground ring-muted-foreground/20";
  }
}

function safeStringify(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function formatDuration(ms: number) {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)} s`;
  }
  return `${ms} ms`;
}

function formatRunStatus(status: string, locale: Locale) {
  const t = translate(locale);
  switch (status) {
    case "SUCCEEDED":
      return t("Succeeded", "成功");
    case "FAILED":
      return t("Failed", "失败");
    case "RUNNING":
      return t("Running", "运行中");
    default:
      return status;
  }
}

function formatTurnStatus(trace: TurnTraceView, locale: Locale) {
  const t = translate(locale);
  if (trace.status === "failed") return t("Failed", "失败");
  if (trace.status === "succeeded") return t("Succeeded", "成功");
  return t("Status unknown", "状态不明");
}

function formatEvaluationMethod(value: string, locale: Locale) {
  const t = translate(locale);
  switch (value) {
    case "heuristic":
      return t("Heuristic", "规则评分");
    case "llm_judge":
      return t("LLM Judge", "模型评分");
    default:
      return value.replaceAll("_", " ");
  }
}
