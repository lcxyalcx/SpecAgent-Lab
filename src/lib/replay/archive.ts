import answers from "../../../docs/zh/quality-routing-answers.json";
import measurements from "../../../docs/zh/quality-routing-measurements.json";
import { translate, type Locale } from "@/lib/locale";
import { defaultArchiveTask, routingExample } from "@/lib/runs/routing-example";
import { formatRunName, type RunDetailViewModel } from "@/lib/runs/run-detail";
import type { ReplayPair } from "./history";
import { replayHref } from "./links";
import type { ReplayQuery } from "./types";

export function archiveHref(vm: RunDetailViewModel) {
  const task = vm.benchmarkMeta.taskId;
  if (!task || !Object.hasOwn(answers, task)) return null;
  const team = vm.routerVersion === measurements.versions.difficulty ? "difficulty" : "quality";
  return replayHref({ run: "qwen", task, team });
}

export function archivePair(query: ReplayQuery, locale: Locale): ReplayPair | null {
  const t = translate(locale);
  const single = query.single ?? "baseline";
  const team = query.team ?? "quality";
  const task = query.task ?? defaultArchiveTask;
  if (
    single !== "baseline" ||
    (team !== "difficulty" && team !== "quality") ||
    query.anchor !== undefined ||
    (query.lang !== undefined && query.lang !== "zh")
  )
    return null;

  const tasks = Object.entries(answers).map(([id, row]) => ({
    id,
    label: formatRunName(row.title, locale),
  }));
  const selected = tasks.find((row) => row.id === task);
  const points = measurements.review.grades.find((row) => row.id === task)?.points;
  if (!selected || !points) return null;

  const sample = "baseline:" + task + (team === "difficulty" ? ":difficulty" : "");
  const routed = team + ":" + task;
  const link = (sample: string) => "/runs/routing-example?" + new URLSearchParams({ sample });
  return {
    left: routingExample(locale, sample),
    right: routingExample(locale, routed),
    query: { run: "qwen", single, team, task, lang: "zh" },
    title: selected.label,
    tasks,
    singles: [{ id: single, label: "Qwen3 4B" }],
    teams: [
      { id: "quality", label: "Qwen3 0.6B → Qwen3 4B · " + t("Quality gate", "质检路由") },
      { id: "difficulty", label: "Qwen3 0.6B → Qwen3 4B · " + t("Difficulty", "难度路由") },
    ],
    unit: "units",
    singleHref: link(sample),
    teamHref: link(routed),
    backHref: "/dashboard",
    // Both reviews covered the entire conversation. The automatic judge failed its controls.
    scores: {
      single: points.baseline / 10,
      team: points[team] / 10,
      label: t("Blind review", "整题盲评"),
    },
    note: t(
      "Two blind reviews per conversation. Costs use weighted tokens. The automatic judge failed calibration.",
      "整题取两次盲评的均分。成本按加权 token 计。自动裁判未通过校验，未采用其评分。",
    ),
  };
}
