import { useState } from "react";
import { ArrowDown, Info } from "lucide-react";
import { useLocale } from "@/components/locale";
import type { Pair, Row } from "@/lib/suite/hidden-analysis";
import type { VendorComparison } from "@/lib/suite/vendor-comparison";
import hidden from "../../../public/benchmark/hidden.json";
import { BoardFilters, BoardHeader } from "./board-controls";
import { RankingTable } from "./ranking-table";
import { downloadCsv } from "./labels";
import { HiddenComparison, HiddenModel, HiddenRules, providerFor } from "./hidden-details";
import { VendorPanel } from "./vendor-panel";
import styles from "./leaderboard.module.css";

export type HiddenRow = Omit<Row, "ci" | "rank" | "tokens"> & {
  none?: number;
  correctNone?: number;
  feasibleHits?: number;
  reasons?: Record<"incomplete" | "invalid" | "none" | "infeasible" | "improvable", number>;
  ci: number[];
  rank: number | null;
  tokens?: number;
};
export type HiddenPair = Omit<Pair, "ci" | "adjusted"> & { ci: number[]; adjusted: number[] };
type Tasks = keyof typeof hidden.reports;
type View = "overview" | "tasks" | "runs";
type Column = {
  id: string;
  title: string;
  note: string;
  value: (row: HiddenRow) => number | null;
  lower?: boolean;
};

function exportRanking(rows: HiddenRow[], metric: string, language: Tasks) {
  const board = rows[0].team ? "teams" : "single";
  const buckets = [...rows[0].groups, ...rows[0].sizes];
  downloadCsv(`frontier-100-${language}-${board}-leaderboard.csv`, [
    [
      "language",
      "rank_by",
      "rank",
      "board",
      "model",
      "tasks",
      "repeats",
      "accuracy_pct",
      "ci95_low_pct",
      "ci95_high_pct",
      "always_correct_pct",
      "mixed_pct",
      "escalation_pct",
      "mean_ms",
      "p95_ms",
      "usd_per_1000",
      "mean_tokens",
      "provider",
      "truncated_finals",
      "feasible_correct",
      "infeasible_correct",
      "answered_none",
      ...rows[0].rounds.map((_, i) => `run_${i + 1}_pct`),
      ...buckets.map((g) => `accuracy_${g.name}_pct`),
      "recorded_at",
      "dataset_hash",
    ],
    ...rows.map((row) => [
      language,
      metric,
      row.rank,
      board,
      row.id,
      hidden.reports[language].n,
      hidden.repeats,
      row.score,
      ...row.ci,
      row.stable,
      row.variable,
      row.team ? row.escalation : undefined,
      row.mean,
      row.p95,
      row.cost,
      row.tokens,
      providerFor(row.name),
      row.truncated,
      row.feasibleHits,
      row.correctNone,
      row.none,
      ...row.rounds,
      ...buckets.map((g) => [...row.groups, ...row.sizes].find((b) => b.name === g.name)!.score),
      hidden.createdAt,
      hidden.datasetHash,
    ]),
  ]);
}

function format(value: number, id: string) {
  if (id === "cost") return "$" + value.toFixed(2);
  if (id === "mean" || id === "p95") return (value / 1000).toFixed(2);
  return Number(value.toFixed(2)) + "%";
}

export function HiddenLeaderboard({ teams, language }: { teams: boolean; language: Tasks }) {
  const { t } = useLocale();
  const [view, setView] = useState<View>("overview");
  const [sortBy, sort] = useState("score");
  const [pairIndex, setPair] = useState(0);
  const { n, rows, pairs }: { n: number; rows: HiddenRow[]; pairs: HiddenPair[] } =
    hidden.reports[language];
  const { repeats, createdAt } = hidden;
  const singles = rows.filter((r) => !r.team);
  const combinations = rows.filter((r) => r.team);
  const models = teams ? combinations : singles;
  const { vendor } = hidden as typeof hidden & { vendor?: VendorComparison };
  const comparison = teams && vendor?.[language];
  const boardPairs = pairs.filter((pair) => models.some((row) => row.id === pair.a));
  const first = boardPairs[0];
  const sample = models[0];
  if (!sample || !first) return <p>{t("Results pending.", "评测结果待发布。")}</p>;
  const groupLabels: Record<string, string> = {
    budget: t("Budget", "预算"),
    priority: t("Priority", "优先级"),
    capacity: t("Load", "载荷"),
    store: t("Store", "店铺"),
    rollback: t("Rollback", "条件回退"),
  };
  const score: Column = {
    id: "score",
    title: t("Accuracy", "正确率"),
    note: t(
      `Correct final answers out of ${n * repeats}`,
      `共 ${n * repeats} 次作答，按答对的比例排名`,
    ),
    value: (r) => r.score,
  };
  const consistency: Column[] = [
    {
      id: "stable",
      title: t("Always right", "每次都对"),
      note: t(`Share of ${n} tasks answered correctly every time`, `${n} 题中每次都答对的比例`),
      value: (r) => r.stable,
    },
    {
      id: "variable",
      title: t("Mixed", "有对有错"),
      note: t(
        "Tasks with both correct and incorrect answers",
        "同一道题在复测中有时答对、有时答错的比例",
      ),
      value: (r) => r.variable,
      lower: true,
    },
  ];
  const views: Record<View, string> = {
    overview: t("Overview", "综合表现"),
    tasks: t("By task", "按题型"),
    runs: t("By run", "按复测轮次"),
  };
  const overview: Column[] = [
    score,
    ...consistency,
    {
      id: "escalation",
      title: t("Fallback", "兜底率"),
      note: t("Share sent to the second model", "由第二个模型重新作答的比例"),
      value: (r) => r.escalation,
      lower: true,
    },
    {
      id: "mean",
      title: t("Mean (s)", "平均耗时 (秒)"),
      note: t("Mean time per answer", "每次作答的平均耗时"),
      value: (r) => r.mean,
      lower: true,
    },
    {
      id: "p95",
      title: t("P95 (s)", "P95 (秒)"),
      note: t("95th percentile of time per answer", "作答耗时的第 95 百分位数"),
      value: (r) => r.p95,
      lower: true,
    },
    {
      id: "cost",
      title: t("USD/1k", "美元/千次"),
      note: t("Estimated cost per 1,000 answers", "每千次作答的预估费用"),
      value: (r) => r.cost,
      lower: true,
    },
  ];
  const tasks: Column[] = [score];
  for (const group of ["groups", "sizes"] as const) {
    for (const { name, n: count } of sample[group]) {
      const title = groupLabels[name] ?? t(`${name} kits`, `${name} 种组合`);
      tasks.push({
        id: name,
        title,
        note: t(`${title} · accuracy on ${count} tasks`, `${title} · ${count} 道题的正确率`),
        value: (r) => r[group].find((g) => g.name === name)!.score,
      });
    }
  }
  const runs: Column[] = [
    score,
    ...sample.rounds.map((_, i) => ({
      id: "run_" + (i + 1),
      title: t(`Run ${i + 1}`, `第 ${i + 1} 次`),
      note: t(`Run ${i + 1} · accuracy on ${n} tasks`, `第 ${i + 1} 次复测 · ${n} 道题的正确率`),
      value: (r: HiddenRow) => r.rounds[i],
    })),
    ...consistency,
  ];
  const columns =
    view === "tasks"
      ? tasks
      : view === "runs"
        ? runs
        : overview.filter((c) => teams || c.id !== "escalation");
  const current = columns.find((c) => c.id === sortBy) ?? score;
  const lower = !!current.lower;
  // Keep models with unverified prices visible, outside the cost ranking.
  const order = models
    .map((row) => ({ row, value: current.value(row) }))
    .sort((a, b) => {
      if (a.value == null) return b.value == null ? 0 : 1;
      if (b.value == null) return -1;
      return (lower ? 1 : -1) * (a.value - b.value);
    });
  const ranked = order.map(({ row, value }) => ({
    ...row,
    rank: value == null ? null : order.findIndex((r) => r.value === value) + 1,
  }));
  const scale = ["mean", "p95", "cost"].includes(current.id)
    ? Math.max(Number.EPSILON, ...order.flatMap(({ value }) => (value == null ? [] : [value])))
    : 100;
  const subtitle =
    language === "all"
      ? t("100 cross-store orders · 50 Chinese, 50 English", "100 道跨店采购题，中英文各 50 道")
      : language === "zh"
        ? t("50 cross-store orders in Chinese", "50 道中文跨店采购题")
        : t("50 cross-store orders in English", "50 道英文跨店采购题");
  return (
    <div className={styles.page}>
      <BoardHeader
        run="hidden"
        singles={singles.length}
        combinations={combinations.length}
        summary={subtitle + t(` · ${repeats} runs per task`, `，每题独立作答 ${repeats} 次。`)}
        rules={<HiddenRules />}
        download={() => exportRanking(ranked, current.id, language)}
      />
      <section
        className={styles.panel}
        aria-label={teams ? t("Model teams", "模型组合榜") : t("Single models", "单模型榜")}
      >
        {teams && (
          <p className={styles.routing}>
            {t(
              "The first model answers. If it returns NONE, gives an invalid answer or a one-item swap improves the order, the second model tries independently. Both calls count.",
              "箭头左侧的模型先答。若返回 NONE、答案无效，或只换一件商品就能改进方案，右侧模型会独立重答。两次调用都计入统计。",
            )}
            {comparison && (
              <a href="#vendor-comparison">
                {t("Compare same and cross-vendor teams", "同厂商与跨厂商对比")}{" "}
                <ArrowDown size={13} />
              </a>
            )}
          </p>
        )}
        <div className={styles.controls}>
          <div className={styles.switch} role="group" aria-label={t("Breakdown", "榜单维度")}>
            {(Object.keys(views) as View[]).map((key) => (
              <button
                key={key}
                aria-pressed={view === key}
                onClick={() => {
                  setView(key);
                  sort("score");
                }}
              >
                {views[key]}
              </button>
            ))}
          </div>
          <BoardFilters run="hidden" language={language} />
        </div>
        <div className={styles.caption}>
          <label>
            {t("Rank by", "排名依据")}
            <select value={current.id} onChange={(e) => sort(e.target.value)}>
              {columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          {current.id === "score" ? (
            <a className={styles.compare} href="#accuracy-gap" onClick={() => setPair(0)}>
              <b>
                {first.gap === 0
                  ? t("Tied for first", "并列第一")
                  : t(
                      `Top two differ by ${first.gap.toFixed(2)} pp`,
                      `前两名相差 ${first.gap.toFixed(2)} 个百分点`,
                    )}
              </b>
              {first.gap > 0 && (first.adjusted[0] <= 0 || first.adjustedP >= 0.05)
                ? t("Lead uncertain", "优势尚不确定")
                : t("Compare top two", "对比前两名")}
              <ArrowDown size={14} />
            </a>
          ) : (
            <p aria-live="polite">
              {current.note} ·{" "}
              {lower ? t("Lowest first", "从低到高") : t("Highest first", "从高到低")}
            </p>
          )}
          <span>
            {t("Recorded", "采集于")} {createdAt.slice(0, 10)} UTC
          </span>
        </div>
        <RankingTable
          rows={ranked}
          teams={teams}
          columns={columns}
          metric={current.id}
          lower={lower}
          sort={sort}
          scale={scale}
          heatmap={view === "tasks"}
          keyFor={(row) => row.id}
          value={(row, id) => columns.find((c) => c.id === id)!.value(row)}
          format={format}
          model={(row) => (
            <HiddenModel
              row={row}
              n={n}
              reference={
                row.team ? singles.find((s) => s.name === row.name.split(" → ")[1]) : undefined
              }
            />
          )}
        />
        <div className={styles.foot}>
          <Info size={15} />
          <span>
            {view === "tasks"
              ? t(
                  `Each task has one final change and one catalogue size. Each change covers ${n / 5} tasks, each size ${n / 2}.`,
                  `同一题分别按最后一次需求变更和候选组合数归类。每种变更 ${n / 5} 题，每种规模 ${n / 2} 题。`,
                )
              : view === "runs"
                ? t(
                    "Every run uses the same tasks. Mixed means a task had both right and wrong answers.",
                    "每次复测使用相同的题目。“有对有错”指同一题至少答对一次，也至少答错一次。",
                  )
                : t(
                    "The 95% intervals refer to accuracy. Times include API and network delays. A dash means the price is unverified and excluded from cost rankings.",
                    "95% 置信区间对应正确率。耗时含接口和网络延迟。费用栏的“—”表示单价尚未核实，不参与费用排名。",
                  )}
            {teams &&
              t(
                " Select a team to compare it with its second model alone.",
                "点击组合名，可查看与第二个模型单独作答时的差距。",
              )}
          </span>
        </div>
      </section>
      {comparison && <VendorPanel report={comparison} models={combinations} language={language} />}
      <HiddenComparison
        models={models}
        pairs={boardPairs}
        index={pairIndex}
        select={setPair}
        groupLabels={groupLabels}
      />
    </div>
  );
}
