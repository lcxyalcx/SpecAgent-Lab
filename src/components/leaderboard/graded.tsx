import Link from "next/link";
import { ArrowDown, ArrowRight } from "lucide-react";
import { useLocale } from "@/components/locale";
import type { Grade, Language } from "@/lib/suite/graded-types";
import release from "../../../public/benchmark/graded-expanded.json";
import { recordedAt, RetestNote } from "./retest";
import {
  BoardFilters,
  BoardNote,
  SortPicker,
  useBoardMetric,
  BoardHeader,
  useBoardLinks,
} from "./board-controls";
import { RankingTable } from "./ranking-table";
import { downloadCsv } from "./labels";
import {
  GradedComparison,
  GradedModel,
  GradedRules,
  GradeSeparation,
  GradedVendors,
} from "./graded-details";
import { GradedTasks } from "./graded-tasks";
import { Difficulty, grades, useDifficulty } from "./difficulty";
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
      "record_hash",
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
      recordedAt(release, r.id),
      release.datasetHash,
      release.recordHash,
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
  const { repeats, createdAt } = release;
  const reports = release.reports[language];
  const report = reports[level];
  const { n, rows, noSolution } = report;
  const singles = rows.filter((r) => !r.team);
  const combinations = rows.filter((r) => r.team);
  const board = teams ? combinations : singles;
  const { titles, subtitles } = useDifficulty();
  const title = level === "all" ? titles.all : level + " · " + titles[level];
  type Column = { id: Metric; title: string; note: string; lower?: boolean };
  const columns: Column[] = [
    {
      id: "score",
      title: t("Accuracy", "正确率"),
      note: t(`Correct out of ${n * repeats} decisions`, `${n * repeats} 次作答中答对的比例`),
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
        title: t("Feasible", "有解题正确率"),
        note: t("Accuracy when a solution exists", "只统计有解题的正确率"),
      },
      {
        id: "correctNone",
        title: t("No match", "无解题答对次数"),
        note: t("Correctly answered NONE", "无解题中正确回答 NONE 的次数 / 无解题作答总次数"),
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
      note: t("Mean time per decision", "每次作答的平均耗时"),
      lower: true,
    },
    {
      id: "tokens",
      title: t("Tokens", "Token 数"),
      note: t("Mean input and output tokens per decision", "每次作答平均使用的输入和输出 token 总数"),
      lower: true,
    },
  );
  const [metric, sort] = useBoardMetric(columns);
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
          style={{ backgroundColor: "rgba(74, 135, 108, " + v * 0.0013 + ")" }}
        >
          {pct}
        </span>
      );
    }
    return pct;
  }
  return (
    <div className={styles.page}>
      <BoardHeader
        run="graded"
        singles={singles.length}
        combinations={combinations.length}
        summary={t(
          `${n} tasks · ${repeats} runs each · ${noSolution} without a match`,
          `${n} 题 · 每题 ${repeats} 次 · ${noSolution} 道无解题`,
        )}
        recorded={createdAt}
        browse={<GradedTasks level={level} teams={teams} language={language} />}
        rules={<GradedRules release={release} />}
        download={() => exportRanking(ranked, metric, language, level)}
      />
      <section
        className={styles.panel}
        aria-label={teams ? t("Model teams", "模型组合榜") : t("Single models", "单模型榜")}
      >
        <RetestNote release={release} />
        <div className={styles.controls}>
          <Difficulty run="graded" level={level} />
          <BoardFilters run="graded" language={language} expandable>
            <SortPicker columns={columns} metric={metric} sort={sort} />
          </BoardFilters>
        </div>
        <RankingTable
          replay="graded"
          primary={["score", "mean", "tokens", "escalation"]}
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
        <div className={styles.caption}>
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
          <Link className={styles.compare} href={href("run", "adaptive")} scroll={false}>
            {t("Route 120", "Route 120")} <ArrowRight size={14} />
          </Link>
        </div>
        <BoardNote>
          {teams
            ? t(
                "The first model’s choice is kept if it meets all constraints. Otherwise the second model answers independently. Times and tokens include both calls. ",
                "首答选出的商品符合要求就直接采纳。若回答无解、格式有误或商品不符合要求，则由箭头右侧的模型重新作答。两次调用的耗时和用量都计入总数。",
              )
            : ""}
          {t(
            "The 95% intervals refer to accuracy. Tokens are averages per decision. Select a name for details.",
            "表中区间为正确率的 95% 置信区间。Token 数按每次作答的平均用量计算。点击模型名查看详情。",
          )}
        </BoardNote>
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
