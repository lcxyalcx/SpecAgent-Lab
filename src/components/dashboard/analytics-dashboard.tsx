"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Download, FlaskConical, History, Plus } from "lucide-react";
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
const usd = (n: number) => "$" + n.toFixed(6);
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(1);
const seconds = (n: number) => n < 1000 ? Math.round(n) + " ms" : (n / 1000).toFixed(2) + " s";

function exportReport(data: DashboardPayload) {
  const { selected, source, pairs, overview, comparison, verification, comparable, singleMode } = data;
  const report = {
    format: "specagent-workflow-v1", source, batch: selected, overview, comparison, comparable,
    scoreEffect: data.scoreEffect,
    verification: singleMode ? null : verification, pairs,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "specagent-" + (selected?.benchmarkId ?? "run") + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ModeComparison({ data }: { data: DashboardPayload }) {
  const { t } = useLocale();
  const names = workflowNames(t, data.selected?.routingPolicy, data.selected?.qualityGate, data.selected?.capabilityRouting);
  const { baseline, draft_verifier: draft } = data.comparison;
  const metrics = [
    { key: "avgTaskSuccessScore", name: t("Task score", "任务得分"), format: pct },
    { key: "avgLatencyMs", name: t("Latency", "耗时"), format: seconds },
    { key: "avgCostUsd", name: t("Est. cost", "预估费用"), format: usd },
    { key: "avgTokens", name: t("Tokens", "Token 用量"), format: (n: number) => String(Math.round(n)) },
  ] as const;
  return (
    <Panel title={t("Per task", "每题均值")} actions={
      <div className={styles.legend}>
        <span><i />{names.baseline} · {baseline?.runCount ?? 0}</span>
        <span><i />{names.draft_verifier} · {draft?.runCount ?? 0}</span>
      </div>
    }>
      <div className={styles.measures}>
        {metrics.map(({ key, name, format }) => {
          const scoresBlocked = key === "avgTaskSuccessScore" &&
            data.pairs.some(p => p.issues.includes("scoring"));
          const a = scoresBlocked ? null : baseline?.[key];
          const b = scoresBlocked ? null : draft?.[key];
          const max = key === "avgTaskSuccessScore" ? 1 : Math.max(a ?? 0, b ?? 0) || 1;
          const paired = key === "avgTaskSuccessScore" ? data.comparable : data.verification.status !== "FAIL";
          const delta = !paired || a == null || b == null ? null :
            key === "avgTaskSuccessScore" ? signed(100 * (b - a)) + t(" pp", " 个百分点") :
            a > 0 ? signed(100 * (b - a) / a) + "%" : null;
          return (
            <div className={styles.measure} key={key}>
              <strong>{name}</strong>
              <div>
                {[a, b].map((n, index) => (
                  <div key={index}>
                    <span className="sr-only">{index ? names.draft_verifier : names.baseline}</span>
                    <span><i style={{ width: (n ?? 0) * 100 / max + "%" }} /></span>
                    {n == null ? "—" : format(n)}
                  </div>
                ))}
              </div>
              <b>{delta ?? "—"}</b>
            </div>
          );
        })}
      </div>
      <p className="ev-foot">{data.verification.status === "FAIL"
        ? t("Each column describes its own runs. No batch deltas are calculated.", "各组分别汇总已有记录，未计算批次差值。")
        : t(`Changes use the ${names.baseline.toLowerCase()} as baseline. Estimates exclude judging.`, `变化量以${names.baseline}为基线。估算费用不含裁判。`)}</p>
    </Panel>
  );
}

function routeLabels(t: ReturnType<typeof translate>): Record<TurnRoute, string> {
  return {
    small: t("Small model directly", "小模型直答"),
    large: t("Large model directly", "大模型直答"),
    review: t("Second-pass review", "二次校验"),
    rescue: t("Large model after quality check", "质检后大模型重答"),
    direct: t("Skipped review", "跳过校验"),
    accepted: t("Accepted after review", "校验后采纳"),
    rewrite: t("Rewritten", "校验后改写"),
    failed: t("Failed", "执行失败"),
    unknown: t("Unrecorded", "未记录"),
  };
}

function Routing({ runs }: { runs: ReportRun[] }) {
  const { t } = useLocale();
  const { counts, total, largeTurns, largeRate } = routeCounts(runs);
  const routed = runs.some(r => r.routingPolicy === "difficulty");
  const guarded = runs.some(r => r.qualityGate);
  const capable = runs.some(r => r.capabilityRouting);
  const experimental = runs.filter(r => r.mode === "draft_verifier");
  const riskCount = experimental.every(r => r.finalRiskTurns)
    ? experimental.reduce((sum, r) => sum + (r.finalRiskTurns?.length ?? 0), 0) : null;
  const checks = runs.reduce((sum, run) => sum + (run.qualityChecks ?? 0), 0);
  const rescueMs = runs.reduce((sum, run) => sum + (run.rescueMs ?? 0), 0);
  const labels = routeLabels(t);
  const paths = capable ? ["small", "large", "rescue"]
    : routed ? ["small", "large", "review", ...(guarded ? ["rescue"] : [])] : ["direct", "accepted", "rewrite"];
  const keys = (Object.keys(counts) as TurnRoute[]).filter(k => paths.includes(k) || counts[k]);
  return (
    <Panel title={routed ? t("Which model answered?", "各轮如何分配？") : t("What happened to each draft?", "草稿如何处理？")}>
      {!total ? <p className={styles.blank}>{routed ? t("No routed turns recorded.", "没有路由记录。") : t("No draft turns recorded.", "没有草稿轮次记录。")}</p> : (
        <div className={styles.routing}>
          <p><b>{largeTurns} / {total}</b> {routed ? t("turns used the large model", "轮有大模型介入") : t("turns reviewed", "轮确认送审")}</p>
          <div className={styles.stack} aria-hidden>
            {keys.map(k => <i key={k} data-route={k} style={{ width: pct(counts[k] / total) }} />)}
          </div>
          {keys.map(k => <div className={styles.route} key={k}>
            <i data-route={k} />{labels[k]}<strong>{counts[k]}</strong><span>{pct(counts[k] / total)}</span>
          </div>)}
          {routed ? <p className="ev-muted">
            {t("Large model involvement", "大模型介入率")} {largeRate == null ? "—" : pct(largeRate)}
            {capable ? t(
              `. Checked ${checks} initial answers. Large-model retries took ${seconds(rescueMs)} in total. Each turn counts once. Final answers flagged · ${riskCount ?? "—"}`,
              `。首答质检 ${checks} 轮，大模型重答累计 ${seconds(rescueMs)}。每轮最多计一次介入。最终回答仍有风险的轮次为 ${riskCount ?? "—"}。`,
            ) : guarded ? t(
              `. Checked ${checks} answers. Large-model retries took ${seconds(rescueMs)} in total. Each turn counts once.`,
              `。共质检 ${checks} 次，大模型重答累计 ${seconds(rescueMs)}。每轮最多计一次介入。`,
            ) : t(", including direct answers and reviews.", "，包含大模型直答和二次校验。")}
          </p> : !counts.unknown && <p className="ev-muted">
            {t("Draft acceptance", "草稿采纳率")} {pct((counts.direct + counts.accepted) / total)}
            {t(", including drafts approved after review.", "，包含送审后原样通过的轮次。")}
          </p>}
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
  const names = workflowNames(t, data.selected?.routingPolicy, data.selected?.qualityGate, data.selected?.capabilityRouting);
  const live = data.comparable && cleanLiveEvidence(runs);
  const score = live && data.scoreEffect ? data.scoreEffect.mean : null;
  const timed = data.verification.status !== "FAIL" && runs.every(r =>
    r.provider === "openai" || r.provider === "siliconflow" || r.provider === "local");
  const latency = timed && baseline?.avgLatencyMs && draft ? 1 - draft.avgLatencyMs / baseline.avgLatencyMs : null;
  const targets: [string, string, string, boolean | null][] = [
    [t("Mean latency", "平均耗时"), "−25%", latency == null ? t("Live timing needed", "待在线计时") : signed(-latency * 100) + "%", latency == null ? null : latency >= 0.25],
    [t("Inference cost", "推理费用"), "−35%", t("Needs billing data", "待核对账单"), null],
    [t("Context tokens", "上下文 Token"), "−40%", t("Needs context-only counts", "待单独计量上下文"), null],
    [routed ? t("Large model involvement", "大模型介入率") : t("Verifier involvement", "校验介入率"), "≤ 50%", rate == null ? "—" : pct(rate), rate == null || !timed ? null : rate <= 0.5],
    [t("Mean score change", "平均分差"), "≥ −3 " + t("pp", "个百分点"), score == null ? t("Needs paired judge scores", "待核对配对评分") : signed(score * 100) + t(" pp", " 个百分点"), score == null ? null : score >= -0.03],
    [t("Human–judge agreement", "人机评审一致率"), "≥ 85%", t("Needs independent ratings", "待独立人工复核"), null],
  ];
  const categories = [...new Set(runs.map(r => r.category))];
  const profiles = new Map(runs.map(r => [JSON.stringify(r.modelProfile), r.modelProfile]));
  return (
    <details className={"ev-panel " + styles.details}>
      <summary>{t("Release criteria and evidence", "上线目标与评测依据")} <span>{t("6 checks", "6 项检查")}</span></summary>
      <div className="ev-scroll">
        <table>
          <thead><tr>{[t("Metric", "指标"), t("Target", "目标"), t("Observed", "当前证据"), t("Status", "状态")].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{targets.map(([name, target, observed, ok]) => (
            <tr key={name}><td>{name}</td><td>{target}</td><td>{observed}</td>
              <td>{ok == null ? <Tag>{t("Open", "待验证")}</Tag> : ok ? <Tag tone="good">{t("Met", "达到")}</Tag> : <Tag tone="bad">{t("Missed", "未达到")}</Tag>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="ev-foot">{t("The workflow check covers paired quality and speed. Release also needs billing, context and human review evidence. Simulations leave all six checks open.",
        "工作流对照只检查配对质量和速度。上线还需账单、上下文用量和人工复核证据。模拟批次的六项目标均保留为待验证。")}</p>
      <div className="ev-scroll">
        <table>
          <thead><tr><th>{t("Tool errors / calls", "工具错误 / 调用")}</th><th>{names.baseline}</th><th>{names.draft_verifier}</th></tr></thead>
          <tbody>{categories.map(category => <tr key={category}><td>{formatCategory(category, locale)}</td>
            {["baseline", "draft_verifier"].map(mode => {
              const group = runs.filter(r => r.category === category && r.mode === mode);
              return <td key={mode}>{!group.length || group.some(r => r.toolErrorCount == null || r.toolCallCount == null) ? "—" :
                group.reduce((n, r) => n + r.toolErrorCount!, 0) + " / " + group.reduce((n, r) => n + r.toolCallCount!, 0)}</td>;
            })}</tr>)}</tbody>
        </table>
      </div>
      <div className="ev-foot">
        <p>{t("Batch", "批次")} · {data.batchLabel}</p>
        {runs[0]?.routerVersion && <p>{t("Router version", "路由版本")} · {runs[0].routerVersion}</p>}
        {runs[0]?.toolPolicy && <p>{t("Tool policy", "工具策略")} · {runs[0].toolPolicy === "advisory"
          ? t("Verifier decides whether to use suggested tools", "由大模型判断是否采用工具建议")
          : t("Request the tools proposed by the draft", "按草稿建议请求工具")}</p>}
        {[...profiles].map(([key, profile]) => {
          if (!profile) return null;
          return <p key={key}>
            {baseline && names.baseline + " · " + profile.baseline}
            {draft && (routed
              ? "　" + t("Small / large", "小模型 / 大模型") + " · " + profile.draft + " / " + profile.verifier
              : "　" + t("Draft → verifier", "起草 → 校验") + " · " + profile.draft + " → " + profile.verifier)}
            {runs.some(r => r.method === "llm_judge") && "　" + t("Judge", "裁判") + " · " + profile.judge}</p>;
        })}
      </div>
    </details>
  );
}

export function AnalyticsDashboard({ payload: data }: { payload: DashboardPayload }) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const { batches, selected, overview, verification, singleMode, storage, pairs } = data;
  const names = workflowNames(t, selected?.routingPolicy, selected?.qualityGate, selected?.capabilityRouting);
  const demo = data.source === "demo" || data.source === "unavailable";
  const runs = pairs.flatMap(p => p.runs);
  const date = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  });
  const sample = t("Lab Sim sample · Not saved", "Lab Sim 示例 · 未保存");
  const methods = new Set(runs.map(r => r.method));
  const scoring = methods.size > 1 ? t("Mixed scoring", "混合评分") : methods.has("llm_judge")
    ? t("Model judge", "模型裁判") : methods.has("heuristic") ? t("Rule scoring", "规则评分")
    : methods.has("fallback") ? t("Judge fallback", "裁判回退") : t("Scoring unknown", "评分方式不明");
  const singleComplete = singleMode && !overview.failed && selected?.count === selected?.expected &&
    pairs.every(pair => pair.runs.length === 1 && !pair.issues.includes("unmatched"));
  const effect = data.scoreEffect;
  return (
    <div className={"ev " + styles.report}>
      <div className="ev-heading">
        <h1>{t("Workflow results", "工作流评测结果")}</h1>
        <div className="ev-row ev-wrap">
          {selected && <Action onClick={() => exportReport(data)}><Download size={15} />{t("Export JSON", "导出 JSON")}</Action>}
          <Link className="ev-btn ev-primary" href="/benchmark"><Plus size={16} />{t("New batch", "新建批测")}</Link>
        </div>
      </div>
      <div className={styles.scope}>
        {demo ? <span><FlaskConical size={16} />{sample}</span> : batches.length > 0 && (
          <Pick aria-label={t("Saved batch", "已保存批次")} value={selected?.href ?? ""} onPick={href => router.push(href)}>
            {!selected && <option value="" disabled>{t("Choose a batch", "选择批次")}</option>}
            {batches.map(b => <option key={b.href} value={b.href}>
              {date.format(new Date(b.createdAt))} UTC · {b.provider ?? "—"} · {b.routingPolicy === "difficulty" && workflowNames(t, b.routingPolicy, b.qualityGate, b.capabilityRouting).draft_verifier + " · "}{b.language?.toUpperCase() ?? "—"} · {b.count}/{b.expected ?? "?"} · {(b.benchmarkId ?? b.href).slice(-7)}
            </option>)}
          </Pick>
        )}
        {selected && <span>{demo ? "" : storage.label + " · "}{scoring} · {t("Runs", "运行")} {overview.totalRuns}/{selected.expected ?? "—"} · {t("Failed", "失败")} {overview.failed}
          {runs.some(r => r.toolCallCount) && " · " + t("Tool errors", "工具错误率") + " " + pct(overview.toolErrorRate)}
        </span>}
      </div>
      {data.databaseMessage && <p role="alert">{t("Database unavailable. ", "数据库不可用。")}{data.databaseMessage}</p>}
      {storage.ephemeral && <p role="alert">{storage.message}</p>}
      {!selected || data.missing ? (
        <Panel title={t("Batch unavailable", "无法定位批次")}>
          <p className={styles.blank}>{t("This link does not identify a unique result in the latest 250 records. Choose a saved batch or ", "此链接无法从最近 250 条记录中唯一定位结果。请选择已保存批次，或")}
            <Link href="/dashboard" className="ev-link">{t("open the latest results", "打开最新结果")}<ArrowRight size={14} /></Link></p>
        </Panel>
      ) : <>
        <section className={styles.verdict}>
          <Tag tone={singleMode ? "neutral" : verification.status === "PASS" ? "good" : verification.status === "FAIL" ? "bad" : "warn"}>
            {singleMode ? t("Single workflow", "单组运行") : verification.status}
          </Tag>
          <div>
            <strong>{singleMode ? singleComplete ? t("Run complete", "运行完成") : t("Check the run records", "请核对运行记录") : verification.title}</strong>
            {effect && <p>
              {t(
                `With ${names.draft_verifier.toLowerCase()}, scores rose on ${effect.improved} tasks, fell on ${effect.declined} and tied on ${effect.unchanged}.`,
                `${names.draft_verifier}组有 ${effect.improved} 题得分上升、${effect.declined} 题下降、${effect.unchanged} 题持平。`,
              )}{" "}
              {effect.interval95
                ? t("Paired 95% interval for the mean change", "平均分差的配对 95% 区间") + " " +
                  effect.interval95.map(v => signed(v * 100)).join(" ~ ") + t(" pp", " 个百分点")
                : t("One pair only.", "仅有一对样本。")}
            </p>}
            <p>{singleMode ? t("Run both workflows on the same tasks to compare scores and latency.", "请对同一批题运行两种工作流，再比较得分和耗时。") : data.productInsight}</p>
            {singleMode && selected.provider === "lab_sim" && <p>{t("Lab Sim estimates timing, usage and cost.", "Lab Sim 的时延、用量和费用均为估算值。")}</p>}
            {selected.language && locale !== selected.language && <p>{t("Recorded in Chinese. Switch languages before rerunning the original prompts.", "此批次为英文。复测原题前，请切换至英文。")}</p>}
          </div>
        </section>
        <div className={styles.panels}><ModeComparison data={data} /><Routing runs={runs} /></div>
        <Evidence data={data} runs={runs} />
        <TaskReview pairs={pairs} demo={demo} single={singleMode} labels={routeLabels(t)} routingPolicy={selected.routingPolicy} qualityGate={selected.qualityGate} capabilityRouting={selected.capabilityRouting} />
      </>}
      {data.recentRuns.length > 0 && <details className={"ev-panel " + styles.details}>
        <summary><History size={16} />{t("Recent runs across batches", "跨批次最近运行")}</summary>
        {data.recentRuns.map(row => <Link key={row.id} prefetch={false} className={styles.recent} href={"/runs/" + encodeURIComponent(row.id)}>
          <span>{row.name} · {workflowNames(t, row.routingPolicy, row.qualityGate, row.capabilityRouting)[row.mode]}</span>
          <span>{row.provider} · {date.format(new Date(row.createdAt))} UTC · {row.failed ? t("Failed", "失败")
            : row.judgeControlsPassed === false ? t("Needs review", "待复核") : pct(row.taskSuccessScore)}</span><ArrowRight size={14} />
        </Link>)}
      </details>}
    </div>
  );
}
