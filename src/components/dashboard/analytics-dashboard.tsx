"use client";

import { useState } from "react";
import { EvaluationHeader } from "@/components/app/evaluation-header";
import { ModeComparison, Distribution } from "./result-charts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Download, ChevronDown, History, Plus } from "lucide-react";
import { useLocale } from "@/components/locale";
import { Action, Panel, Pick, Tag } from "@/components/studio/ui";
import { formatCategory } from "@/lib/benchmark/task-categories";
import { cleanLiveEvidence } from "@/lib/benchmark/verification";
import { routeCounts, workflowNames } from "@/lib/dashboard/routing";
import type { DashboardPayload, ReportRun, TurnRoute } from "@/lib/dashboard/types";
import type { translate } from "@/lib/locale";
import { TaskReview } from "./task-review";
import styles from "./report.module.css";

const pct = (value: number) => (value * 100).toFixed(1) + "%";
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(1);
const seconds = (n: number) => (n < 1000 ? Math.round(n) + " ms" : (n / 1000).toFixed(2) + " s");

function exportReport(data: DashboardPayload) {
  const { selected, source, pairs, overview, comparison, verification, comparable, singleMode } =
    data;
  const report = {
    format: "specagent-workflow-v1",
    source,
    batch: selected,
    overview,
    comparison,
    comparable,
    scoreEffect: data.scoreEffect,
    verification: singleMode ? null : verification,
    pairs,
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "specagent-" + (selected?.benchmarkId ?? "run") + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function routeLabels(t: ReturnType<typeof translate>): Record<TurnRoute, string> {
  return {
    small: t("Small model directly", "小模型直答"),
    large: t("Large model directly", "大模型直答"),
    review: t("Second-pass review", "二次校验"),
    rescue: t("Large model retry", "质检后重答"),
    direct: t("Skipped review", "跳过校验"),
    accepted: t("Accepted after review", "校验后采纳"),
    rewrite: t("Rewritten", "校验后改写"),
    failed: t("Failed", "执行失败"),
    unknown: t("Unrecorded", "未记录"),
  };
}

function Routing({
  runs,
  active,
  choose,
  hover,
  lock,
}: {
  runs: ReportRun[];
  active: TurnRoute | null;
  choose: TurnRoute | null;
  hover: (key: TurnRoute | null) => void;
  lock: (key: TurnRoute | null) => void;
}) {
  const { t } = useLocale();
  const { counts, total, largeTurns, largeRate } = routeCounts(runs);
  const routed = runs.some((r) => r.routingPolicy === "difficulty");
  const guarded = runs.some((r) => r.qualityGate);
  const capable = runs.some((r) => r.capabilityRouting);
  const experimental = runs.filter((r) => r.mode === "draft_verifier");
  const riskCount = experimental.every((r) => r.finalRiskTurns)
    ? experimental.reduce((sum, r) => sum + (r.finalRiskTurns?.length ?? 0), 0)
    : null;
  const checks = runs.reduce((sum, run) => sum + (run.qualityChecks ?? 0), 0);
  const rescueMs = runs.reduce((sum, run) => sum + (run.rescueMs ?? 0), 0);
  const labels = routeLabels(t);
  const paths = capable
    ? ["small", "large", "rescue"]
    : routed
      ? ["small", "large", "review", ...(guarded ? ["rescue"] : [])]
      : ["direct", "accepted", "rewrite"];
  const keys = (Object.keys(counts) as TurnRoute[]).filter((k) => paths.includes(k) || counts[k]);
  return (
    <Panel
      title={routed ? t("Routing by turn", "各轮分工") : t("Draft decisions", "草稿处理")}
      actions={
        total > 0 ? (
          <span className={styles.badge}>
            {largeTurns} / {total}{" "}
            {routed ? t("used large model", "轮用大模型") : t("reviewed", "轮送审")}
          </span>
        ) : undefined
      }
    >
      {!total ? (
        <p className={styles.blank}>
          {routed
            ? t("No routed turns recorded.", "没有路由记录。")
            : t("No draft turns recorded.", "没有草稿轮次记录。")}
        </p>
      ) : (
        <div className={styles.routing}>
          <Distribution
            keys={keys}
            counts={counts}
            total={total}
            labels={labels}
            active={active}
            choose={choose}
            hover={hover}
            lock={lock}
          />
          <div className={styles.routeStats}>
            {routed ? (
              <span
                title={t(
                  "Includes direct answers, reviews and retries. Each turn counts once.",
                  "包含直答、校验和重答。每轮只计一次。",
                )}
              >
                {t("Large model share", "大模型介入率")}
                <b>{largeRate == null ? "—" : pct(largeRate)}</b>
              </span>
            ) : (
              !counts.unknown && (
                <span
                  title={t("Includes drafts accepted after review.", "含送审后原样采纳的草稿。")}
                >
                  {t("Drafts accepted", "草稿采纳率")}
                  <b>{pct((counts.direct + counts.accepted) / total)}</b>
                </span>
              )
            )}
            {guarded && (
              <>
                <span>
                  {t("Checks", "质检次数")}
                  <b>{checks}</b>
                </span>
                <span>
                  {t("Retry time", "重答总耗时")}
                  <b>{seconds(rescueMs)}</b>
                </span>
              </>
            )}
            {capable && (
              <span>
                {t("Flagged", "仍需复核")}
                <b>{riskCount ?? "—"}</b>
              </span>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

function Evidence({ data, runs }: { data: DashboardPayload; runs: ReportRun[] }) {
  const { t, locale } = useLocale();
  const { baseline, draft_verifier: draft } = data.comparison;
  const { largeRate: rate } = routeCounts(runs);
  const routed = data.selected?.routingPolicy === "difficulty";
  const names = workflowNames(
    t,
    data.selected?.routingPolicy,
    data.selected?.qualityGate,
    data.selected?.capabilityRouting,
  );
  const live = data.comparable && cleanLiveEvidence(runs);
  const score = live && data.scoreEffect ? data.scoreEffect.mean : null;
  const timed =
    data.verification.status !== "FAIL" &&
    runs.every(
      (r) => r.provider === "openai" || r.provider === "siliconflow" || r.provider === "local",
    );
  const latency =
    timed && baseline?.avgLatencyMs && draft
      ? 1 - draft.avgLatencyMs / baseline.avgLatencyMs
      : null;
  const targets: [string, string, string, boolean | null][] = [
    [
      t("Mean latency", "平均耗时"),
      "−25%",
      latency == null ? t("Live timing needed", "待在线计时") : signed(-latency * 100) + "%",
      latency == null ? null : latency >= 0.25,
    ],
    [t("Inference cost", "推理费用"), "−35%", t("Needs billing data", "待核对账单"), null],
    [
      t("Context tokens", "上下文 Token"),
      "−40%",
      t("Needs context-only counts", "待单独计量上下文"),
      null,
    ],
    [
      routed
        ? t("Large model involvement", "大模型介入率")
        : t("Verifier involvement", "校验介入率"),
      "≤ 50%",
      rate == null ? "—" : pct(rate),
      rate == null || !timed ? null : rate <= 0.5,
    ],
    [
      t("Mean score change", "平均分差"),
      "≥ −3 " + t("pp", "个百分点"),
      score == null
        ? t("Needs paired judge scores", "待核对配对评分")
        : signed(score * 100) + t(" pp", " 个百分点"),
      score == null ? null : score >= -0.03,
    ],
    [
      t("Human–judge agreement", "人机评审一致率"),
      "≥ 85%",
      t("Needs independent ratings", "待独立人工复核"),
      null,
    ],
  ];
  const categories = [...new Set(runs.map((r) => r.category))];
  const profiles = new Map(runs.map((r) => [JSON.stringify(r.modelProfile), r.modelProfile]));
  return (
    <details className={"ev-panel " + styles.details}>
      <summary>
        {t("Release checks", "上线检查")} <span>{t("6 checks", "6 项检查")}</span>
      </summary>
      <div className="ev-scroll">
        <table>
          <thead>
            <tr>
              {[
                t("Metric", "指标"),
                t("Target", "目标"),
                t("Observed", "当前结果"),
                t("Status", "状态"),
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {targets.map(([name, target, observed, ok]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{target}</td>
                <td>{observed}</td>
                <td>
                  {ok == null ? (
                    <Tag>{t("Open", "待验证")}</Tag>
                  ) : ok ? (
                    <Tag tone="good">{t("Met", "达到")}</Tag>
                  ) : (
                    <Tag tone="bad">{t("Missed", "未达到")}</Tag>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ev-foot">
        {t(
          "Compare quality and speed on the same tasks. Before release, also check the bill, context usage and independent reviews. All six checks stay open for simulated runs.",
          "两组用同一批题比较回答质量和耗时。上线前还需核对账单、上下文用量和人工评分。模拟运行的六项检查都标为待验证。",
        )}
      </p>
      <div className="ev-scroll">
        <table>
          <thead>
            <tr>
              <th>{t("Tool errors / calls", "工具错误 / 调用")}</th>
              <th>{names.baseline}</th>
              <th>{names.draft_verifier}</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((category) => (
              <tr key={category}>
                <td>{formatCategory(category, locale)}</td>
                {["baseline", "draft_verifier"].map((mode) => {
                  const group = runs.filter((r) => r.category === category && r.mode === mode);
                  return (
                    <td key={mode}>
                      {!group.length ||
                      group.some((r) => r.toolErrorCount == null || r.toolCallCount == null)
                        ? "—"
                        : group.reduce((n, r) => n + r.toolErrorCount!, 0) +
                          " / " +
                          group.reduce((n, r) => n + r.toolCallCount!, 0)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ev-foot">
        <p>
          {t("Batch", "批次")} · {data.batchLabel}
        </p>
        {runs[0]?.routerVersion && (
          <p>
            {t("Router version", "路由版本")} · {runs[0].routerVersion}
          </p>
        )}
        {runs[0]?.toolPolicy && (
          <p>
            {t("Tool policy", "工具策略")} ·{" "}
            {runs[0].toolPolicy === "advisory"
              ? t("Verifier decides whether to use suggested tools", "由大模型判断是否采用工具建议")
              : t("Request the tools proposed by the draft", "按草稿建议请求工具")}
          </p>
        )}
        {[...profiles].map(([key, profile]) => {
          if (!profile) return null;
          return (
            <p key={key}>
              {baseline && names.baseline + " · " + profile.baseline}
              {draft &&
                (routed
                  ? "　" +
                    t("Small / large", "小模型 / 大模型") +
                    " · " +
                    profile.draft +
                    " / " +
                    profile.verifier
                  : "　" +
                    t("Draft → verifier", "起草 → 校验") +
                    " · " +
                    profile.draft +
                    " → " +
                    profile.verifier)}
              {runs.some((r) => r.method === "llm_judge") &&
                "　" + t("Judge", "裁判") + " · " + profile.judge}
            </p>
          );
        })}
      </div>
    </details>
  );
}

export function AnalyticsDashboard({ payload: data }: { payload: DashboardPayload }) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const [focus, hover] = useState<TurnRoute | null>(null);
  const [pinned, lock] = useState<TurnRoute | null>(null);
  const activeRoute = focus ?? pinned;
  const { batches, selected, overview, verification, singleMode, storage, pairs } = data;
  const names = workflowNames(
    t,
    selected?.routingPolicy,
    selected?.qualityGate,
    selected?.capabilityRouting,
  );
  const demo = data.source === "demo" || data.source === "unavailable";
  const runs = pairs.flatMap((p) => p.runs);
  const date = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const sample = t("Lab Sim sample · Not saved", "Lab Sim 示例 · 未保存");
  const methods = new Set(runs.map((r) => r.method));
  const scoring =
    methods.size > 1
      ? t("Mixed scoring", "混合评分")
      : methods.has("llm_judge")
        ? t("Model judge", "模型裁判")
        : methods.has("heuristic")
          ? t("Rule scoring", "规则评分")
          : methods.has("fallback")
            ? t("Judge fallback", "裁判回退")
            : t("Scoring unknown", "评分方式不明");
  const singleComplete =
    singleMode &&
    !overview.failed &&
    selected?.count === selected?.expected &&
    pairs.every((pair) => pair.runs.length === 1 && !pair.issues.includes("unmatched"));
  const effect = data.scoreEffect;
  return (
    <>
      <EvaluationHeader
        kind="dashboard"
        title={t("Results", "评测结果")}
        description={
          selected && (
            <>
              {demo ? sample : storage.label} · {scoring} · {t("Runs", "运行")} {overview.totalRuns}
              /{selected.expected ?? "—"}
              {overview.failed > 0 && " · " + t("Failed ", "失败 ") + overview.failed}
            </>
          )
        }
        actions={
          <div className={"ev ev-row ev-wrap " + styles.actions}>
            {selected && (
              <Action onClick={() => exportReport(data)}>
                <Download size={15} />
                {t("Export JSON", "导出 JSON")}
              </Action>
            )}
            <Link className="ev-btn ev-primary" href="/benchmark">
              <Plus size={16} />
              {t("New batch", "新建批次")}
            </Link>
          </div>
        }
      />
      <div className={"ev " + styles.report}>
        <div className={styles.scope}>
          {!demo && batches.length > 0 && (
            <Pick
              aria-label={t("Saved batch", "已保存批次")}
              value={selected?.href ?? ""}
              onPick={(href) => router.push(href)}
            >
              {!selected && (
                <option value="" disabled>
                  {t("Choose a batch", "选择批次")}
                </option>
              )}
              {batches.map((b) => (
                <option key={b.href} value={b.href}>
                  {date.format(new Date(b.createdAt))} UTC · {b.provider ?? "—"} ·{" "}
                  {b.routingPolicy === "difficulty" &&
                    workflowNames(t, b.routingPolicy, b.qualityGate, b.capabilityRouting)
                      .draft_verifier + " · "}
                  {b.language?.toUpperCase() ?? "—"} · {b.count}/{b.expected ?? "?"} ·{" "}
                  {(b.benchmarkId ?? b.href).slice(-7)}
                </option>
              ))}
            </Pick>
          )}
          {selected && (
            <details className={styles.verdict}>
              <summary>
                <Tag
                  tone={
                    singleMode
                      ? "neutral"
                      : verification.status === "PASS"
                        ? "good"
                        : verification.status === "FAIL"
                          ? "bad"
                          : "warn"
                  }
                >
                  {singleMode
                    ? t("Single workflow", "单组运行")
                    : t(
                        verification.status,
                        { PASS: "通过", FAIL: "未通过", PARTIAL: "部分通过" }[verification.status],
                      )}
                </Tag>
                {singleMode
                  ? singleComplete
                    ? t("Run complete", "运行完成")
                    : t("Check the runs", "请核对记录")
                  : verification.title}
                <ChevronDown size={14} />
              </summary>
              <div>
                <p>
                  {singleMode
                    ? t(
                        "Run both workflows on the same tasks to compare scores and time.",
                        "两组使用同一批题后，可比较得分和耗时。",
                      )
                    : data.productInsight}
                </p>
                {effect && (
                  <p>
                    {names.draft_verifier} · {t("Higher", "上升")} {effect.improved} ·{" "}
                    {t("Lower", "下降")} {effect.declined} · {t("Tied", "持平")} {effect.unchanged}{" "}
                    ·{" "}
                    {effect.interval95
                      ? t("Paired 95% interval for the mean change", "平均分差的配对 95% 区间") +
                        " " +
                        effect.interval95.map((v) => signed(v * 100)).join(" ~ ") +
                        t(" pp", " 个百分点")
                      : t("One pair", "仅一对样本")}
                  </p>
                )}
                <p>
                  {t("Failed runs", "运行失败")} {overview.failed}{" "}
                  {runs.some((r) => r.toolCallCount) &&
                    " · " + t("Tool errors", "工具错误率") + " " + pct(overview.toolErrorRate)}
                </p>
              </div>
            </details>
          )}
          <Link className="ev-link" href="/compare?run=qwen" prefetch={false}>
            {t("Compare Qwen turns", "Qwen 同题对比")} <ArrowRight size={14} />
          </Link>
          <Link className="ev-link" href="/runs/routing-example" prefetch={false}>
            {t("Qwen routing replay", "Qwen 路由实录")} <ArrowRight size={14} />
          </Link>
        </div>
        {data.databaseMessage && (
          <p role="alert">
            {t("Database unavailable. ", "数据库不可用。")}
            {data.databaseMessage}
          </p>
        )}
        {storage.ephemeral && <p role="alert">{storage.message}</p>}
        {!selected || data.missing ? (
          <Panel title={t("Batch unavailable", "找不到这个批次")}>
            <p className={styles.blank}>
              {t(
                "No unique match for this link in the latest 250 records. Choose a saved batch or ",
                "凭此链接无法在最近 250 条记录中确定是哪一批。请从已保存的批次中选择，或",
              )}
              <Link href="/dashboard" className="ev-link">
                {t("open the latest results", "打开最新结果")}
                <ArrowRight size={14} />
              </Link>
            </p>
          </Panel>
        ) : (
          <>
            {selected.language && locale !== selected.language && (
              <p role="status">
                {t(
                  "Chinese tasks. Switch to Chinese before retesting.",
                  "此批次为英文。复测原题前，请切换至英文。",
                )}
              </p>
            )}
            {selected.provider === "lab_sim" && (
              <p className={styles.sim}>
                {t(
                  "Lab Sim estimates timing, usage and cost.",
                  "Lab Sim 的耗时、用量和费用均为模拟估算。",
                )}
              </p>
            )}
            <div className={styles.panels}>
              <ModeComparison data={data} />
              {(!singleMode || data.comparison.draft_verifier) && (
                <Routing
                  runs={runs}
                  active={activeRoute}
                  choose={pinned}
                  hover={hover}
                  lock={lock}
                />
              )}
            </div>
            <Evidence data={data} runs={runs} />
            <TaskReview
              activeRoute={activeRoute}
              clearRoute={() => {
                hover(null);
                lock(null);
              }}
              pairs={pairs}
              demo={demo}
              single={singleMode}
              labels={routeLabels(t)}
              routingPolicy={selected.routingPolicy}
              qualityGate={selected.qualityGate}
              capabilityRouting={selected.capabilityRouting}
            />
          </>
        )}
        {data.recentRuns.length > 0 && (
          <details className={"ev-panel " + styles.details}>
            <summary>
              <History size={16} />
              {t("Recent runs across batches", "近期运行记录")}
            </summary>
            {data.recentRuns.map((row) => (
              <Link
                key={row.id}
                prefetch={false}
                className={styles.recent}
                href={"/runs/" + encodeURIComponent(row.id)}
              >
                <span>
                  {row.name} ·{" "}
                  {
                    workflowNames(t, row.routingPolicy, row.qualityGate, row.capabilityRouting)[
                      row.mode
                    ]
                  }
                </span>
                <span>
                  {row.provider} · {date.format(new Date(row.createdAt))} UTC ·{" "}
                  {row.failed
                    ? t("Failed", "失败")
                    : row.judgeControlsPassed === false
                      ? t("Needs review", "待复核")
                      : pct(row.taskSuccessScore)}
                </span>
                <ArrowRight size={14} />
              </Link>
            ))}
          </details>
        )}
      </div>
    </>
  );
}
