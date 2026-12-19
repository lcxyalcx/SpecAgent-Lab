import type { LeaderRow, RankMetric } from "@/lib/suite/leaderboard";
import type { Scoring } from "./weighting";

export type Series = { name: string; detail?: string; color: string };

const legacy: Record<string, Series> = {
  "0.6B": { name: "Qwen3 0.6B", detail: "Q8_0", color: "#87775e" },
  "1.7B": { name: "Qwen3 1.7B", detail: "Q8_0", color: "#50779b" },
  "4B": { name: "Qwen3 4B", detail: "Instruct 2507 · Q4_K_M", color: "#ac4d2c" },
  nano: { name: "GPT-5.4 nano", detail: "2026-03-17", color: "#785d99" },
  mini: { name: "GPT-5.4 mini", detail: "2026-03-17", color: "#237160" },
};

const colors = ["#ac4d2c", "#237160", "#50779b", "#785d99", "#947427", "#944658"];

// Assign colors before sorting, so a line keeps its identity as ranks change.
export function seriesFor(rows: LeaderRow[]): Record<string, Series> {
  return Object.fromEntries(
    rows.map((row, index) => [
      row.model,
      !row.live && legacy[row.size]
        ? legacy[row.size]
        : {
            name: row.live?.label ?? row.model,
            color: colors[index] ?? `hsl(${(index * 137.5) % 360} 45% 40%)`,
          },
    ]),
  );
}

export const cloud = (row: LeaderRow) => !!row.live || row.size === "nano" || row.size === "mini";

export function display(value: number, metric: RankMetric) {
  if (metric === "score") return value.toFixed(2);
  if (metric === "latency" || metric === "p95") return Math.round(value) + " ms";
  if (metric === "cost") return "$" + value.toFixed(2);
  if (metric === "calls") return value.toFixed(2);
  return (100 * value).toFixed(1) + "%";
}

export function csv(
  rows: (LeaderRow & { rank: number })[],
  metric: RankMetric,
  language: string,
  scoring: Scoring,
) {
  if (!rows.length) return;
  const board = rows[0].live?.kind ?? "legacy";
  const legacy = board === "legacy";
  const { preset, values, decisions, frontier } = scoring;
  const keys = Object.keys(rows[0].categories);
  const header = [
    "language",
    "rank_by",
    "rank",
    "board",
    "model",
    "model_ids",
    "environment",
    ...(legacy
      ? []
      : frontier
        ? [
            "weight_preset",
            "t4_weight",
            "t7_weight",
            "paired_weight",
            "ability_score_100",
            "timed_turns",
          ]
        : [
            "weight_preset",
            "core_weight",
            "advanced_weight",
            "paired_weight",
            "ability_score_100",
            "advanced_pass_rate",
            "advanced_joint_pass",
            "timed_turns",
            "challenge_recorded_at",
            "challenge_source",
          ]),
    ...(frontier ? ["raw_pass_rate"] : ["pass_rate", "turns_1_5", "turns_6_10"]),
    "joint_pass",
    "solvable",
    "abstain",
    "mean_ms",
    "p95_ms",
    legacy ? "calls_per_main_turn" : "calls_per_turn",
    legacy ? "usd_per_1000_main_turns" : "usd_per_1000_turns",
    "escalation_rate",
    legacy ? "truncated_main_answers" : "truncated_answers",
    ...keys,
    ...(frontier
      ? ["t4", "t7", "t10", "contrast"]
      : Array.from({ length: 10 }, (_, i) => "t" + (i + 1))),
    "recorded_at",
    "source",
  ];
  const lines = rows.map((row) => [
    language,
    metric,
    row.rank,
    board,
    row.model,
    row.live?.models.join(" -> ") ?? row.model,
    cloud(row) ? "api" : "local",
    ...(legacy
      ? []
      : frontier
        ? [preset, values.overall, values.advanced, values.paired, row.score, decisions]
        : [
            preset,
            values.overall,
            values.advanced,
            values.paired,
            row.score ?? row.overall * 100,
            row.weighted?.advanced,
            row.weighted?.paired,
            decisions,
            row.weighted?.createdAt,
            row.weighted?.file,
          ]),
    row.overall,
    ...(frontier ? [] : [row.early, row.late]),
    row.joint,
    row.solvable,
    row.abstain,
    row.latency,
    row.p95,
    row.live?.calls,
    row.live?.cost,
    row.live?.kind === "team" ? row.live.escalation : undefined,
    row.live?.truncated,
    ...keys.map((k) => row.categories[k]),
    ...row.trajectory,
    row.createdAt,
    row.file,
  ]);
  downloadCsv(`${frontier ? "frontier-32" : "core-30"}-${language}-${board}-leaderboard.csv`, [
    header,
    ...lines,
  ]);
}

export function downloadCsv(filename: string, rows: (string | number | undefined | null)[][]) {
  const cell = (value: string | number | undefined | null) => {
    const s = String(value ?? "");
    return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
  };
  const url = URL.createObjectURL(
    new Blob([rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
