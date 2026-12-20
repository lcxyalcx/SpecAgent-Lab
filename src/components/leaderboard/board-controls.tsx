import Link from "next/link";
import { fromBoard } from "@/lib/replay/links";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import {
  ArrowDownWideNarrow,
  ChevronDown,
  Columns3,
  Columns2,
  Download,
  Languages,
  Minimize2,
} from "lucide-react";
import { useLocale } from "@/components/locale";
import { BoardSketch } from "./board-sketch";
import styles from "./leaderboard.module.css";

export type RoutingRun = "adaptive" | "hybrid";
type Run = RoutingRun | "graded" | "hidden" | "frontier" | "challenge" | "legacy";

export function useBoardLinks(run: Run) {
  const search = useSearchParams();
  return function href(
    key: "board" | "run" | "tasks" | "weights" | "level" | "columns" | "view",
    value: string,
  ) {
    const params = new URLSearchParams(search);
    if (value) params.set(key, value);
    else params.delete(key);
    if (key === "run") {
      params.delete("weights");
      params.delete("metric");
      params.delete("view");
      if (value !== "graded" && value !== "adaptive" && value !== "hybrid") params.delete("level");
    }
    const metric = params.get("metric");
    if (
      key === "view" ||
      (key === "board" && !value && metric === "escalation") ||
      (key === "level" &&
        metric &&
        !["score", "mean", "cost", "tokens", "escalation"].includes(metric))
    ) {
      params.delete("metric");
    }
    if (key === "weights") params.set("run", run);
    if (key === "board" && value === "teams" && run === "legacy") {
      params.delete("weights");
      params.set("run", "frontier");
    }
    return "/leaderboard" + (params.size ? "?" + params.toString() : "");
  };
}

// All slices of a release are already loaded. Preserve link and back-button
// behavior without requesting another server render for every filter change.
export function BoardLink({
  href,
  active,
  children,
  title,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
  title?: string;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      title={title}
      aria-current={active ? "page" : undefined}
      onNavigate={(e) => {
        e.preventDefault();
        if (!active) window.history.pushState(null, "", href);
      }}
    >
      {children}
    </Link>
  );
}

const names = {
  hybrid: "Hybrid 120",
  adaptive: "Route 120",
  graded: "Graded 120",
  hidden: "Frontier 100",
  frontier: "Frontier 32",
  challenge: "Core + Challenge 30",
  legacy: "Core 30",
};

// Keep a sorted chart link, the active column and the downloaded ranking in sync.
export function useBoardMetric<M extends string>(columns: { id: M }[]) {
  const [metric, sort] = useBoardSort();
  return [(columns.find((c) => c.id === metric) ?? columns[0]).id, sort] as const;
}

export function useBoardSort() {
  const search = useSearchParams();
  function sort(metric: string) {
    const url = new URL(window.location.href);
    if (metric === "score") url.searchParams.delete("metric");
    else url.searchParams.set("metric", metric);
    window.history.replaceState(null, "", url);
  }
  return [search.get("metric"), sort] as const;
}

export function BoardHeader({
  run,
  coreOnly,
  summary,
  recorded,
  browse,
  rules,
  singles,
  combinations,
  download,
  onRunChange,
}: {
  run: Run;
  coreOnly?: boolean;
  summary: string;
  recorded?: string;
  browse?: ReactNode;
  rules: ReactNode;
  singles: number;
  combinations: number;
  download?: () => void;
  onRunChange?: () => void;
}) {
  const { t } = useLocale();
  const search = useSearchParams();
  const teams = search.get("board") === "teams";
  const href = useBoardLinks(run);
  return (
    <header className={styles.hero} data-ranking="">
      <div className={styles.mast}>
        <div>
          <h1>
            {t("Leaderboard", "模型榜单")}
            <span className={styles.edition}>
              <em key={run}>
                {names[run]}
                <svg aria-hidden viewBox="0 0 230 12" preserveAspectRatio="none">
                  <path
                    d="M2 10Q110 -1 228 6Q156 2 47 11"
                    pathLength="1"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
              </em>
              <ChevronDown size={21} />
              <select
                aria-label={t("Test set", "题集")}
                value={run}
                onChange={(e) => {
                  window.history.replaceState(null, "", href("run", e.target.value));
                  onRunChange?.();
                }}
              >
                {Object.entries(names).map(([id, name]) =>
                  teams && id === "legacy" ? null : (
                    <option key={id} value={id}>
                      {id === "legacy" ? t("Core 30 · Archive", "Core 30 · 历史实测") : name}
                    </option>
                  ),
                )}
              </select>
            </span>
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
        <BoardSketch />
      </div>
      <div className={styles.tools}>
        <nav
          className={styles.boards}
          data-teams={teams}
          aria-label={t("Leaderboards", "榜单类型")}
        >
          <BoardLink href={href("board", "")} active={!teams}>
            {t("Single models", "单模型榜")}
            <span aria-hidden>{singles}</span>
          </BoardLink>
          <BoardLink href={href("board", "teams")} active={teams}>
            {t("Model teams", "模型组合榜")}
            <span aria-hidden>{combinations}</span>
          </BoardLink>
        </nav>
        <div className={styles.actions}>
          {run !== "legacy" && (
            <Link
              className={styles.action + " " + styles.replayAction}
              href={fromBoard(run === "challenge" && coreOnly ? "core" : run, search)}
              prefetch={false}
            >
              <Columns2 size={15} />
              {t("Compare runs", "同题对比")}
            </Link>
          )}
          {browse}
          {rules}
          <button className={styles.action} disabled={!download} onClick={download}>
            <Download size={15} />
            {t("Export CSV", "导出 CSV")}
          </button>
        </div>
      </div>
    </header>
  );
}

export function BoardFilters({
  run,
  language,
  children,
  expandable = false,
}: {
  run: Run;
  language: "en" | "zh" | "all";
  children?: ReactNode;
  expandable?: boolean;
}) {
  const { t } = useLocale();
  const href = useBoardLinks(run);
  const expanded = useSearchParams().get("columns") === "all";
  return (
    <div className={styles.filters}>
      <label>
        <Languages size={15} />
        <span className="sr-only">{t("Language", "题目语言")}</span>
        <select
          value={language}
          onChange={(e) => {
            const value = e.target.value;
            window.history.replaceState(null, "", href("tasks", value === "all" ? "" : value));
          }}
        >
          {(run === "hidden" || run === "graded" || run === "adaptive" || run === "hybrid") && (
            <option value="all">{t("ZH + EN", "中英合计")}</option>
          )}
          <option value="zh">{t("Chinese", "中文")}</option>
          <option value="en">{t("English", "英文")}</option>
        </select>
      </label>
      {children}
      {expandable && (
        <button
          className={styles.expand}
          type="button"
          aria-expanded={expanded}
          onClick={() =>
            window.history.replaceState(null, "", href("columns", expanded ? "" : "all"))
          }
        >
          {expanded ? <Minimize2 size={15} /> : <Columns3 size={15} />}
          {expanded ? t("Summary", "精简指标") : t("All metrics", "全部指标")}
        </button>
      )}
    </div>
  );
}

export function SortPicker<M extends string>({
  columns,
  metric,
  sort,
}: {
  columns: { id: M; title: string }[];
  metric: M;
  sort: (v: M) => void;
}) {
  const { t } = useLocale();
  return (
    <label>
      <ArrowDownWideNarrow size={16} />
      <span className="sr-only">{t("Sort by", "排序")}</span>
      <select value={metric} onChange={(e) => sort(e.target.value as M)}>
        {columns.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
    </label>
  );
}

export function BoardNote({ children }: { children: ReactNode }) {
  const { t } = useLocale();
  return (
    <details className={styles.foot}>
      <summary>
        {t("Reading the table", "指标说明")} <ChevronDown size={14} />
      </summary>
      <p>{children}</p>
    </details>
  );
}
