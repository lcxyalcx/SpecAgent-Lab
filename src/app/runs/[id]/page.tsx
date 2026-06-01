import Link from "next/link";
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
  Timer,
  TriangleAlert,
  Wrench,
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
import { Separator } from "@/components/ui/separator";
import { formatDatabaseError, getPrisma, withDatabaseTimeout } from "@/lib/db";
import { isDatabaseConfigured } from "@/lib/env";
import { getFileRunById, toRunDetailRow } from "@/lib/persistence/file-store";
import { buildStorageInfo } from "@/lib/persistence/state";
import {
  buildRunDetailViewModel,
  buildTimelineSteps,
  type TimelineStepKind,
} from "@/lib/runs/run-detail";
import { cn } from "@/lib/utils";

type RunDetailPageProps = {
  params: Promise<{ id: string }>;
};

function DemoRunFallback({ displayId }: { displayId: string }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="运行详情"
        title="示例运行详情"
        description="当前页面用于预览运行详情布局。完成一次 playground 或 benchmark 后，这里会显示真实的多轮运行记录、工具调用与评测结果。"
      />
      <Card>
        <CardContent className="grid gap-3 pt-6 text-sm leading-6 text-muted-foreground">
          <p>
            如果要查看真实运行记录，请先在 <span className="font-mono">/playground</span>{" "}
            或 <span className="font-mono">/benchmark</span> 发起一次运行。
          </p>
          <p className="text-xs">
            请求 ID: <span className="font-mono">{displayId}</span>
          </p>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/dashboard">
            <ArrowLeft className="size-4" aria-hidden="true" />
            结果总览
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/benchmark">批量测试</Link>
        </Button>
      </div>
    </div>
  );
}

export async function generateMetadata({
  params,
}: RunDetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const displayId = decodeURIComponent(id);

  if (displayId === "demo-run") {
    return { title: "示例运行 · SpecAgent Lab" };
  }

  if (!isDatabaseConfigured()) {
    const fileRun = await getFileRunById(displayId);
    if (fileRun) {
      return { title: `${fileRun.name} · SpecAgent Lab` };
    }

    return { title: "运行详情 · SpecAgent Lab" };
  }

  try {
    const run = await withDatabaseTimeout(
      getPrisma().run.findUnique({
        where: { id: displayId },
        select: { name: true },
      }),
    );

    if (run) {
      return { title: `${run.name} · SpecAgent Lab` };
    }
  } catch {
    // ignore
  }

  const fileRun = await getFileRunById(displayId);
  if (fileRun) {
    return { title: `${fileRun.name} · SpecAgent Lab` };
  }

  return { title: `运行 ${displayId.slice(0, 8)} · SpecAgent Lab` };
}

export default async function RunDetailPage({ params }: RunDetailPageProps) {
  const { id } = await params;
  const displayId = decodeURIComponent(id);

  if (displayId === "demo-run") {
    return <DemoRunFallback displayId={displayId} />;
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
      loadError = formatDatabaseError(error);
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
          eyebrow="运行详情"
          title="暂时还没有可查看的运行记录"
          description="当前环境未配置数据库，但项目仍会优先回退到本地文件存储。先跑一次任务，再回来查看这里的结果。"
        />
        <Card>
          <CardContent className="grid gap-3 pt-6 text-sm leading-6 text-muted-foreground">
            <p>
              即使没有 <span className="font-mono">DATABASE_URL</span>，运行结果也会先保存到本地文件。
            </p>
            <p className="text-xs">
              请求 ID: <span className="font-mono">{displayId}</span>
            </p>
          </CardContent>
        </Card>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/dashboard">
              <ArrowLeft className="size-4" aria-hidden="true" />
              结果总览
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/benchmark">批量测试</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (loadError && !run) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="运行详情"
          title="数据库不可用"
          description="已检测到 DATABASE_URL，但当前无法读取这次运行记录，也没有找到对应的文件回退记录。"
        />
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {loadError}
          </CardContent>
        </Card>
        <Button asChild variant="outline">
          <Link href="/benchmark">
            <ArrowLeft className="size-4" aria-hidden="true" />
            返回批量测试
          </Link>
        </Button>
      </div>
    );
  }

  if (!run) {
    notFound();
  }

  const vm = buildRunDetailViewModel(run);
  const timeline = buildTimelineSteps(vm);
  const statusVariant =
    run.status === "SUCCEEDED"
      ? "secondary"
      : run.status === "FAILED"
        ? "destructive"
        : "outline";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="运行详情"
        title={formatRunName(run.name)}
        description="查看这次运行的多轮输入输出、工具调用、上下文压缩和评测结果。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard">
                <ArrowLeft className="size-4" aria-hidden="true" />
                结果总览
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/benchmark">批量测试</Link>
            </Button>
            <Badge variant={statusVariant} className="rounded-md">
              {formatRunStatus(run.status)}
            </Badge>
            <Badge variant="outline" className="rounded-md">
              {vm.modeLabel}
            </Badge>
          </div>
        }
      />

      {runSource === "file" ? (
        <Alert>
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>
            {loadError
              ? "数据库不可用，当前展示文件回退记录"
              : "当前展示文件回退记录"}
          </AlertTitle>
          <AlertDescription>
            {
              buildStorageInfo(
                "file",
                loadError
                  ? `${buildStorageInfo("file").message} 当前数据库状态：${loadError}`
                  : buildStorageInfo("file").message,
              ).message
            }
          </AlertDescription>
        </Alert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile
          icon={Timer}
          label="端到端时延"
          value={vm.latencyMs != null ? formatDuration(vm.latencyMs) : "-"}
        />
        <MetricTile
          icon={CircleDollarSign}
          label="估算成本"
          value={vm.costUsd != null ? `$${vm.costUsd.toFixed(4)}` : "-"}
        />
        <MetricTile
          icon={CheckCircle2}
          label="任务成功分"
          value={vm.taskSuccessScore != null ? `${Math.round(vm.taskSuccessScore * 100)}%` : "-"}
        />
        <MetricTile
          icon={Wrench}
          label="工具错误"
          value={
            vm.toolCallCount > 0
              ? `${vm.toolErrorCount}/${vm.toolCallCount} (${Math.round((vm.toolErrorRate ?? 0) * 100)}%)`
              : "无工具调用"
          }
        />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricTile icon={Clock3} label="轮次" value={`${vm.turnCount}`} />
        <MetricTile
          icon={Timer}
          label="平均每轮时延"
          value={vm.averageTurnLatencyMs != null ? formatDuration(vm.averageTurnLatencyMs) : "-"}
        />
        <MetricTile
          icon={Brain}
          label="平均每轮 Tokens"
          value={vm.averageTurnTokens != null ? `${vm.averageTurnTokens}` : "-"}
        />
        <MetricTile
          icon={Layers}
          label="压缩率"
          value={
            vm.averageCompressionRatio != null
              ? `${Math.round(vm.averageCompressionRatio * 100)}%`
              : "-"
          }
        />
        <MetricTile
          icon={GitBranch}
          label="升级率"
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
              模式与模型
            </CardTitle>
            <CardDescription>本次运行使用的模式、模型和任务元信息。</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <InfoRow label="运行方式" value={vm.modeLabel} />
            <InfoRow label="存储模式" value={formatStoredMode(vm.agentMode)} />
            <InfoRow label="模型" value={vm.modelsLabel} />
            <InfoRow label="配置名称" value={run.agentConfig.name} />
            {vm.benchmarkMeta.benchmarkId ? (
              <InfoRow label="Benchmark 批次" value={vm.benchmarkMeta.benchmarkId} />
            ) : null}
            {vm.benchmarkMeta.taskTitle ? (
              <InfoRow label="任务" value={formatTaskTitle(String(vm.benchmarkMeta.taskTitle))} />
            ) : null}
            {vm.benchmarkMeta.category ? (
              <InfoRow label="类别" value={formatCategoryLabel(String(vm.benchmarkMeta.category))} />
            ) : null}
            {vm.benchmarkMeta.difficulty != null ? (
              <InfoRow label="难度" value={String(vm.benchmarkMeta.difficulty)} />
            ) : null}
          </CardContent>
        </Card>

        <Card className="bg-card/85 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Brain className="size-4 text-primary" aria-hidden="true" />
              评测结果
            </CardTitle>
            <CardDescription>规则或 judge 评分给出的分项结果。</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid grid-cols-3 gap-2">
              <MiniScore label="推理" value={vm.reasoningQualityScore} />
              <MiniScore label="约束" value={vm.constraintSatisfactionScore} />
              <MiniScore label="工具" value={vm.toolUseScore} />
            </div>
            {vm.evaluationMethod ? (
              <Badge variant="secondary" className="w-fit capitalize">
                {formatEvaluationMethod(vm.evaluationMethod)}
              </Badge>
            ) : null}
            {vm.evaluationExplanation ? (
              <p className="rounded-lg border border-border bg-background px-3 py-2 text-sm leading-6 text-muted-foreground">
                {vm.evaluationExplanation}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">暂无评估说明。</p>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <Card className="bg-card/85 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="size-4 text-primary" aria-hidden="true" />
              输入
            </CardTitle>
            <CardDescription>用户问题、系统设定和原始请求数据。</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {vm.userPrompt ? (
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  用户问题
                </div>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                  {vm.userPrompt}
                </pre>
              </div>
            ) : null}
            {vm.systemPrompt ? (
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  系统设定
                </div>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
                  {vm.systemPrompt}
                </pre>
              </div>
            ) : null}
            <details className="group rounded-lg border border-border bg-muted/20">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                <FileJson className="size-4 text-muted-foreground" aria-hidden="true" />
                原始输入 JSON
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
              最终输出
            </CardTitle>
            <CardDescription>最终回答，以及系统保存的原始输出对象。</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {vm.finalAnswer ? (
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                {vm.finalAnswer}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">当前没有记录到最终回答字段。</p>
            )}
            {vm.errorMessage ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {vm.errorMessage}
              </p>
            ) : null}
            <details className="group rounded-lg border border-border bg-muted/20">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                <FileJson className="size-4 text-muted-foreground" aria-hidden="true" />
                原始输出 JSON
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
            <CardTitle className="text-base">草稿校验信息</CardTitle>
            <CardDescription>展示草稿内容、审校决策和接受情况。</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-2">
            <div className="grid gap-2 text-sm">
              <InfoRow label="审校决策" value={vm.draftVerifier.verifierDecision} />
              <InfoRow
                label="草稿是否接受"
                value={
                  vm.draftVerifier.draftAccepted === null
                    ? "未知"
                    : vm.draftVerifier.draftAccepted
                      ? "是"
                      : "否"
                }
              />
              {vm.summaryHints.draftAcceptanceRate != null ? (
                <InfoRow
                  label="草稿接受率"
                  value={`${Math.round(vm.summaryHints.draftAcceptanceRate * 100)}%`}
                />
              ) : null}
              <InfoRow
                label="置信度"
                value={`${Math.round(vm.draftVerifier.confidenceScore * 100)}%`}
              />
            </div>
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                审校说明
              </div>
              <p className="mt-2 rounded-lg border border-border bg-background p-3 text-sm leading-6">
                {vm.draftVerifier.verifierReason}
              </p>
            </div>
            {vm.draftVerifier.draftAnswer.trim() ? (
              <div className="lg:col-span-2">
                <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  草稿原文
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
            <CardTitle className="text-base">Working Memory</CardTitle>
            <CardDescription>Spec workflow 在多轮任务里保留下来的压缩上下文。</CardDescription>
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
            运行时间线
          </CardTitle>
          <CardDescription>保留兼容视图，便于快速查看阶段化流程。</CardDescription>
        </CardHeader>
        <CardContent>
          <RunTimeline steps={timeline} />
        </CardContent>
      </Card>

      <Card className="bg-card/85 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquare className="size-4 text-primary" aria-hidden="true" />
            逐轮 Trace
          </CardTitle>
          <CardDescription>这是多轮 agent 评测的原始逐轮证据。</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {vm.turnTraces.length === 0 ? (
            <p className="text-sm text-muted-foreground">当前运行没有持久化逐轮 trace。</p>
          ) : (
            vm.turnTraces.map((trace) => (
              <Card key={trace.turnNumber} size="sm" className="bg-muted/20">
                <CardHeader>
                  <CardTitle className="text-sm">Turn {trace.turnNumber}</CardTitle>
                  <CardDescription>
                    {trace.status === "succeeded" ? "成功" : "失败"} ·{" "}
                    {formatDuration(trace.latencyMs)} · {trace.totalTokens} tokens
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4">
                  <div className="grid gap-2 md:grid-cols-4">
                    <MiniMetric label="工具调用" value={`${trace.toolCallCount}`} />
                    <MiniMetric label="工具错误" value={`${trace.toolErrorCount}`} />
                    <MiniMetric
                      label="压缩率"
                      value={
                        trace.context.compressionRatio != null
                          ? `${Math.round(trace.context.compressionRatio * 100)}%`
                          : "-"
                      }
                    />
                    <MiniMetric
                      label="Verifier"
                      value={trace.verifierDecision ?? (trace.draftAccepted == null ? "-" : trace.draftAccepted ? "accept" : "revise")}
                    />
                  </div>

                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      用户输入
                    </div>
                    <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                      {trace.userPrompt || "（空）"}
                    </pre>
                  </div>

                  <div>
                    <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      助手输出
                    </div>
                    <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-background p-3 text-sm leading-6">
                      {trace.assistantResponse || "（空）"}
                    </pre>
                  </div>

                  <details className="group rounded-lg border border-border bg-background">
                    <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium">
                      <FileJson className="size-4 text-muted-foreground" aria-hidden="true" />
                      Context Snapshot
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

      <Card className="bg-card/85 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wrench className="size-4 text-primary" aria-hidden="true" />
            工具调用
          </CardTitle>
          <CardDescription>逐次工具调用的状态、耗时和载荷。</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {vm.toolCalls.length === 0 ? (
            <p className="text-sm text-muted-foreground">无工具调用记录。</p>
          ) : (
            vm.toolCalls.map((call) => (
              <details
                key={call.id}
                className="rounded-lg border border-border bg-background open:bg-muted/20"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm font-medium">
                  <span>
                    {call.sequence}. {call.toolName}
                  </span>
                  <div className="flex items-center gap-2">
                    {call.latencyMs != null ? (
                      <span className="text-xs font-normal text-muted-foreground">
                        {call.latencyMs} ms
                      </span>
                    ) : null}
                    <Badge variant={call.status === "SUCCEEDED" ? "secondary" : "destructive"}>
                      {formatToolCallStatus(call.status)}
                    </Badge>
                  </div>
                </summary>
                <div className="grid gap-2 border-t border-border px-3 py-3 text-xs">
                  <div>
                    <span className="font-medium text-muted-foreground">输入</span>
                    <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted/50 p-2">
                      {safeStringify(call.input)}
                    </pre>
                  </div>
                  <div>
                    <span className="font-medium text-muted-foreground">输出</span>
                    <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-muted/50 p-2">
                      {safeStringify(call.output)}
                    </pre>
                  </div>
                  {call.error != null ? (
                    <div>
                      <span className="font-medium text-destructive">错误</span>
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
            系统解读
          </CardTitle>
          <CardDescription>
            基于状态、评分、耗时与多轮指标生成的高层解释。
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
            运行 ID: <span className="font-mono">{run.id}</span> ·{" "}
            {new Date(vm.createdAt).toLocaleString()}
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

function formatRunStatus(status: string) {
  switch (status) {
    case "SUCCEEDED":
      return "成功";
    case "FAILED":
      return "失败";
    case "RUNNING":
      return "运行中";
    default:
      return status;
  }
}

function formatToolCallStatus(status: string) {
  switch (status) {
    case "SUCCEEDED":
      return "成功";
    case "FAILED":
      return "失败";
    default:
      return status;
  }
}

function formatStoredMode(value: string) {
  switch (value) {
    case "BASELINE":
      return "单代理";
    case "DRAFT_VERIFIER":
      return "草稿 + 校验";
    default:
      return value;
  }
}

function formatEvaluationMethod(value: string) {
  switch (value) {
    case "heuristic":
      return "启发式评分";
    case "llm_judge":
      return "LLM Judge";
    default:
      return value.replaceAll("_", " ");
  }
}

function formatCategoryLabel(value: string) {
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

  return labels[value] ?? value.replaceAll("-", " ");
}

function formatTaskTitle(value: string) {
  return value;
}

function formatRunName(value: string) {
  return value
    .replaceAll("draft_verifier", "草稿 + 校验")
    .replaceAll("draft-verifier", "草稿 + 校验")
    .replaceAll("baseline", "单代理");
}
