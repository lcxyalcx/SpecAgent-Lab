import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRight, Download } from "lucide-react";
import { useLocale } from "@/components/locale";
import styles from "./leaderboard.module.css";

export type RoutingRun = "adaptive" | "hybrid";
type Run = RoutingRun | "graded" | "hidden" | "frontier" | "challenge" | "legacy";

export function useBoardLinks(run: Run) {
  const search = useSearchParams();
  return function href(key: "board" | "run" | "tasks" | "weights" | "level", value: string) {
    const params = new URLSearchParams(search);
    if (value) params.set(key, value);
    else params.delete(key);
    if (key === "run") {
      params.delete("weights");
      if (value !== "graded" && value !== "adaptive" && value !== "hybrid") params.delete("level");
    }
    if (key === "weights") params.set("run", run);
    if (key === "board" && value === "teams" && run === "legacy") {
      params.delete("weights");
      params.set("run", "frontier");
    }
    return "/leaderboard" + (params.size ? "?" + params.toString() : "");
  };
}

export function BoardHeader({
  run,
  summary,
  recorded,
  browse,
  rules,
  singles,
  combinations,
  download,
}: {
  run: Run;
  summary: string;
  recorded?: string;
  browse?: ReactNode;
  rules: ReactNode;
  singles: number;
  combinations: number;
  download?: () => void;
}) {
  const { t } = useLocale();
  const teams = useSearchParams().get("board") === "teams";
  const href = useBoardLinks(run);
  const names = {
    hybrid: "Hybrid 120",
    adaptive: "Route 120",
    graded: "Graded 120",
    hidden: "Frontier 100",
    frontier: "Frontier 32",
    challenge: "Core 30 + Challenge 30",
    legacy: "Core 30",
  };
  return (
    <>
      <header className={styles.hero}>
        <div>
          <h1>
            {t("Leaderboard", "模型榜单")} <em>{names[run]}</em>
          </h1>
          <p>
            {summary}
            {recorded && (
              <time dateTime={recorded} title={t("Recorded in UTC", "采集日期（UTC）")}>
                {recorded.slice(0, 10)}
              </time>
            )}
          </p>
        </div>
        <div className={styles.actions}>
          {browse}
          {rules}
          <button className={styles.action} disabled={!download} onClick={download}>
            <Download size={16} />
            {t("Export CSV", "导出 CSV")}
          </button>
        </div>
      </header>
      <nav className={styles.boards} aria-label={t("Leaderboards", "榜单类型")}>
        <Link href={href("board", "")} scroll={false} aria-current={!teams ? "page" : undefined}>
          {t("Single models", "单模型榜")}
          <span aria-hidden>{singles}</span>
        </Link>
        <Link
          href={href("board", "teams")}
          scroll={false}
          aria-current={teams ? "page" : undefined}
        >
          {t("Model teams", "模型组合榜")}
          <span aria-hidden>{combinations}</span>
        </Link>
        {(run === "graded" || run === "hidden" || run === "adaptive" || run === "hybrid") && (
          <Link
            className={styles.otherRun}
            href={href("run", run === "graded" ? "" : "graded")}
            scroll={false}
          >
            {run === "graded" ? "Frontier 100" : "Graded 120"}
            <ArrowRight size={15} aria-hidden />
          </Link>
        )}
      </nav>
    </>
  );
}

export function BoardFilters({
  run,
  language,
  onRunChange,
  children,
}: {
  run: Run;
  language: "en" | "zh" | "all";
  onRunChange?: () => void;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const teams = useSearchParams().get("board") === "teams";
  const href = useBoardLinks(run);
  return (
    <div className={styles.filters}>
      <label>
        {t("Language", "语言")}
        <select
          value={language}
          onChange={(e) => {
            const value = e.target.value;
            window.history.replaceState(null, "", href("tasks", value === "all" ? "" : value));
          }}
        >
          {(run === "hidden" || run === "graded" || run === "adaptive" || run === "hybrid") && (
            <option value="all">{t("Both", "中英合计")}</option>
          )}
          <option value="zh">{t("Chinese", "中文")}</option>
          <option value="en">{t("English", "英文")}</option>
        </select>
      </label>
      <label>
        {t("Test set", "题集")}
        <select
          value={run}
          onChange={(e) => {
            window.history.replaceState(null, "", href("run", e.target.value));
            onRunChange?.();
          }}
        >
          <option value="hybrid">Hybrid 120</option>
          <option value="adaptive">Route 120</option>
          <option value="graded">Graded 120</option>
          <option value="hidden">Frontier 100</option>
          <option value="frontier">Frontier 32</option>
          <option value="challenge">Core + Challenge 30</option>
          {!teams && <option value="legacy">{t("Legacy runs", "历史实测")}</option>}
        </select>
      </label>
      {children}
    </div>
  );
}
