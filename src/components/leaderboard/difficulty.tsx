import Link from "next/link";
import type { Grade, Language } from "@/lib/suite/graded-types";
import { useLocale } from "@/components/locale";
import { useBoardLinks, type RoutingRun } from "./board-controls";
import css from "./graded.module.css";

export const grades = ["L1", "L2", "L3"] as const;
export type Level = Grade | "all";
export type LanguageFilter = Language | "all";
export function useDifficulty() {
  const { t } = useLocale();
  const titles = {
    all: t("All levels", "全部难度"),
    L1: t("Single item", "单件筛选"),
    L2: t("Revisions", "条件变更"),
    L3: t("Bundles", "组合采购"),
  };
  const subtitles = {
    all: t("Equal weights", "三档等权"),
    L1: t("3 turns · 5 items", "3 轮 · 5 选 1"),
    L2: t("6 turns · 8 items", "6 轮 · 8 选 1"),
    L3: t("8 turns · 9 bundles", "8 轮 · 9 种组合"),
  };
  return { titles, subtitles };
}

export function Difficulty({ level, run }: { level: Level; run: "graded" | RoutingRun }) {
  const { t } = useLocale();
  const { titles, subtitles } = useDifficulty();
  const href = useBoardLinks(run);
  return (
    <nav className={css.levels} aria-label={t("Difficulty", "题目难度")}>
      {(["all", ...grades] as const).map((g) => (
        <Link
          key={g}
          title={subtitles[g]}
          href={href("level", g === "all" ? "" : g)}
          scroll={false}
          aria-current={level === g ? "page" : undefined}
        >
          <b>
            {g !== "all" && <span>{g}</span>}
            {titles[g]}
          </b>
          <small className="sr-only">{subtitles[g]}</small>
        </Link>
      ))}
    </nav>
  );
}
