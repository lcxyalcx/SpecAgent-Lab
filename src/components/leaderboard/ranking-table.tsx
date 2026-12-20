import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, Columns2 } from "lucide-react";
import Link from "next/link";
import { fromBoard } from "@/lib/replay/links";
import type { ReplaySource } from "@/lib/replay/types";
import { useLocale } from "@/components/locale";
import styles from "./leaderboard.module.css";

type Column<M> = { id: M; title: string; note: string; fixed?: boolean };

// Use positions relative to the table so scrolling or a taller header cannot move the rows.
function useRankMotion(order: string) {
  const ref = useRef<HTMLTableSectionElement>(null);
  const previous = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const body = ref.current;
    if (!body) return;
    const before = previous.current;
    const top = body.getBoundingClientRect().top;
    const rows = Array.from(body.rows);
    const positions = rows.map(
      (row) => [row.dataset.entry!, row.getBoundingClientRect().top - top] as const,
    );
    previous.current = new Map(positions);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animations: Animation[] = [];
    rows.forEach((row, index) => {
      const [key, y] = positions[index];
      const last = before.get(key);
      if (last === undefined) {
        animations.push(
          row.animate(
            [
              { opacity: 0, transform: "translateY(6px)" },
              { opacity: 1, transform: "none" },
            ],
            {
              duration: 260,
              delay: Math.min(index, 8) * 30,
              fill: "backwards",
              easing: "ease-out",
            },
          ),
        );
      } else if (Math.abs(last - y) > 1) {
        animations.push(
          row.animate([{ transform: "translateY(" + (last - y) + "px)" }, { transform: "none" }], {
            duration: 360,
            easing: "cubic-bezier(.2,.72,.23,1)",
          }),
        );
      }
    });
    return () => animations.forEach((a) => a.cancel());
  }, [order]);
  return ref;
}

export function RankingTable<R extends { rank: number | null }, M extends string>({
  rows,
  replay,
  primary,
  teams,
  columns,
  metric,
  lower,
  sort,
  scale,
  heatmap,
  nameHeading,
  keyFor,
  model,
  value,
  format,
}: {
  rows: R[];
  replay?: ReplaySource;
  primary?: readonly M[];
  teams: boolean;
  columns: Column<M>[];
  metric: M;
  lower: boolean;
  sort: (id: M) => void;
  scale: number;
  heatmap?: boolean;
  nameHeading?: string;
  keyFor: (row: R) => string;
  model: (row: R) => ReactNode;
  value: (row: R, id: M) => number | null;
  format: (score: number, id: M) => ReactNode;
}) {
  const { t } = useLocale();

  const search = useSearchParams();
  const expanded = search.get("columns") === "all";
  const compact = !!primary && !expanded;
  // Always show the sorted column, even for a secondary metric selected by URL.
  const shown = compact
    ? [...new Set([...primary, metric])].flatMap((id) => columns.filter((c) => c.id === id))
    : columns;
  const body = useRankMotion(JSON.stringify([compact, rows.map(keyFor)]));
  const limits = shown.map(({ id }) => {
    if (!compact || !primary.includes(id)) return scale;
    if (id === "score" || id === "stable" || id === "escalation") return 100;
    return Math.max(0, ...rows.map((r) => value(r, id) ?? 0));
  });
  return (
    <table
      className={styles.table}
      data-teams={teams}
      data-columns={shown.length}
      data-compact={compact}
    >
      <thead>
        <tr>
          <th scope="col">{t("Rank", "排名")}</th>
          <th scope="col">
            {nameHeading ??
              (teams ? t("First → second model", "首答模型 → 兜底模型") : t("Model", "模型"))}
          </th>
          {shown.map((c) => (
            <th
              key={c.id}
              scope="col"
              data-column={c.id}
              aria-sort={metric === c.id ? (lower ? "ascending" : "descending") : undefined}
            >
              {c.fixed ? (
                <span title={c.note}>{c.title}</span>
              ) : (
                <button type="button" onClick={() => sort(c.id)} title={c.note}>
                  {c.title}
                  {metric === c.id ? (
                    lower ? (
                      <ArrowUp size={14} />
                    ) : (
                      <ArrowDown size={14} />
                    )
                  ) : (
                    <ArrowUpDown size={13} className={styles.sortHint} />
                  )}
                </button>
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody ref={body}>
        {rows.map((row, i) => (
          <tr
            key={keyFor(row)}
            data-entry={keyFor(row)}
            style={{ "--stagger": Math.min(i, 8) * 30 + "ms" } as CSSProperties}
          >
            <td className={styles.rank}>
              <span data-place={row.rank}>
                {row.rank ?? "—"}
                {row.rank === 1 && (
                  <svg aria-hidden viewBox="0 0 40 36">
                    <path
                      d="M27 3C11 0-2 10 3 24s31 13 34-3C39 7 24 0 11 7"
                      stroke="currentColor"
                      fill="none"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      pathLength="1"
                    />
                  </svg>
                )}
              </span>
            </td>
            <th scope="row">
              {replay ? (
                <div className={styles.replayRow}>
                  {model(row)}
                  <Link
                    className={styles.replayLink}
                    prefetch={false}
                    href={fromBoard(replay, search, keyFor(row))}
                    title={t("Compare on the same task", "同题对比")}
                    aria-label={t("Compare on the same task", "同题对比") + " · " + keyFor(row)}
                  >
                    <Columns2 size={15} aria-hidden />
                  </Link>
                </div>
              ) : (
                model(row)
              )}
            </th>
            {shown.map((c, index) => {
              const score = value(row, c.id),
                active = metric === c.id;
              const limit = limits[index];
              const track = compact ? c.id !== "escalation" : active;
              return (
                <td key={c.id} data-column={c.id} data-active={active}>
                  <span className={styles.cellLabel}>{c.title}</span>
                  <div className={styles.reading}>
                    <strong
                      style={
                        heatmap && !active && score != null && scale
                          ? { backgroundColor: "rgba(93,132,109," + (score / scale) * 0.14 + ")" }
                          : undefined
                      }
                    >
                      {score == null ? "—" : format(score, c.id)}
                    </strong>
                    {track && score != null && (
                      <span aria-hidden className={styles.track}>
                        <i
                          style={{
                            width: (limit ? Math.min(100, (score / limit) * 100) : 0) + "%",
                          }}
                        />
                      </span>
                    )}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
