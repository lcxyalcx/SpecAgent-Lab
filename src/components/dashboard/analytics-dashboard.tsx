"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  BarChart3,
  CircleDollarSign,
  Gauge,
  Lightbulb,
  Timer,
  TriangleAlert,
  Wrench,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useLocale } from "@/components/locale";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { DashboardPayload } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";

type AnalyticsDashboardProps = {
  payload: DashboardPayload;
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 4,
});

const dateTime = (locale: string) => new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function AnalyticsDashboard({ payload }: AnalyticsDashboardProps) {
  const { locale, t } = useLocale();
  const dateFormatter = dateTime(locale === "zh" ? "zh-CN" : "en-US");
  const { overview, source, comparison } = payload;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={t("Scenario tools", "工作流工具")}
        title={t("Dashboard", "评测结果")}
        description={t("Charts cover one provider in the latest batch. If the provider or batch is missing, only the latest record is shown.", "图表仅统计最新批次中同一服务商的结果。若缺少服务商或批次信息，则只展示最新记录。")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={source === "database" ? "default" : "secondary"}
              className="rounded-md"
            >
              {source === "mixed" ? payload.storage.label : source === "database"
                ? t("Database", "数据库")
                : source === "file"
                  ? payload.storage.ephemeral
                    ? t("Temporary files", "临时文件")
                    : t("Local files", "本地文件")
                : source === "demo"
                  ? t("Sample · No database", "示例 · 未配置数据库")
                  : source === "unavailable"
                    ? t("Sample · Database offline", "示例 · 数据库离线")
                    : t("Sample · Empty database", "示例 · 暂无记录")}
            </Badge>
            <Button asChild variant="outline" size="sm">
              <Link href="/benchmark">
                {t("Batch tests", "批量测试")}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        }
      />

      <p className="break-all text-sm text-muted-foreground">{payload.batchLabel}</p>

      {source === "file" ? (
        <Alert>
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>
            {payload.databaseMessage ? t("Database offline. Showing saved files.", "数据库离线，当前显示已保存的文件。") : t("Results from saved files", "来自已保存文件的结果")}
          </AlertTitle>
          <AlertDescription>
            {payload.storage.message ??
              t("Saved files are available without a PostgreSQL connection.", "无需连接 PostgreSQL 即可读取已保存的文件。")}
          </AlertDescription>
        </Alert>
      ) : null}

      {source === "unavailable" ? (
        <Alert>
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>{t("Database offline. Showing sample data.", "数据库离线，当前显示示例数据。")}</AlertTitle>
          <AlertDescription>
            {payload.databaseMessage ??
              t("Check DATABASE_URL and refresh when the database is available.", "请检查 DATABASE_URL，待数据库恢复后刷新。")}
          </AlertDescription>
        </Alert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={Gauge}
          label={t("Runs", "运行次数")}
          value={String(overview.totalRuns)}
          hint={t("Included in this summary", "纳入本次统计的记录")}
        />
        <StatCard
          icon={Timer}
          label={t("Avg. latency", "平均耗时")}
          value={formatMs(overview.avgLatencyMs)}
          hint={t("Time per run", "每次运行的平均耗时")}
        />
        <StatCard
          icon={CircleDollarSign}
          label={t("Avg. cost", "平均费用")}
          value={currency.format(overview.avgCostUsd)}
          hint={t("Estimated USD per run", "单次预估费用，单位为美元")}
        />
        <StatCard
          icon={BarChart3}
          label={t("Avg. score", "平均得分")}
          value={formatPct(overview.avgTaskSuccessScore)}
          hint={t("Scale of 0–100%", "范围为 0–100%")}
        />
        <StatCard
          icon={Wrench}
          label={t("Tool error rate", "工具调用失败率")}
          value={formatPct(overview.toolErrorRate)}
          hint={t("Share of failed calls. Uses the mean of run rates if counts are missing.", "失败调用占比。缺少调用次数时，取各次运行失败率的平均值。")}
        />
        <StatCard
          icon={Gauge}
          label={t("Draft acceptance", "草稿采纳率")}
          value={
            overview.draftAcceptanceRate === null
              ? t("N/A", "不适用")
              : formatPct(overview.draftAcceptanceRate)
          }
          hint={t("Draft and verify only", "仅统计草稿加校验模式")}
        />
      </section>

      <Card className="border-primary/20 bg-gradient-to-br from-primary/6 via-card to-card shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Lightbulb className="size-5 text-primary" aria-hidden="true" />
            {t("Findings", "结果解读")}
          </CardTitle>
          <CardDescription>{t("Based on the runs shown here.", "根据当前展示的运行记录汇总。")}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-base leading-7 text-foreground">{payload.productInsight}</p>
        </CardContent>
      </Card>

      <section className="grid gap-5 lg:grid-cols-2">
        <ChartCard title={t("Average latency", "平均耗时")} description={t("Response time by mode", "不同模式的响应时间")}>
          <ChartViewport>
            {({ width, height }) => (
              <BarChart
                width={width}
                height={height}
                data={payload.chartLatencyByMode}
                margin={{ left: 8, right: 8, top: 8, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                <YAxis
                  tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}s`}
                />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMs(Number(v))} />
                <Bar dataKey="latencyMs" radius={[6, 6, 0, 0]}>
                  {payload.chartLatencyByMode.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            )}
          </ChartViewport>
        </ChartCard>

        <ChartCard title={t("Avg. cost", "平均费用")} description={t("Estimated cost per run in USD", "每次运行的预估费用，单位为美元")}>
          <ChartViewport>
            {({ width, height }) => (
              <BarChart
                width={width}
                height={height}
                data={payload.chartCostByMode}
                margin={{ left: 8, right: 8, top: 8, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v) => currency.format(Number(v))}
                />
                <Bar dataKey="costUsd" radius={[6, 6, 0, 0]}>
                  {payload.chartCostByMode.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            )}
          </ChartViewport>
        </ChartCard>

        <ChartCard title={t("Avg. score", "平均得分")} description={t("Mean task score on a 0–100% scale", "任务平均得分，范围为 0–100%")}>
          <ChartViewport>
            {({ width, height }) => (
              <BarChart
                width={width}
                height={height}
                data={payload.chartSuccessByMode}
                margin={{ left: 8, right: 8, top: 8, bottom: 0 }}
              >
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${Math.round(Number(v))}%`} />
                <Bar dataKey="successPct" radius={[6, 6, 0, 0]}>
                  {payload.chartSuccessByMode.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            )}
          </ChartViewport>
        </ChartCard>

        <ChartCard
          title={t("Draft acceptance over time", "草稿采纳率变化")}
          description={t("Reviewed drafts in run order", "按运行时间排列的草稿审核结果")}
        >
          {payload.chartDraftAcceptanceTrend.length === 0 ? (
            <EmptyChart message={t("No draft reviews yet.", "暂无草稿审核记录。")} />
          ) : (
            <ChartViewport>
              {({ width, height }) => (
                <LineChart
                  width={width}
                  height={height}
                  data={payload.chartDraftAcceptanceTrend}
                  margin={{ left: 8, right: 12, top: 8, bottom: 0 }}
                >
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${Math.round(Number(v))}%`} />
                  <Line
                    type="monotone"
                    dataKey="acceptancePct"
                    stroke="var(--chart-1)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "var(--chart-1)" }}
                  />
                </LineChart>
              )}
            </ChartViewport>
          )}
        </ChartCard>
      </section>

      <ChartCard
        title={t("Tool errors by category", "各类任务的工具调用失败率")}
        description={t("Share of failed calls by mode", "对比各模式的调用失败占比")}
        contentClassName="h-80"
      >
        {payload.chartToolErrorByCategory.length === 0 ? (
          <EmptyChart message={t("No category data yet.", "暂无分类数据。")} />
        ) : (
          <ChartViewport>
            {({ width, height }) => (
              <BarChart
                width={width}
                height={height}
                data={payload.chartToolErrorByCategory}
                margin={{ left: 8, right: 8, top: 8, bottom: 8 }}
              >
                <CartesianGrid stroke="var(--border)" vertical={false} />
                <XAxis dataKey="category" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
                <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} tickFormatter={(v) => `${v}%`} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${Math.round(Number(v))}%`} />
                <Legend />
                <Bar dataKey="baseline" name={comparison.baseline.label} fill="var(--chart-4)" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="draftVerifier"
                  name={comparison.draftVerifier.label}
                  fill="var(--chart-2)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            )}
          </ChartViewport>
        )}
      </ChartCard>

      <Card className="bg-card/85 shadow-sm">
        <CardHeader>
          <CardTitle>{t("Compare modes", "模式对比")}</CardTitle>
          <CardDescription>{t("Latency, estimated cost and quality within this batch.", "比较当前批次的耗时、预估费用和质量。")}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Mode", "运行模式")}</TableHead>
                <TableHead className="text-right">{t("Runs", "运行次数")}</TableHead>
                <TableHead className="text-right">{t("Avg. latency", "平均耗时")}</TableHead>
                <TableHead className="text-right">{t("Avg. cost", "平均费用")}</TableHead>
                <TableHead className="text-right">{t("Avg. score", "平均得分")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[comparison.baseline, comparison.draftVerifier].map((row) => (
                <TableRow key={row.mode}>
                  <TableCell className="font-medium">{row.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.runCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMs(row.avgLatencyMs)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {currency.format(row.avgCostUsd)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPct(row.avgTaskSuccessScore)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="bg-card/85 shadow-sm">
        <CardHeader>
          <CardTitle>{t("Recent runs", "最近运行")}</CardTitle>
          <CardDescription>{t("Runs from all batches. Open a run to inspect the answer and tool calls.", "包含所有批次。打开运行详情可查看回答和工具调用。")}</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {payload.recentRuns.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("No runs yet.", "暂无运行记录。")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("Run", "运行记录")}</TableHead>
                  <TableHead>{t("Mode", "运行模式")}</TableHead>
                  <TableHead className="text-right">{t("Score", "得分")}</TableHead>
                  <TableHead className="text-right">{t("Latency", "耗时")}</TableHead>
                  <TableHead className="text-right">{t("Details", "详情")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payload.recentRuns.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-[220px]">
                      <div className="truncate font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.provider ?? (payload.storage.target === "none" ? t("Sample", "示例") : t("Unknown provider", "未知服务商"))} · {dateFormatter.format(new Date(row.createdAt))} UTC
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {row.mode === "baseline" ? t("Single agent", "单代理") : t("Draft and verify", "草稿加校验")}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatPct(row.taskSuccessScore)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatMs(row.latencyMs)}</TableCell>
                    <TableCell className="text-right">
                      {payload.storage.target === "none" ? t("Sample", "示例") : (
                        <Button asChild size="sm" variant="ghost">
                          <Link href={`/runs/${encodeURIComponent(row.id)}`}>{t("View run", "查看详情")}</Link>
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({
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
      <CardContent className="grid gap-3 pt-6">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {label}
          </span>
          <span className="flex size-9 items-center justify-center rounded-lg border border-primary/15 bg-primary/8 text-primary">
            <Icon className="size-4" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-2xl font-semibold tracking-tight">{value}</div>
          <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
        </div>
      </CardContent>
    </Card>
  );
}

function ChartCard({
  title,
  description,
  children,
  className,
  contentClassName,
}: {
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Card className={cn("bg-card/85 shadow-sm", className)}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className={cn("h-72", contentClassName)}>{children}</CardContent>
    </Card>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-[12rem] items-center justify-center rounded-lg border border-dashed border-border bg-muted/30 px-4 text-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}

function ChartViewport({
  children,
}: {
  children: (size: { width: number; height: number }) => ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);

      if (width <= 0 || height <= 0) {
        return;
      }

      setSize((current) =>
        current?.width === width && current.height === height ? current : { width, height },
      );
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="h-full min-h-0 w-full min-w-0">
      {size ? children(size) : <Skeleton className="h-full w-full min-h-[220px]" />}
    </div>
  );
}

function formatMs(ms: number) {
  if (ms >= 1000) {
    return `${(ms / 1000).toFixed(1)} s`;
  }

  return `${Math.round(ms)} ms`;
}

function formatPct(fraction: number) {
  return `${Math.round(fraction * 100)}%`;
}

const tooltipStyle = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
};
