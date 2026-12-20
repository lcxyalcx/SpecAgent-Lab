"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, RotateCcw, Columns2 } from "lucide-react";
import { sameExperiment } from "@/lib/replay/match";
import { replayHref } from "@/lib/replay/links";
import { useLocale } from "@/components/locale";
import { Action, Panel, Pick, Tag } from "@/components/studio/ui";
import { formatCategory, MAX_BENCHMARK_TASKS } from "@/lib/benchmark/task-categories";
import type { ReportRun, TaskPair, TurnRoute } from "@/lib/dashboard/types";
import { workflowNames } from "@/lib/dashboard/routing";
import styles from "./report.module.css";

const signed = (v: number, digits: number) => (v > 0 ? "+" : "") + v.toFixed(digits);

export function TaskReview({
  activeRoute,
  clearRoute,
  pairs,
  demo,
  single,
  labels,
  routingPolicy,
  qualityGate,
  capabilityRouting,
}: {
  activeRoute: TurnRoute | null;
  clearRoute: () => void;
  pairs: TaskPair[];
  demo: boolean;
  single: boolean;
  labels: Record<TurnRoute, string>;
  routingPolicy?: "difficulty";
  qualityGate?: boolean;
  capabilityRouting?: boolean;
}) {
  const { t, locale } = useLocale();
  const runHref = (r: ReportRun) =>
    (demo ? "/runs/demo-run?sample=" : "/runs/") + encodeURIComponent(r.id);
  const names = workflowNames(t, routingPolicy, qualityGate, capabilityRouting);
  const [filter, setFilter] = useState("all");
  const [domain, setDomain] = useState("");
  const issues = {
    failed: t("Run failed", "运行失败"),
    missing: t("Missing run", "缺失记录"),
    duplicate: t("Duplicate run", "重复记录"),
    unmatched: t("Unmatched", "不可配对"),
    scoring: t("Check scoring", "核对评分"),
    tool: t("Tool error", "工具错误"),
    fallback: t("Workflow fallback", "流程回退"),
  };
  const groups = [...new Set(pairs.map((pair) => pair.category).filter(Boolean))];
  const scoped = pairs.filter((p) => !domain || p.category === domain);
  const filters = [
    { key: "all", label: t("All", "全部"), rows: scoped },
    ...(qualityGate
      ? [
          {
            key: "rescue",
            label: t("Large-model retries", "大模型重答"),
            rows: scoped.filter((p) => p.runs.some((r) => r.routes.includes("rescue"))),
          },
        ]
      : []),
    ...(capabilityRouting
      ? [
          {
            key: "flagged",
            label: t("Final answer flagged", "最终回答仍有风险"),
            rows: scoped.filter((p) => p.runs.some((r) => r.finalRiskTurns?.length)),
          },
        ]
      : []),
    ...(single
      ? []
      : [
          {
            key: "lower",
            label: t("Lower score", "得分下降"),
            rows: scoped.filter((p) => (p.scoreDelta ?? 0) < 0),
          },
          {
            key: "slower",
            label: t("Slower", "耗时增加"),
            rows: scoped.filter((p) => (p.latencyDeltaMs ?? 0) > 0),
          },
        ]),
    {
      key: "issues",
      label: t("Check evidence", "需复核"),
      rows: scoped.filter((p) => p.issues.length),
    },
  ];
  const shown = filters.find((item) => item.key === filter)?.rows ?? scoped;
  const external = shown.some((p) => p.taskId && p.retestable === false);
  const ids = shown.flatMap((p) => (p.taskId && p.retestable !== false ? [p.taskId] : []));
  const chunks = Array.from({ length: Math.ceil(ids.length / MAX_BENCHMARK_TASKS) }, (_, i) =>
    ids.slice(i * MAX_BENCHMARK_TASKS, (i + 1) * MAX_BENCHMARK_TASKS),
  );

  function score(row: ReportRun, title: string) {
    const content = (
      <>
        {row.failed
          ? t("Failed", "失败")
          : row.judgeControlsPassed === false
            ? t("Needs review", "待复核")
            : (row.taskSuccessScore * 100).toFixed(1) + "%"}
        <ArrowUpRight size={12} />
      </>
    );
    const mode = names[row.mode];
    return (
      <div key={row.id}>
        <Link
          className="ev-link"
          href={runHref(row)}
          prefetch={false}
          aria-label={title + " · " + mode}
        >
          {content}
        </Link>
        <small>
          {(row.latencyMs / 1000).toFixed(2)} s · {row.turnCount ?? "—"} {t("turns", "轮")}
        </small>
      </div>
    );
  }

  return (
    <Panel
      title={single ? t("Task runs", "逐题记录") : t("Paired tasks", "逐题对照")}
      actions={
        <div className="ev-row ev-wrap">
          {groups.length > 1 && (
            <Pick aria-label={t("Domain", "领域")} value={domain} onPick={setDomain}>
              <option value="">{t("All domains", "全部领域")}</option>
              {groups.map((group) => (
                <option key={group} value={group}>
                  {formatCategory(group, locale)}
                </option>
              ))}
            </Pick>
          )}
          {chunks.map((group, i) => (
            <Link
              key={i}
              className="ev-btn"
              prefetch={false}
              href={"/benchmark?tasks=" + group.join(",")}
            >
              <RotateCcw size={13} />
              {t("Retest ", "复测 ")}
              {chunks.length > 1
                ? i * MAX_BENCHMARK_TASKS + 1 + "–" + (i * MAX_BENCHMARK_TASKS + group.length)
                : t(group.length + (group.length === 1 ? " task" : " tasks"), group.length + " 题")}
            </Link>
          ))}
        </div>
      }
    >
      <div className={styles.filters}>
        {activeRoute && (
          <Action quiet className={styles.clear} onClick={clearRoute}>
            {labels[activeRoute]} ×
          </Action>
        )}
        {filters.map((f) => (
          <Action
            key={f.key}
            quiet
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label} · {f.rows.length}
          </Action>
        ))}
      </div>
      {!shown.length ? (
        <p role="status" className={styles.blank}>
          {t("No tasks match this filter.", "没有符合条件的任务。")}
        </p>
      ) : (
        <div className="ev-scroll">
          <table className={styles.tasks}>
            <thead>
              <tr>
                <th>{t("Task", "任务")}</th>
                <th>
                  {routingPolicy
                    ? t("Route by turn", "逐轮路由")
                    : t("Draft path by turn", "逐轮草稿处理")}
                </th>
                <th>{names.baseline}</th>
                <th>{names.draft_verifier}</th>
                {!single && (
                  <>
                    <th>{t("Score Δ", "得分变化")}</th>
                    <th>{t("Latency Δ", "耗时变化")}</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const drafts = p.runs.filter((r) => r.mode === "draft_verifier");
                const baselines = p.runs.filter((r) => r.mode === "baseline");
                const draft = drafts.length === 1 ? drafts[0] : undefined;
                return (
                  <tr key={p.taskId ?? p.title}>
                    <td>
                      <strong>
                        <span className={styles.index}>{pairs.indexOf(p) + 1}</span>
                        {p.title}
                      </strong>
                      <small>{formatCategory(p.category, locale)}</small>
                      {p.matched &&
                        draft &&
                        baselines[0] &&
                        sameExperiment(baselines[0], draft) && (
                          <Link
                            className={styles.paired}
                            prefetch={false}
                            aria-label={t("Compare turns", "逐轮对比") + " · " + p.title}
                            href={replayHref({
                              run: demo ? "demo" : "saved",
                              anchor: draft.id,
                              lang: demo ? locale : undefined,
                            })}
                          >
                            <Columns2 size={13} />
                            {t("Compare turns", "逐轮对比")}
                          </Link>
                        )}
                      {p.issues.map((issue) => (
                        <Tag key={issue} tone="warn">
                          {issues[issue]}
                        </Tag>
                      ))}
                      {!!draft?.finalRiskTurns?.length && (
                        <Tag tone="warn">
                          {t("Final answer flagged · ", "最终回答仍有风险 · 第 ")}
                          {draft.finalRiskTurns.join(", ")}
                          {t("", " 轮")}
                        </Tag>
                      )}
                    </td>
                    <td>
                      <div className={styles.turns}>
                        {!draft?.routes.length
                          ? "—"
                          : draft.routes.map((route, i) => {
                              const label =
                                p.title +
                                " · " +
                                t("Turn " + (i + 1), "第 " + (i + 1) + " 轮") +
                                " · " +
                                labels[route];
                              return (
                                <Link
                                  key={i}
                                  href={runHref(draft) + "#turn-" + (i + 1)}
                                  prefetch={false}
                                  aria-label={label}
                                  title={label}
                                  data-route={route}
                                  data-dim={activeRoute !== null && activeRoute !== route}
                                >
                                  {i + 1}
                                </Link>
                              );
                            })}
                      </div>
                    </td>
                    <td data-label={names.baseline}>
                      {baselines.length ? baselines.map((row) => score(row, p.title)) : "—"}
                    </td>
                    <td data-label={names.draft_verifier}>
                      {drafts.length ? drafts.map((row) => score(row, p.title)) : "—"}
                    </td>
                    {!single && (
                      <>
                        <td
                          data-label={t("Score Δ", "得分变化")}
                          className={!p.scoreDelta ? "" : p.scoreDelta < 0 ? "ev-down" : "ev-up"}
                        >
                          {p.scoreDelta == null
                            ? "—"
                            : signed(p.scoreDelta * 100, 1) + t(" pp", " 个百分点")}
                        </td>
                        <td
                          data-label={t("Latency Δ", "耗时变化")}
                          className={
                            !p.latencyDeltaMs ? "" : p.latencyDeltaMs > 0 ? "ev-down" : "ev-up"
                          }
                        >
                          {p.latencyDeltaMs == null ? "—" : signed(p.latencyDeltaMs, 0) + " ms"}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <details className={"ev-foot " + styles.info}>
        <summary>{t("Run details and retesting", "查看记录与复测")}</summary>
        {t(
          "Open a score for the full run or a turn for the decision. ",
          "点击得分查看完整对话，点击轮次查看当轮处理过程。",
        )}
        {external &&
          t(
            "Tasks outside the library can be rerun from their original task file. ",
            "题库外的任务请用原始题目文件复测。",
          )}
        {!!ids.length &&
          (capabilityRouting
            ? t(
                "Retesting selects task IDs only. Choose a live provider and Capability routing.",
                "复测只保留题号。请配置真实模型服务并选择「胜任判断与双模型质检」。",
              )
            : qualityGate
              ? t(
                  "Retesting selects task IDs only. Choose a live provider and Quality-gated routing.",
                  "复测只保留题号。请配置真实模型服务并选择「质检动态路由」。",
                )
              : routingPolicy === "difficulty"
                ? t(
                    "Retesting selects these task IDs only. Configure a live provider and enable difficulty routing in the batch settings.",
                    "复测只保留题号。请在批量测试中配置真实模型服务并勾选按难度路由。",
                  )
                : t(
                    "Retesting selects the visible task IDs in the current library. Review the language and model settings before starting.",
                    "复测会选中筛选后仍在题库中的题目。开始前请核对语言和模型设置。",
                  ))}
      </details>
    </Panel>
  );
}
