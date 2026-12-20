import "server-only";
import frontier from "../../../public/benchmark/hidden.json";
import graded from "../../../public/benchmark/graded-expanded.json";
import hybrid from "../../../public/benchmark/hybrid-expanded.json";
import route from "../../../public/benchmark/adaptive-expanded.json";

type Row = {
  id: string;
  name: string;
  team: boolean;
  score: number;
  mean: number;
  ci: number[];
  stable?: number;
  cost?: number | null;
  tokens?: number;
  models?: string[];
  compact?: boolean;
};
function series(
  label: string,
  run: string,
  release: { createdAt: string; repeats: number; openai?: { createdAt: string } },
  data: { n: number; rows: Row[] },
  third: "cost" | "stable" | "tokens",
) {
  return {
    label,
    run,
    third,
    date: release.createdAt.slice(0, 10),
    openaiDate: release.openai?.createdAt.slice(0, 10),
    n: data.n,
    repeats: release.repeats,
    rows: data.rows.map((r) => ({
      id: r.id,
      name: r.name,
      team: r.team,
      compact: r.compact,
      score: r.score,
      ci: r.ci,
      mean: r.mean,
      value: r[third]!,
      marks: r.models?.join(" → ") ?? r.name,
    })),
  };
}
// Only the small summary needed by the charts crosses the server boundary.
export const releases = [
  series("Hybrid 120", "hybrid", hybrid, hybrid.reports.all.all, "cost"),
  series("Frontier 100", "hidden", frontier, frontier.reports.all, "stable"),
  series("Graded 120", "graded", graded, graded.reports.all.all, "tokens"),
  series("Route 120", "adaptive", route, route.reports.all.all, "cost"),
];
export type Series = (typeof releases)[number];
