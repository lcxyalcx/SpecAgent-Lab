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
  const [turn, inspect] = useState(9);
  const [hidden, setHidden] = useState<string[]>([]);
  const visible = rows.filter((r) => !hidden.includes(r.model));
  const turns = Array.from({ length: 10 }, (_, i) => i);
  return (
    <section className={styles.trends}>
      <header>
        <div>
          <h2>
            {rows[0].live
              ? t("Core 30 · Accuracy over ten turns", "原主测 · 逐轮通过率")
              : t("Accuracy over ten turns", "逐轮通过率")}
          </h2>
          <p>
            {t(
              "30 tasks per turn. Select a turn to inspect the scores. Toggle lines in the legend.",
              "每轮 30 题。选择轮次查看数值，点击图例可显示或隐藏曲线。",
            )}
          </p>
        </div>
      </header>
      <div className={styles.plotWrapper} data-teams={rows[0].live?.kind === "team"}>
        <div className={styles.plot}>
          {[0, 25, 50, 75, 100].map((n) => (
            <div key={n} className={styles.grid} style={{ bottom: n + "%" }}>
              <span>{n}%</span>
            </div>
          ))}
          <svg aria-hidden="true" viewBox="0 0 1000 200" preserveAspectRatio="none">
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
          {turns.map((i) => (
            <button
              key={i}
              onPointerEnter={() => inspect(i)}
              onClick={() => inspect(i)}
              onFocus={() => inspect(i)}
              aria-pressed={i === turn}
              aria-label={t("Turn ", "第 ") + (i + 1) + t("", " 轮")}
            >
              <span>T{i + 1}</span>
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
          <h3>
            {t("Turn ", "第 ")}
            {turn + 1}
            {t("", " 轮")}
          </h3>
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
