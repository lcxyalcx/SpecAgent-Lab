import type { LeaderRow, RankMetric } from "@/lib/suite/leaderboard";

export const series = {
  "0.6B": { name: "Qwen3 0.6B", detail: "Q8_0", color: "#87775e" },
  "1.7B": { name: "Qwen3 1.7B", detail: "Q8_0", color: "#50779b" },
  "4B": { name: "Qwen3 4B", detail: "Instruct 2507 · Q4_K_M", color: "#ac4d2c" },
  nano: { name: "GPT-5.4 nano", detail: "2026-03-17", color: "#785d99" },
  mini: { name: "GPT-5.4 mini", detail: "2026-03-17", color: "#237160" },
} as const;
export const cloud = (row: LeaderRow) => row.size === "nano" || row.size === "mini";
export const isTime = (metric: RankMetric) => metric === "latency" || metric === "p95";
export function display(value: number, metric: RankMetric) {
  return isTime(metric) ? Math.round(value) + " ms" : (100 * value).toFixed(1) + "%";
}

export function csv(rows: (LeaderRow & { rank: number })[], metric: RankMetric, language: string) {
  const keys = Object.keys(rows[0].categories);
  const header = [
    "language",
    "rank_by",
    "rank",
    "model",
    "environment",
    "pass_rate",
    "turns_1_5",
    "turns_6_10",
    "joint_pass",
    "solvable",
    "abstain",
    "mean_ms",
    "p95_ms",
    ...keys,
    ...Array.from({ length: 10 }, (_, i) => "t" + (i + 1)),
    "recorded_at",
    "source",
  ];
  const lines = rows.map((row) => [
    language,
    metric,
    row.rank,
    row.model,
    cloud(row) ? "api" : "local",
    row.overall,
    row.early,
    row.late,
    row.joint,
    row.solvable,
    row.abstain,
    row.latency,
    row.p95,
    ...keys.map((k) => row.categories[k]),
    ...row.trajectory,
    row.createdAt,
    row.file,
  ]);
  const url = URL.createObjectURL(
    new Blob([[header, ...lines].map((arr) => arr.join(",")).join("\r\n") + "\r\n"], {
      type: "text/csv;charset=utf-8",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "core-30-" + language + "-leaderboard.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
