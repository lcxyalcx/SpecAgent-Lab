import { useState } from "react";
import Link from "next/link";
import { ArrowDown, Info } from "lucide-react";
import { useLocale } from "@/components/locale";
import type { Grade, Language } from "@/lib/suite/graded-types";
import release from "../../../public/benchmark/graded.json";
import { BoardFilters, BoardHeader, useBoardLinks } from "./board-controls";
import { RankingTable } from "./ranking-table";
import { downloadCsv } from "./labels";
import {
  GradedComparison,
  GradedModel,
  GradedRules,
  GradeSeparation,
  GradedVendors,
} from "./graded-details";
import { GradedTasks, grades } from "./graded-tasks";
import styles from "./leaderboard.module.css";
import css from "./graded.module.css";

// JSON imports widen interval tuples to arrays. Use the checked release's shape.
export type GradeReports = typeof release.reports;
export type GradeReport = GradeReports["all"]["all"];
export type GradeRow = GradeReport["rows"][number];
export type VendorReport = typeof release.vendor.all.all;
type Level = "all" | Grade;
type Tasks = "all" | Language;
type Metric =
  Grade | "score" | "feasibleScore" | "correctNone" | "escalation" | "mean" | "p95" | "tokens";

function exportRanking(rows: GradeRow[], metric: Metric, language: Tasks, level: Level) {
  const board = rows[0].team ? "teams" : "single";
  const { n, noSolution } = release.reports[language][level];
  downloadCsv(`graded-120-${language}-${level}-${board}.csv`, [
    [
      "language",
      "level",
      "rank_by",
      "rank",
      "board",
      "model",
      "tasks",
      "repeats",
      "accuracy_pct",
      "ci95_low_pct",
      "ci95_high_pct",
      "feasible_accuracy_pct",
      "infeasible_tasks",
      "infeasible_correct",
      "escalation_pct",
      "mean_ms",
      "p95_ms",
      "mean_tokens",
      "truncated_finals",
      "L1_pct",
      "L2_pct",
      "L3_pct",
      "compared_with",
      "accuracy_delta_pp",
      "delta_ci95_low_pp",
      "delta_ci95_high_pp",
      "mean_delta_ms",
      "tokens_delta",
      "recorded_at",
      "dataset_hash",
    ],
    ...rows.map((r) => [
      language,
      level,
      metric,
      r.rank,
      board,
      r.id,
      n,
      release.repeats,
      r.score,
      ...r.ci,
      r.feasibleScore,
      noSolution,
      r.correctNone,
      r.team ? r.escalation : null,
      r.mean,
      r.p95,
      r.tokens,
      r.truncated,
      r.levels.L1,
      r.levels.L2,
      r.levels.L3,
      r.vsSolo?.id,
      r.vsSolo?.score,
      r.vsSolo?.ci[0],
      r.vsSolo?.ci[1],
      r.vsSolo?.mean,
      r.vsSolo?.tokens,
      release.createdAt,
      release.datasetHash,
    ]),
  ]);
}

function value(row: GradeRow, metric: Metric) {
  return metric === "L1" || metric === "L2" || metric === "L3" ? row.levels[metric] : row[metric];
}

export default function GradedLeaderboard({
  teams,
  language,
  level,
}: {
  teams: boolean;
  language: Tasks;
  level: Level;
}) {
  const { t } = useLocale();
  const href = useBoardLinks("graded");
  const [metric, sort] = useState<Metric>("score");
  const { repeats, createdAt } = release;
  const reports = release.reports[language];
  const report = reports[level];
  const { n, rows, noSolution } = report;
  const singles = rows.filter((r) => !r.team);
  const combinations = rows.filter((r) => r.team);
  const board = teams ? combinations : singles;
  const titles = {
    all: t("All levels", "全部难度"),
    L1: t("Single item", "单件筛选"),
    L2: t("Revised constraints", "条件变更"),
    L3: t("Bundles", "组合采购"),
  };
  const subtitles = {
    all: t("Equal weights", "三档等权"),
    L1: t("3 turns · 5 items", "3 轮 · 5 选 1"),
    L2: t("6 turns · 8 items", "6 轮 · 8 选 1"),
    L3: t("8 turns · 9 bundles", "8 轮 · 9 种组合"),
  };
  const title = level === "all" ? titles.all : level + " · " + titles[level];
  type Column = { id: Metric; title: string; note: string; lower?: boolean };
  const columns: Column[] = [
    {
      id: "score",
      title: t("Accuracy", "正确率"),
      note: t(`Correct out of ${n * repeats} decisions`, `${n * repeats} 次决策中的正确比例`),
    },
  ];
  if (level === "all") {
    grades.forEach((g) =>
      columns.push({ id: g, title: g + " · " + titles[g], note: subtitles[g] }),
    );
  } else {
    columns.push(
      {
        id: "feasibleScore",
        title: t("Feasible", "有解选对率"),
        note: t("Accuracy when a solution exists", "只统计有解题的正确率"),
      },
      {
        id: "correctNone",
        title: t("No match", "无解答对"),
        note: t("Correctly answered NONE", "正确回答 NONE 的次数"),
      },
      {
        id: "p95",
        title: t("P95 (s)", "P95 (秒)"),
        note: t("95th percentile time", "耗时第 95 百分位数"),
        lower: true,
      },
    );
  }
  if (teams)
    columns.push({
      id: "escalation",
      title: t("Fallback", "兜底率"),
      note: t("Share sent to the second model", "由第二个模型重答的比例"),
      lower: true,
    });
  columns.push(
    {
      id: "mean",
      title: t("Mean (s)", "平均耗时 (秒)"),
      note: t("Mean time per decision", "平均每次决策耗时"),
      lower: true,
    },
    {
      id: "tokens",
      title: t("Tokens", "Token 数"),
      note: t("Mean input and output tokens per decision", "每次决策的平均输入和输出 token 总数"),
      lower: true,
    },
  );
  const lower = !!columns.find((c) => c.id === metric)?.lower;
  const order = board.sort((a, b) => (lower ? 1 : -1) * (value(a, metric) - value(b, metric)));
  const ranked = order.map((r) => ({
    ...r,
    rank: order.findIndex((other) => value(other, metric) === value(r, metric)) + 1,
  }));
  const scale =
    metric === "correctNone"
      ? noSolution * repeats
      : metric === "mean" || metric === "p95" || metric === "tokens"
        ? Math.max(...order.map((r) => value(r, metric)))
        : 100;
  function format(v: number, id: Metric) {
    if (id === "mean" || id === "p95") return (v / 1000).toFixed(2);
    if (id === "tokens") return v.toFixed(1);
    if (id === "correctNone") return v + "/" + noSolution * repeats;
    const pct = v.toFixed(2) + "%";
    if (id !== metric && (id === "L1" || id === "L2" || id === "L3")) {
      return (
        <span
          className={css.heat}
          style={{ backgroundColor: "rgba(74, 135, 108, " + v * 0.0024 + ")" }}
        >
          {pct}
        </span>
      );
    }
    return pct;
  }
  const tasks =
    language === "zh"
      ? t("Chinese", "中文")
      : language === "en"
        ? t("English", "英文")
        : t("Chinese and English", "中英合计");
  return (
    <div className={styles.page}>
      <BoardHeader
        run="graded"
        singles={singles.length}
        combinations={combinations.length}
        summary={t(
          `${tasks} · ${reports.L1.n} tasks per level · ${repeats} runs per task`,
          `${tasks}，每档 ${reports.L1.n} 道题，每题独立作答 ${repeats} 次。`,
        )}
        rules={<GradedRules />}
        download={() => exportRanking(ranked, metric, language, level)}
      />
      <section
        className={styles.panel}
        aria-label={teams ? t("Model teams", "模型组合榜") : t("Single models", "单模型榜")}
      >
        <nav className={css.levels} aria-label={t("Difficulty", "题目难度")}>
          {(["all", ...grades] as const).map((g) => (
            <Link
              key={g}
              href={href("level", g === "all" ? "" : g)}
              scroll={false}
              aria-current={level === g ? "page" : undefined}
            >
              <b>
                {g !== "all" && <span>{g}</span>}
                {titles[g]}
              </b>
              <small>{subtitles[g]}</small>
            </Link>
          ))}
        </nav>
        <div className={styles.controls}>
          <div className={css.context}>
            <strong>{t(`${n} tasks`, `${n} 题`)}</strong>
            <span>{t(`${noSolution} with no solution`, `含 ${noSolution} 道无解题`)}</span>
            <GradedTasks level={level} language={language} teams={teams} />
          </div>
          <BoardFilters run="graded" language={language} />
        </div>
        <div className={styles.caption}>
          <label>
            {t("Rank by", "排名依据")}
            <select value={metric} onChange={(e) => sort(e.target.value as Metric)}>
              {columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <a href="#graded-comparison" className={styles.compare}>
            {teams
              ? t("Team vs. solo", "组合与单模型对比")
              : t("Compare difficulty levels", "各档区分度")}
            <ArrowDown size={14} />
          </a>
          {teams && (
            <a href="#graded-vendors" className={styles.compare}>
              {t("Same vs. cross-vendor", "同厂与跨厂")} <ArrowDown size={14} />
            </a>
          )}
          <span>
            {t("Recorded", "采集于")} {createdAt.slice(0, 10)} UTC
          </span>
        </div>
        <RankingTable
          rows={ranked}
          teams={teams}
          columns={columns}
          metric={metric}
          lower={lower}
          sort={sort}
          scale={scale}
          keyFor={(r) => r.id}
          value={value}
          format={format}
          model={(row) => <GradedModel row={row} report={report} repeats={repeats} title={title} />}
        />
        <div className={styles.foot}>
          <Info size={15} />
          <span>
            {teams
              ? t(
                  "The first model’s choice is kept if it meets all constraints. Otherwise the second model answers independently. Times and tokens include both calls. ",
                  "首答满足全部硬约束就直接采纳，否则由箭头右侧模型独立重答。耗时和用量计入首答与兜底。",
                )
              : ""}
            {t(
              "The 95% intervals refer to accuracy. Tokens are averages per decision. Select a name for details.",
              "95% 区间对应正确率。Token 数为每次决策的平均用量。点击模型名可查看详情。",
            )}
          </span>
        </div>
      </section>
      {teams ? (
        <>
          <GradedComparison rows={ranked} title={title} />
          <GradedVendors report={release.vendor[language][level]} title={title} repeats={repeats} />
        </>
      ) : (
        <GradeSeparation reports={reports} language={language} />
      )}
    </div>
  );
}
