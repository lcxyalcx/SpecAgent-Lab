"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BoardFilters, BoardNote, BoardHeader, useBoardLinks } from "./board-controls";
import { RankingTable } from "./ranking-table";
import { HiddenLeaderboard } from "./hidden";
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

const GradedLeaderboard = dynamic(() => import("./graded"));
const AdaptiveLeaderboard = dynamic(() => import("./adaptive"));
const HybridLeaderboard = dynamic(() => import("./hybrid"));

type Column = { id: RankMetric; title: string; note: string; fixed?: boolean };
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
    requested === "graded" || requested === "adaptive" || requested === "hybrid"
      ? requested
      : !teams && requested === "legacy"
        ? "legacy"
        : requested === "challenge" || (!requested && search.has("weights"))
          ? "challenge"
          : requested === "frontier" || requested === "legacy"
            ? "frontier"
            : "hidden";
  const href = useBoardLinks(run);
  const legacy = run === "legacy";
  const frontier = run === "frontier";
  const chosen = search.get("tasks");
  const language = chosen === "en" || chosen === "zh" ? chosen : locale;
  const [scope, setScope] = useState<Scope>("all");
  const [sortBy, sort] = useState<RankMetric>("score");
  if (run === "graded" || run === "adaptive" || run === "hybrid") {
    const tasks = chosen === "en" || chosen === "zh" ? chosen : "all";
    const selected = search.get("level");
    const level = selected === "L1" || selected === "L2" || selected === "L3" ? selected : "all";
    if (run === "hybrid") {
      return <HybridLeaderboard teams={teams} language={tasks} level={level} />;
    }
    if (run === "adaptive") {
      return <AdaptiveLeaderboard teams={teams} language={tasks} level={level} />;
    }
    return (
      <GradedLeaderboard
        key={String(teams) + tasks + level}
        teams={teams}
        language={tasks}
        level={level}
      />
    );
  }
  if (run === "hidden") {
    const tasks = chosen === "en" || chosen === "zh" ? chosen : "all";
    return <HiddenLeaderboard key={String(teams) + tasks} teams={teams} language={tasks} />;
  }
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
      title: coreOnly ? t("Overall", "基础题通过率") : t("Core", "基础题"),
      note: t("Core 30 · 300 main turns", "Core 30 · 共 300 轮作答"),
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
      title: t("Joint pass", "进阶题配对通过率"),
      note: t(
        "Challenge 30 · Turn ten and edit both pass · 30 pairs",
        "进阶题第 10 轮和对照题都答对的比例，共 30 组",
      ),
    },
    {
      id: "early",
      title: t("T1–5", "前五轮"),
      note: t("First five turns · 150 decisions", "每题第 1–5 轮，共 150 次决策"),
    },
    {
      id: "late",
      title: coreOnly ? t("T6–10", "后五轮") : t("Core T6–10", "基础题后五轮"),
      note: t("Final five turns · 150 decisions", "每题第 6–10 轮，共 150 次决策"),
    },
    {
      id: "joint",
      title: coreOnly ? t("Joint pass", "两题均对") : t("Core joint", "基础题配对通过率"),
      note: t(
        "Both turn ten and the edit correct · 30 pairs",
        "第 10 轮和对照题都答对的比例，共 30 组",
      ),
    },
    {
      id: "solvable",
      title: t("Match", "有解题正确率"),
      note: t("Correct product when a match exists · 281 turns", "有解时选对商品，共 281 轮"),
    },
    {
      id: "abstain",
      title: t("No match", "无解题正确率"),
      note: t(
        "Correct abstention when no item qualifies · 19 turns",
        "无解时正确回答 NONE 的比例，共 19 轮",
      ),
    },
  ];
  const efficiency: Column[] = [
    {
      id: "calls",
      title: t("Calls / turn", "每轮调用次数"),
      note: t(`Mean API calls over ${decisions} turns`, `${decisions} 轮平均每轮调用 API 的次数`),
    },
    {
      id: "escalation",
      fixed: true,
      title: t("Fallback", "兜底率"),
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
      title: frontier ? t("Mean (ms)", "平均耗时 (ms)") : t("Mean time", "平均耗时"),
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
      title: t("Joint pass", "两题均对"),
      note: t(
        "Both turn 10 and the single edit pass · 32 pairs",
        "第 10 轮和对照题都答对的比例，共 32 组",
      ),
    },
    {
      id: "raw",
      title: t("Raw pass", "等权通过率"),
      note: t("All 128 decisions, equally weighted", "全部 128 轮等权统计"),
    },
    {
      id: "t10",
      title: t("Turn 10", "第 10 轮"),
      note: t("Turn 10 before the edit · 32 decisions", "第 10 轮通过率，共 32 题"),
    },
    {
      id: "contrast",
      title: t("Edit", "对照题"),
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
            "该品类通过率，共 " + counts[key] + " 轮基础题",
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
  const sortable = options.filter((column) => !column.fixed);
  const current = sortable.find((c) => c.id === sortBy) ?? sortable[0];
  const metric = current.id;
  const ranked = rankRows(models, metric);
  let rankNote = current.note;
  const compare = frontier && metric === "score" && ranked.length > 1;
  if (!frontier && metric === "score" && ranked.length > 1) {
    const gap = scoreRange(ranked.map((r) => valueFor(r, "score")));
    const coreGap = scoreRange(ranked.map((r) => r.overall * 100));
    rankNote = t(
      `First to last · ${gap} pts (Core only ${coreGap})`,
      `第一名与末名相差 ${gap} 分（仅比较基础题时相差 ${coreGap} 分）`,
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
      <BoardHeader
        run={run}
        coreOnly={coreOnly}
        onRunChange={() => {
          if (!categories) sort("score");
        }}
        singles={legacy ? archive.length : singles.length}
        combinations={combinations.length}
        summary={
          frontier
            ? t(
                "32 cross-store orders · 128 decisions · 32 paired edits",
                "32 道跨店采购题 · 128 次作答 · 32 组对照",
              )
            : legacy
              ? t(
                  "30 shopping tasks · 300 main turns · 30 contrast pairs",
                  "30 道购物题 · 300 轮基础题 · 30 组对照",
                )
              : t(
                  "300 core turns · 90 advanced turns · 30 advanced pairs",
                  "300 轮基础题 · 90 轮进阶题 · 30 组进阶对照",
                )
        }
        rules={<Rules language={language} legacy={legacy} scoring={scoring} />}
        download={ranked.length ? () => csv(ranked, metric, language, scoring) : undefined}
      />
      <section className={styles.panel} aria-label={teams ? teamTitle : singleTitle}>
        {teams && (
          <details className={styles.routing}>
            <summary>{t("Routing rules", "路由规则")}</summary>
            {frontier
              ? t(
                  "Luna answers first. At turn 4, the second model takes over for NONE or invalid codes. At turns 7 and 10 and after the edit, it always answers independently.",
                  "Luna 先答。第 4 轮只有在 Luna 返回 NONE 或组合码无效时才调用第二个模型。第 7 轮、第 10 轮和对照题都由第二个模型独立重答。",
                )
              : t(
                  "Luna answers first. In the first five turns, the second model takes over if Luna gives no valid product ID. From turn 6 it always answers independently.",
                  "Luna 先答。前五轮若未给出目录中的商品编号（含返回 NONE），由第二个模型重答。第 6 轮起，每轮都由第二个模型独立重答。",
                )}
          </details>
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
          <BoardFilters run={run} language={language}>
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
          </BoardFilters>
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
        <RankingTable
          replay={legacy ? undefined : frontier ? "frontier" : coreOnly ? "core" : "challenge"}
          rows={ranked}
          teams={teams}
          columns={columns}
          metric={metric}
          lower={lower}
          sort={sort}
          scale={scale}
          heatmap={categories}
          keyFor={(row) => row.model}
          value={valueFor}
          format={(score, id) =>
            frontier && (id === "latency" || id === "p95") ? Math.round(score) : display(score, id)
          }
          model={(row) => (
            <Model
              row={row}
              entry={series[row.model]}
              labels={labels}
              scoring={scoring}
              language={language}
              reference={teams ? singles.find((r) => r.model === row.live?.models[1]) : undefined}
            />
          )}
        />
        {!models.length && (
          <p className={styles.empty}>
            {t("No complete runs for this selection.", "没有符合筛选条件的完整记录。")}
          </p>
        )}
        <BoardNote>
          {legacy
            ? t(
                "Select a model to view its original results. Compare times within the same runtime.",
                "点击模型名可查看原始记录。比较耗时前，请先选择同一运行环境。",
              )
            : t(
                `Measured over ${decisions} turns. Times include network delays. Costs use standard API rates per 1,000 turns without cache discounts.`,
                `共统计 ${decisions} 轮，耗时含网络延迟。每千轮费用按 API 标准价格估算，不计缓存折扣。`,
              )}
          {teams &&
            t(
              " Open a team to compare it with the second model alone.",
              "点击组合名，可查看与第二个模型单独作答时的差距。",
            )}
        </BoardNote>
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
