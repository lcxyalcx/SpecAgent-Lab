"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowDown, ArrowUp, Box, Download, Info, Layers, Medal, Trophy } from "lucide-react";
import { useLocale } from "@/components/locale";
import { categoryLabels, zhCategoryLabels } from "@/lib/assessment/catalog";
import type { Locale } from "@/lib/locale";
import {
  applyWeights,
  lowerIsBetter,
  rankRows,
  valueFor,
  type LeaderRow,
  type RankMetric,
} from "@/lib/suite/leaderboard";
import { Model, Rules } from "./details";
import { LeaderComparison } from "./leader-comparison";
import { cloud, csv, seriesFor, display } from "./labels";
import { Trajectory } from "./trajectory";
import { scoringFor, Weighting } from "./weighting";
import styles from "./leaderboard.module.css";

type Column = { id: RankMetric; title: string; note: string };
type Scope = "all" | "local" | "api";

function scoreRange(points: number[]) {
  return (Math.max(...points) - Math.min(...points)).toFixed(2);
}

export function Leaderboard({
  data,
  counts,
}: {
  data: Record<Locale, LeaderRow[]>;
  counts: Record<string, number>;
}) {
  const { locale, t } = useLocale();
  const search = useSearchParams();
  const teams = search.get("board") === "teams";
  const requested = search.get("run");
  // Weight-only links predate Frontier. Never reinterpret their score components.
  const run =
    !teams && requested === "legacy"
      ? "legacy"
      : requested === "challenge" || (!requested && search.has("weights"))
        ? "challenge"
        : "frontier";
  const legacy = run === "legacy";
  const frontier = run === "frontier";
  const chosen = search.get("tasks");
  const language = chosen === "en" || chosen === "zh" ? chosen : locale;
  const [scope, setScope] = useState<Scope>("all");
  const [sortBy, sort] = useState<RankMetric>("score");
  const categories = sortBy.startsWith("category:");
  const scoring = scoringFor(legacy ? "core" : search.get("weights"), frontier);
  const coreOnly = !frontier && scoring.values.overall === 1;
  const { decisions } = scoring;
  const live = applyWeights(
    data[language].filter((r) => r.live && !!r.frontier === frontier),
    scoring.values,
  );
  const singles = live.filter((r) => r.live?.kind === "single");
  const combinations = live.filter((r) => r.live?.kind === "team");
  const archive = data[language].filter((r) => !r.live);
  const models = teams
    ? combinations
    : legacy
      ? archive.filter((r) => scope === "all" || cloud(r) === (scope === "api"))
      : singles;
  const series = seriesFor(models);
  const singleTitle = t("Single models", "单模型榜");
  const teamTitle = t("Model teams", "模型组合榜");
  const labels = locale === "zh" ? zhCategoryLabels : categoryLabels;
  function href(key: "board" | "run" | "tasks" | "weights", value: string) {
    const params = new URLSearchParams(search);
    if (value) params.set(key, value);
    else params.delete(key);
    if (key === "run") params.delete("weights");
    if (key === "weights") params.set("run", run);
    if (key === "board" && value === "teams" && legacy) {
      params.delete("weights");
      params.delete("run");
    }
    return "/leaderboard" + (params.size ? "?" + params.toString() : "");
  }
  const date = models
    .map((row) =>
      (coreOnly ? row.createdAt : (row.weighted?.createdAt ?? row.createdAt)).slice(0, 10),
    )
    .sort()
    .at(-1);
  const scoreColumn: Column = {
    id: "score",
    title: t("Score", "能力分"),
    note: t("Weighted pass rates · 0–100 points", "三项通过率加权，满分 100 分"),
  };
  const coreColumns: Column[] = [
    {
      id: "overall",
      title: coreOnly ? t("Overall", "主测通过率") : t("Core", "原主测"),
      note: t("Core 30 · 300 main turns", "Core 30 · 全部 300 个主测回合"),
    },
    {
      id: "advanced",
      title: t("Advanced", "进阶"),
      note: t(
        "Challenge 30 · Turns 3, 5 and 8 · 90 decisions",
        "进阶题第 3、5、8 轮通过率，共 90 轮",
      ),
    },
    {
      id: "paired",
      title: t("Joint pass", "进阶双过"),
      note: t(
        "Challenge 30 · Turn ten and edit both pass · 30 pairs",
        "进阶题第十轮与改题均通过，共 30 对",
      ),
    },
    {
      id: "early",
      title: t("T1–5", "前五轮"),
      note: t("First five turns · 150 decisions", "每题第 1–5 轮，共 150 次决策"),
    },
    {
      id: "late",
      title: coreOnly ? t("T6–10", "后五轮") : t("Core T6–10", "原后五轮"),
      note: t("Final five turns · 150 decisions", "每题第 6–10 轮，共 150 次决策"),
    },
    {
      id: "joint",
      title: coreOnly ? t("Joint pass", "对照双过") : t("Core joint", "原对照双过"),
      note: t("Both turn ten and the edit correct · 30 pairs", "第十轮与改题都答对，共 30 对"),
    },
    {
      id: "solvable",
      title: t("Match", "有解选对"),
      note: t("Correct product when a match exists · 281 turns", "有解时选对商品，共 281 轮"),
    },
    {
      id: "abstain",
      title: t("No match", "无解拒荐"),
      note: t("Correct abstention when no item qualifies · 19 turns", "无解时正确拒荐，共 19 轮"),
    },
  ];
  const efficiency: Column[] = [
    {
      id: "calls",
      title: t("Calls / turn", "每轮调用"),
      note: t(`Mean API calls over ${decisions} turns`, `${decisions} 轮平均每轮调用 API 的次数`),
    },
    {
      id: "escalation",
      title: t("Escalated", "升级率"),
      note: t(
        `Share of ${decisions} turns sent to the second model`,
        `${decisions} 轮中调用第二个模型的占比`,
      ),
    },
    {
      id: "cost",
      title: t("USD/1k", "美元/千轮"),
      note: t("Estimated USD per 1,000 turns", "每千轮的预估费用（美元）"),
    },
    {
      id: "latency",
      title: frontier ? t("Mean (ms)", "均值 (ms)") : t("Mean time", "平均耗时"),
      note: t(`Mean elapsed time across ${decisions} turns`, `${decisions} 轮平均耗时`),
    },
    {
      id: "p95",
      title: frontier ? "P95 (ms)" : t("P95", "P95 耗时"),
      note: t(`95th percentile across ${decisions} turns`, `${decisions} 轮耗时的第 95 百分位数`),
    },
  ];
  const frontierColumns: Column[] = [
    {
      id: "t4",
      title: t("Turn 4", "第 4 轮"),
      note: t("Turn 4 · 32 decisions", "第 4 轮通过率，共 32 题"),
    },
    {
      id: "t7",
      title: t("Turn 7", "第 7 轮"),
      note: t("Turn 7 · 32 decisions", "第 7 轮通过率，共 32 题"),
    },
    {
      id: "paired",
      title: t("Joint pass", "末轮双过"),
      note: t("Both turn 10 and the single edit pass · 32 pairs", "第十轮与改题都通过，共 32 对"),
    },
    {
      id: "raw",
      title: t("Raw pass", "原始通过率"),
      note: t("All 128 decisions, equally weighted", "全部 128 轮等权统计"),
    },
    {
      id: "t10",
      title: t("Turn 10", "第 10 轮"),
      note: t("Turn 10 before the edit · 32 decisions", "改题前第 10 轮通过率，共 32 题"),
    },
    {
      id: "contrast",
      title: t("Edit", "改题"),
      note: t("One changed condition · 32 decisions", "只改一个条件后的通过率，共 32 题"),
    },
  ];
  const byCategory: Column[] = Object.keys(
    frontier ? (models[0]?.categories ?? counts) : counts,
  ).map((key) => ({
    id: `category:${key}`,
    title: labels[key],
    note: frontier
      ? t("Weighted pass rate · 4 tasks per category", "该品类加权通过率，每类 4 题")
      : coreOnly
        ? t(
            "Pass rate · " + counts[key] + " main turns",
            "该品类通过率，共 " + counts[key] + " 轮主测",
          )
        : t("Weighted pass rate in this category", "该品类加权通过率"),
  }));
  const options = categories
    ? byCategory
    : [scoreColumn, ...(frontier ? frontierColumns : coreColumns), ...efficiency].filter(
        ({ id }) => {
          if (id === "score" || id === "advanced" || id === "paired") return !coreOnly;
          if (id === "escalation") return teams;
          if (id === "calls" || id === "cost") return !legacy;
          if (id === "early" || id === "solvable" || id === "abstain") return legacy;
          return true;
        },
      );
  const columns = options.filter(
    ({ id }) => coreOnly || id === sortBy || !["late", "joint", "t10", "contrast"].includes(id),
  );
  const sortable = options.filter((column) => column.id !== "escalation");
  const current = sortable.find((c) => c.id === sortBy) ?? sortable[0];
  const metric = current.id;
  const ranked = rankRows(models, metric);
  let rankNote = current.note;
  const compare = frontier && metric === "score" && ranked.length > 1;
  if (!frontier && metric === "score" && ranked.length > 1) {
    const gap = scoreRange(ranked.map((r) => valueFor(r, "score")));
    const coreGap = scoreRange(ranked.map((r) => r.overall * 100));
    rankNote = t(
      `Top to bottom · ${gap} pts (Core alone ${coreGap})`,
      `首尾差 ${gap} 分（原主测 ${coreGap} 分）`,
    );
  }
  const lower = lowerIsBetter(metric);
  const scale = lower
    ? Math.max(Number.EPSILON, ...models.map((r) => valueFor(r, metric)))
    : metric === "score"
      ? 100
      : 1;
  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <div className={styles.kicker}>
            <Trophy size={15} />{" "}
            {frontier ? "Frontier 32" : legacy ? "Core 30" : "Core 30 + Challenge 30"}{" "}
            <span>/</span> SpecAgent Lab
          </div>
          <h1>{t("Model leaderboard", "模型榜单")}</h1>
          <p>
            {frontier
              ? t(
                  "32 cross-store orders · 128 decisions · 32 paired edits",
                  "32 道跨店组合采购题 · 128 轮决策 · 32 组对照",
                )
              : legacy
                ? t(
                    "30 shopping tasks · 300 main turns · 30 contrast pairs",
                    "30 道购物任务 · 300 轮主测 · 30 组对照",
                  )
                : t(
                    "300 core turns · 90 advanced turns · 30 advanced pairs",
                    "300 轮原主测 · 90 轮进阶题 · 30 组进阶对照",
                  )}
          </p>
        </div>
        <div className={styles.actions}>
          <Rules language={language} legacy={legacy} scoring={scoring} />
          <button
            className={styles.action}
            disabled={!ranked.length}
            onClick={() => csv(ranked, metric, language, scoring)}
          >
            <Download size={16} />
            {t("Export CSV", "导出 CSV")}
          </button>
        </div>
      </header>

      <nav className={styles.boards} aria-label={t("Leaderboards", "榜单类型")}>
        <Link href={href("board", "")} scroll={false} aria-current={!teams ? "page" : undefined}>
          <Box size={18} aria-hidden />
          {singleTitle}
          <span aria-hidden>{legacy ? archive.length : singles.length}</span>
        </Link>
        <Link
          href={href("board", "teams")}
          scroll={false}
          aria-current={teams ? "page" : undefined}
        >
          <Layers size={19} aria-hidden />
          {teamTitle}
          <span aria-hidden>{combinations.length}</span>
        </Link>
      </nav>
      <section className={styles.panel} aria-label={teams ? teamTitle : singleTitle}>
        {teams && (
          <p className={styles.routing}>
            {frontier
              ? t(
                  "Luna goes first. The second model answers independently from turn 6 onward, or earlier if Luna returns NONE or an invalid bundle code.",
                  "Luna 先答。第 6 轮起，或此前 Luna 返回 NONE 或无效组合码时，第二个模型独立重答。",
                )
              : t(
                  "Luna answers first. The second model answers independently from turn 6 onward, or earlier if Luna gives no catalog SKU.",
                  "Luna 先答。第 6 轮起，或前五轮未返回目录内商品编号时（含 NONE），第二个模型独立重答。",
                )}
          </p>
        )}
        <div className={styles.controls}>
          <div className={styles.switch} role="group" aria-label={t("Breakdown", "榜单维度")}>
            <button aria-pressed={!categories} onClick={() => sort("score")}>
              {legacy ? t("Overall", "综合表现") : t("Overview", "综合表现")}
            </button>
            <button aria-pressed={categories} onClick={() => sort(byCategory[0].id)}>
              {t("By category", "分品类")}
            </button>
          </div>
          <div className={styles.filters}>
            <label>
              {t("Tasks", "题目语言")}
              <select
                value={language}
                onChange={(e) =>
                  window.history.replaceState(null, "", href("tasks", e.target.value))
                }
              >
                <option value="zh">{t("Chinese", "中文")}</option>
                <option value="en">{t("English", "英文")}</option>
              </select>
            </label>
            <label>
              {t("Runs", "评测批次")}
              <select
                value={run}
                onChange={(e) => {
                  window.history.replaceState(null, "", href("run", e.target.value));
                  if (!categories) sort("score");
                }}
              >
                <option value="frontier">Frontier 32</option>
                <option value="challenge">Core + Challenge 30</option>
                {!teams && <option value="legacy">{t("Legacy runs", "历史实测")}</option>}
              </select>
            </label>
            {legacy && (
              <label>
                {t("Runtime", "运行环境")}
                <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
                  <option value="all">{t("All", "全部")}</option>
                  <option value="local">{t("Local", "本地")}</option>
                  <option value="api">{t("Cloud API", "云端 API")}</option>
                </select>
              </label>
            )}
          </div>
        </div>
        {!legacy && (
          <Weighting
            scoring={scoring}
            choose={(value) => {
              window.history.replaceState(
                null,
                "",
                href("weights", value === "standard" || value === "frontier" ? "" : value),
              );
              if (!categories) sort("score");
            }}
          />
        )}
        <div className={styles.caption}>
          <label>
            {t("Rank by", "排名依据")}
            <select value={metric} onChange={(e) => sort(e.target.value as RankMetric)}>
              {sortable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          {compare ? (
            <LeaderComparison first={ranked[0]} second={ranked[1]} scoring={scoring} />
          ) : (
            <p aria-live="polite">
              {rankNote} ·{" "}
              {lower ? t("Lower is better", "越低越好") : t("Higher is better", "越高越好")}
            </p>
          )}
          <span>
            {legacy && (
              <>
                {models.length} {t("models", "款模型")} ·{" "}
              </>
            )}
            {date && (
              <>
                {t("Recorded", "采集于")} {date} UTC
              </>
            )}
          </span>
        </div>
        <table className={styles.table} data-teams={teams} data-columns={columns.length}>
          <thead>
            <tr>
              <th scope="col">{t("Rank", "排名")}</th>
              <th scope="col">
                {teams ? t("First → second model", "首答模型 → 升级模型") : t("Model", "模型")}
              </th>
              {columns.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={metric === c.id ? (lower ? "ascending" : "descending") : undefined}
                >
                  {c.id === "escalation" ? (
                    <span title={c.note}>{c.title}</span>
                  ) : (
                    <button onClick={() => sort(c.id)} title={c.note}>
                      {c.title}
                      {metric === c.id && (lower ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ranked.map((row) => (
              <tr key={row.model}>
                <td className={styles.rank}>
                  <span data-place={row.rank}>
                    {row.rank <= 3 && <Medal size={18} aria-hidden />}
                    {row.rank}
                  </span>
                </td>
                <th scope="row">
                  <Model
                    row={row}
                    entry={series[row.model]}
                    labels={labels}
                    scoring={scoring}
                    language={language}
                    reference={
                      teams ? singles.find((r) => r.model === row.live?.models[1]) : undefined
                    }
                  />
                </th>
                {columns.map((c) => {
                  const score = valueFor(row, c.id);
                  const active = metric === c.id;
                  return (
                    <td key={c.id} data-active={active}>
                      <span className={styles.cellLabel}>{c.title}</span>
                      <strong
                        style={
                          categories && !active
                            ? { backgroundColor: "rgba(93, 132, 109, " + score * 0.2 + ")" }
                            : undefined
                        }
                      >
                        {frontier && (c.id === "latency" || c.id === "p95")
                          ? Math.round(score)
                          : display(score, c.id)}
                      </strong>
                      {active && (
                        <span aria-hidden className={styles.track}>
                          <i style={{ width: (score / scale) * 100 + "%" }} />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!models.length && (
          <p className={styles.empty}>
            {t("No complete runs for this selection.", "当前筛选条件下暂无完整实测。")}
          </p>
        )}
        <div className={styles.foot}>
          <Info size={15} />
          <span>
            {legacy
              ? t(
                  "Open a model for the original run. Compare times within the same runtime.",
                  "点击模型名查看原始记录。比较耗时请筛选相同的运行环境。",
                )
              : t(
                  `Timing, calls and cost cover ${decisions} turns. Prices use standard API rates per 1,000 turns without cache discounts. Time includes network latency.`,
                  `耗时、调用和费用统计 ${decisions} 轮。按 API 标准单价估算每千轮费用，不计缓存折扣。耗时含网络延迟。`,
                )}
            {teams &&
              t(
                " Open a team to compare it with the second model alone.",
                "点击组合名可与第二个模型单独运行时对比。",
              )}
          </span>
        </div>
      </section>
      {models.length > 0 && (frontier || scoring.values.overall > 0) && (
        <Trajectory
          key={run + language + (teams ? "teams" : legacy ? scope : "single")}
          rows={models}
          series={series}
        />
      )}
    </div>
  );
}
