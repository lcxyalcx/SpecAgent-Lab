import type { ReplayQuery, ReplaySource } from "./types";
export const sources: ReplaySource[] = [
  "core",
  "challenge",
  "frontier",
  "hybrid",
  "adaptive",
  "graded",
  "hidden",
  "qwen",
  "demo",
  "saved",
];
export const sourceNames: Record<ReplaySource, string> = {
  core: "Core 30",
  challenge: "Challenge 30",
  frontier: "Frontier 32",
  hybrid: "Hybrid 120",
  adaptive: "Route 120",
  graded: "Graded 120",
  hidden: "Frontier 100",
  qwen: "Qwen",
  demo: "Lab Sim",
  saved: "Batch",
};

export function replayHref(query: ReplayQuery, turn?: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== "") params.set(key, String(value));
  return "/compare?" + params.toString() + (turn ? "#turn-" + turn : "");
}

export function rankingHref(query: ReplayQuery, teams: boolean) {
  const run = query.run === "core" ? "challenge" : query.run;
  const params = new URLSearchParams({ run });
  if (teams) params.set("board", "teams");
  if (query.run === "core") params.set("weights", "core");
  if (query.lang) params.set("tasks", query.lang);
  if (query.level) params.set("level", query.level);
  return "/leaderboard?" + params.toString();
}

export function fromBoard(run: ReplaySource, search: Pick<URLSearchParams, "get">, id?: string) {
  const lang = search.get("tasks"),
    level = search.get("level");
  return replayHref({
    run,
    lang: lang === "en" || lang === "zh" ? lang : undefined,
    level:
      (run === "hybrid" || run === "adaptive" || run === "graded") &&
      (level === "L1" || level === "L2" || level === "L3")
        ? level
        : undefined,
    ...(id && search.get("board") === "teams" ? { team: id } : { single: id }),
  });
}
export function recordingHref(query: ReplayQuery, side: "single" | "team", turn?: number) {
  return replayHref(query, turn).replace("/compare?", "/runs/recording?side=" + side + "&");
}
