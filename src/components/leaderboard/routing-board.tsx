import { useState } from "react";
import { ArrowDown, ArrowRight, Info } from "lucide-react";
import Link from "next/link";
import { useLocale } from "@/components/locale";
import type { RouteRelease, RouteRow } from "@/lib/suite/adaptive-types";
import type { Grade } from "@/lib/suite/graded-types";
import { BoardFilters, BoardHeader, useBoardLinks, type RoutingRun } from "./board-controls";
import { RankingTable } from "./ranking-table";
import { Difficulty, grades, useDifficulty, type Level, type LanguageFilter } from "./difficulty";
import { GradedTasks } from "./graded-tasks";
import { downloadCsv } from "./labels";
import { RouteDetails, RouteRules, RouteReview, entryName } from "./adaptive-details";
import styles from "./leaderboard.module.css";
import css from "./graded.module.css";

type Metric = Grade | "score" | "mean" | "p95" | "tokens" | "cost" | "escalation" | "localMs";

function exportRanking(
  run: RoutingRun,
  release: RouteRelease,
  rows: RouteRow[],
  language: LanguageFilter,
  level: Level,
  metric: Metric,
) {
  const report = release.reports[language][level];
  const board = rows[0].team ? "teams" : "single";
  const models = Object.keys(release.prices);
  const hybrid = run === "hybrid";
  downloadCsv(
    (hybrid ? "hybrid-120-" : "route-120-") + language + "-" + level + "-" + board + ".csv",
    [
      [
        "language",
        "level",
        "board",
        "rank_by",
        "rank",
        "arm",
        "kind",
        "compact",
        "tasks",
        "repeats",
        "accuracy_pct",
        "ci95_low_pct",
        "ci95_high_pct",
        "L1_pct",
        "L2_pct",
        "L3_pct",
        "fallback_pct",
        ...(hybrid
          ? [
              "input_mode",
              "check_ms_per_decision",
              "fallback_ms_per_decision",
              "fallback_usd_per_1000",
              "fallback_correct",
              "fallback_calls",
              "fallback_false_none",
            ]
          : []),
        "mean_ms",
        "p95_ms",
        "local_ms",
        "tokens",
        "estimated_usd_per_1000",
        "truncated_finals",
        ...models.map((m) => "first_" + m),
        "recorded_at",
        "dataset_hash",
        "record_hash",
      ],
      ...rows.map((r) => [
        language,
        level,
        board,
        metric,
        r.rank,
        r.id,
        r.kind,
        Number(r.compact),
        report.n,
        release.repeats,
        r.score,
        ...r.ci,
        r.levels.L1,
        r.levels.L2,
        r.levels.L3,
        r.team ? r.escalation : null,
        ...(hybrid
          ? [
              r.kind === "hybrid" || r.kind === "mixed"
                ? "mixed"
                : r.compact
                  ? "compact"
                  : "original",
              r.checkMs ?? null,
              r.fallbackMs ?? null,
              r.fallbackCost ?? null,
              r.fallbackPass ?? null,
              Math.round((r.escalation * report.n * release.repeats) / 100),
              r.fallbackFalseNone ?? null,
            ]
          : []),
        r.mean,
        r.p95,
        r.localMs,
        r.tokens,
        r.cost,
        r.truncated,
        ...models.map((m) => r.first[m] ?? 0),
        release.createdAt,
        release.datasetHash,
        release.recordHash,
      ]),
    ],
  );
}

const value = (r: RouteRow, key: Metric) =>
  key === "L1" || key === "L2" || key === "L3" ? r.levels[key] : r[key];
function format(v: number, key: Metric) {
  if (key === "mean" || key === "p95") return (v / 1000).toFixed(3);
  if (key === "localMs") return v.toFixed(4);
  if (key === "cost") return "$" + v.toFixed(4);
  if (key === "tokens") return v.toFixed(1);
  return v.toFixed(2) + "%";
}

export type RoutingFilters = {
  teams: boolean;
  language: LanguageFilter;
  level: Level;
};
export function RoutingBoard({
  run,
  release,
  teams,
  language,
  level,
}: RoutingFilters & { release: RouteRelease; run: RoutingRun }) {
  const { t } = useLocale();
  const href = useBoardLinks(run);
  const { titles, subtitles } = useDifficulty();
  const [sortBy, sort] = useState<Metric>("score");
  const report = release.reports[language][level];
  const { rows, n } = report;
  const count = n * release.repeats;
  const singles = rows.filter((r) => !r.team).length;
  const scope =
    language === "all"
      ? t("Chinese and English", "中英合计")
      : language === "zh"
        ? t("Chinese", "中文")
        : t("English", "英文");
  const title = scope + " · " + (level === "all" ? titles.all : level + " " + titles[level]);
  const columns: { id: Metric; title: string; note: string; lower?: boolean }[] = [
    {
      id: "score",
      title: t("Accuracy", "正确率"),
      note: t("Share of exact matches", "每次作答等权，精确匹配得分"),
    },
  ];
  if (level === "all") {
    grades.forEach((g) =>
      columns.push({ id: g, title: g + " · " + titles[g], note: subtitles[g] }),
    );
  } else {
    columns.push(
      {
        id: "p95",
        title: t("P95 (s)", "P95 (秒)"),
        note: t("95th percentile time", "耗时第 95 百分位数"),
        lower: true,
      },
      {
        id: "localMs",
        title: t("Local (ms)", "本地耗时 (毫秒)"),
        note: t(
          "Mean local processing time, already included in total time",
          "平均每次本地处理耗时，已计入总耗时",
        ),
        lower: true,
      },
    );
  }
  if (teams)
    columns.push({
      id: "escalation",
      title: t("Fallback", "兜底率"),
      note: t("Share of decisions requiring another call", "需要第二次调用的决策比例"),
      lower: true,
    });
  columns.push(
    {
      id: "mean",
      title: t("Mean (s)", "平均耗时 (秒)"),
      note: t("Mean time including local checks and fallback", "含本地检查和兜底的平均耗时"),
      lower: true,
    },
    {
      id: "tokens",
      title: t("Tokens", "Token 数"),
      note: t("Mean input and output tokens per decision", "每次决策的平均输入与输出 token 数"),
      lower: true,
    },
    {
      id: "cost",
      title: t("USD / 1k", "美元/千次"),
      note: t(
        "Estimated USD per 1,000 decisions at list prices",
        "按原厂公开单价估算的每千次决策费用",
      ),
      lower: true,
    },
  );
  const metric = columns.some((c) => c.id === sortBy) ? sortBy : "score";
  const lower = !!columns.find((c) => c.id === metric)?.lower;
  const board = rows
    .filter((r) => r.team === teams)
    .sort((a, b) => (lower ? 1 : -1) * (value(a, metric) - value(b, metric)));
  const ranked = board.map((r) => ({
    ...r,
    rank: 1 + board.findIndex((o) => value(o, metric) === value(r, metric)),
  }));
  const scale =
    lower && metric !== "escalation" ? Math.max(...board.map((r) => value(r, metric))) : 100;
  const source = {
    run,
    datasetHash: release.datasetHash,
    recordHash: release.recordHash,
    repeats: release.repeats,
    rows: rows.map((row) => ({ id: row.id, team: row.team, name: entryName(row, t) })),
  };
  return (
    <div className={styles.page}>
      <BoardHeader
        run={run}
        singles={singles}
        combinations={rows.length - singles}
        summary={t(
          `Fresh orders · ${scope} · ${n} tasks × ${release.repeats} runs`,
          `全新采购题 · ${scope} · ${n} 题，每题独立作答 ${release.repeats} 次。`,
        )}
        rules={<RouteRules run={run} release={release} />}
        download={() => exportRanking(run, release, ranked, language, level, metric)}
      />
      <section
        className={styles.panel}
        aria-label={teams ? t("Model teams", "模型组合榜") : t("Single models", "单模型榜")}
      >
        <Difficulty run={run} level={level} />
        <div className={styles.controls}>
          <div className={css.context}>
            <strong>{t(`${count} decisions per entry`, `每个配置 ${count} 次决策`)}</strong>
            <GradedTasks source={source} level={level} teams={teams} language={language} />
          </div>
          <BoardFilters run={run} language={language} />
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
          <a className={styles.compare} href={"#" + run + "-comparison"}>
            {t("Compare routes", "路由效果对比")}
            <ArrowDown size={14} />
          </a>
          <a className={styles.compare} href={"#" + run + "-routes"}>
            {run === "hybrid"
              ? t("Checks and fallback", "质检与兜底开销")
              : t("Who answered?", "路由分布与能力边界")}
            <ArrowDown size={14} />
          </a>
          <Link
            className={styles.compare}
            href={href("run", run === "hybrid" ? "adaptive" : "hybrid")}
            scroll={false}
          >
            {run === "hybrid" ? "Route 120" : "Hybrid 120"} <ArrowRight size={14} />
          </Link>
          <span>
            {t("Recorded", "采集于")} {release.createdAt.slice(0, 10)} UTC
          </span>
        </div>
        <RankingTable
          teams={teams}
          rows={ranked}
          columns={columns}
          metric={metric}
          lower={lower}
          sort={sort}
          scale={scale}
          nameHeading={teams ? t("Routing policy", "路由方案") : t("Model and input", "模型与输入")}
          keyFor={(r) => r.id}
          value={value}
          format={(v, key) =>
            key !== metric && (key === "L1" || key === "L2" || key === "L3") ? (
              <span
                className={css.heat}
                style={{ backgroundColor: "rgba(74,135,108," + v * 0.0024 + ")" }}
              >
                {format(v, key)}
              </span>
            ) : (
              format(v, key)
            )
          }
          model={(row) => <RouteDetails run={run} row={row} count={count} title={title} />}
        />
        <div className={styles.foot}>
          <Info size={15} />
          <span>
            {t(
              "Select a name for call counts. Time includes fallback and retry waits. Estimates use uncached list prices for all reported tokens, including fallback.",
              "点击名称查看调用明细。耗时含首答、兜底和重试等待。费用按原厂未缓存单价估算，计入首答和兜底返回的全部用量。",
            )}
          </span>
        </div>
      </section>
      <RouteReview run={run} report={report} count={count} title={title} />
    </div>
  );
}
