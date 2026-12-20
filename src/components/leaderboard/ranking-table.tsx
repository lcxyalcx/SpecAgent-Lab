import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Medal } from "lucide-react";
import { useLocale } from "@/components/locale";
import styles from "./leaderboard.module.css";

type Column<M> = { id: M; title: string; note: string; fixed?: boolean };

export function RankingTable<R extends { rank: number | null }, M extends string>({
  rows,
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
  return (
    <table className={styles.table} data-teams={teams} data-columns={columns.length}>
      <thead>
        <tr>
          <th scope="col">{t("Rank", "排名")}</th>
          <th scope="col">
            {nameHeading ??
              (teams ? t("First → second model", "首答模型 → 兜底模型") : t("Model", "模型"))}
          </th>
          {columns.map((c) => (
            <th
              key={c.id}
              scope="col"
              aria-sort={metric === c.id ? (lower ? "ascending" : "descending") : undefined}
            >
              {c.fixed ? (
                <span title={c.note}>{c.title}</span>
              ) : (
                <button onClick={() => sort(c.id)} title={c.note}>
                  {c.title}
                  {metric === c.id && (lower ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                </button>
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={keyFor(row)}>
            <td className={styles.rank}>
              <span data-place={row.rank}>
                {row.rank != null && row.rank <= 3 && <Medal size={18} aria-hidden />}
                {row.rank ?? "—"}
              </span>
            </td>
            <th scope="row">{model(row)}</th>
            {columns.map((c) => {
              const score = value(row, c.id);
              const active = metric === c.id;
              return (
                <td key={c.id} data-active={active}>
                  <span className={styles.cellLabel}>{c.title}</span>
                  <strong
                    style={
                      heatmap && !active && score != null
                        ? { backgroundColor: "rgba(93, 132, 109, " + (score / scale) * 0.2 + ")" }
                        : undefined
                    }
                  >
                    {score == null ? "—" : format(score, c.id)}
                  </strong>
                  {active && score != null && (
                    <span aria-hidden className={styles.track}>
                      <i style={{ width: (scale ? (score / scale) * 100 : 0) + "%" }} />
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
