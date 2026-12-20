"use client";

import { useState } from "react";
import { useLocale } from "@/components/locale";
import type { LeaderRow } from "@/lib/suite/leaderboard";
import { display, type Series } from "./labels";
import styles from "./leaderboard.module.css";

export function Trajectory({
  rows,
  series,
}: {
  rows: LeaderRow[];
  series: Record<string, Series>;
}) {
  const { t } = useLocale();
  const frontier = !!rows[0].frontier;
  const turns = frontier
    ? ["T4", "T7", "T10", t("Edit", "对照题")]
    : Array.from({ length: 10 }, (_, i) => "T" + (i + 1));
  const turnName = (i: number) => {
    const n = turns[i];
    if (!n.startsWith("T")) return n;
    return t("Turn " + n.slice(1), "第 " + n.slice(1) + " 轮");
  };
  const [turn, inspect] = useState(turns.length - 1);
  const [hidden, setHidden] = useState<string[]>([]);
  const visible = rows.filter((r) => !hidden.includes(r.model));
  return (
    <section className={styles.trends}>
      <header>
        <div>
          <h2>
            {frontier
              ? t("Frontier 32 · Pass rate by turn", "Frontier 32 · 逐轮通过率")
              : rows[0].live
                ? t("Core 30 · Accuracy over ten turns", "基础题 · 逐轮通过率")
                : t("Accuracy over ten turns", "逐轮通过率")}
          </h2>
          <p>
            {frontier
              ? t(
                  "32 tasks at each point. Turn 10 and the edit are shown separately. Select a point or toggle a line in the legend.",
                  "每个数据点汇总 32 道题，第 10 轮与对照题分别统计。选择数据点查看数值，点击图例显示或隐藏曲线。",
                )
              : t(
                  "30 tasks per turn. Select a turn to inspect the scores. Toggle lines in the legend.",
                  "每轮 30 题。选择轮次查看数值，点击图例可显示或隐藏曲线。",
                )}
          </p>
        </div>
      </header>
      <div className={styles.plotWrapper} data-teams={rows[0].live?.kind === "team"}>
        <div
          className={styles.plot}
          style={{ gridTemplateColumns: `repeat(${turns.length}, 1fr)` }}
        >
          {[0, 25, 50, 75, 100].map((n) => (
            <div key={n} className={styles.grid} style={{ bottom: n + "%" }}>
              <span>{n}%</span>
            </div>
          ))}
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${turns.length * 100} 200`}
            preserveAspectRatio="none"
          >
            {visible.map((r) => (
              <polyline
                key={r.model}
                vectorEffect="non-scaling-stroke"
                stroke={series[r.model].color}
                fill="none"
                strokeWidth="2.25"
                strokeLinejoin="round"
                points={r.trajectory.map((v, i) => i * 100 + 50 + "," + (200 - v * 200)).join(" ")}
              />
            ))}
          </svg>
          {turns.map((label, i) => (
            <button
              key={i}
              onPointerEnter={() => inspect(i)}
              onClick={() => inspect(i)}
              onFocus={() => inspect(i)}
              aria-pressed={i === turn}
              aria-label={turnName(i)}
            >
              <span>{label}</span>
              {visible.map((r) => (
                <i
                  key={r.model}
                  style={{
                    bottom: 100 * r.trajectory[i] + "%",
                    backgroundColor: series[r.model].color,
                  }}
                />
              ))}
            </button>
          ))}
        </div>
        <div className={styles.legend}>
          <h3>{turnName(turn)}</h3>
          {rows.map((r) => {
            const on = !hidden.includes(r.model);
            return (
              <button
                key={r.model}
                aria-pressed={on}
                disabled={on && visible.length === 1}
                onClick={() =>
                  setHidden(on ? [...hidden, r.model] : hidden.filter((m) => m !== r.model))
                }
              >
                <i style={{ background: series[r.model].color }} />
                <span>{series[r.model].name}</span>
                <b>{display(r.trajectory[turn], "overall")}</b>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
