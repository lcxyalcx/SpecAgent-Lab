import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale";
import { readFrontier } from "@/lib/suite/current-record";
import { frontierGap } from "@/lib/suite/frontier-gap";
import type { LeaderRow } from "@/lib/suite/leaderboard";
import type { Scoring } from "./weighting";
import styles from "./leaderboard.module.css";
import css from "./frontier-evidence.module.css";

type Comparison = ReturnType<typeof frontierGap>;
type Props = { first: LeaderRow; second: LeaderRow; scoring: Scoring };

function Evidence({ result }: { result: Comparison }) {
  const { t } = useLocale();
  const {
    interval: [lo, hi],
    wins,
    splits,
    tiers,
  } = result;
  const [idx, select] = useState(0);
  const row = splits[idx];
  return (
    <section className={css.section}>
      <div className={css.band}>
        <strong>
          {t("95% interval for A − B", "A − B 分差的 95% 区间")} · [{lo.toFixed(2)}, {hi.toFixed(2)}
          ]
        </strong>
        <p>
          {lo <= 0 && hi >= 0
            ? t(
                "The interval includes zero. The lead is uncertain.",
                "区间包含零，尚不能确定谁稳定领先。",
              )
            : t("The interval excludes zero on this task set.", "本轮任务上的区间不含零。")}{" "}
          {t("Paired bootstrap over 32 tasks, 2,000 draws.", "按 32 道任务配对重采样 2,000 次。")}
        </p>
      </div>
      <table className={styles.prices}>
        <caption>
          {t("Correct decisions by number of possible kits", "按候选组合数统计各自答对的回合")}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("Kits", "组合数")}</th>
            <th scope="col">A</th>
            <th scope="col">B</th>
            <th scope="col">{t("Split", "分歧")}</th>
          </tr>
        </thead>
        <tbody>
          {tiers.map((g) => (
            <tr key={g.size}>
              <th scope="row">{g.size}</th>
              <td>
                {g.first}/{g.total}
              </td>
              <td>
                {g.second}/{g.total}
              </td>
              <td>{g.split}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {t(
          "Of 128 decisions, only A passed " +
            wins +
            " and only B passed " +
            (splits.length - wins) +
            ".",
          "128 个回合中，仅 A 答对 " + wins + " 轮，仅 B 答对 " + (splits.length - wins) + " 轮。",
        )}
      </p>
      {row && (
        <details className={css.drill}>
          <summary>
            {t("Inspect disagreements", "查看分歧回合")} · {splits.length}
          </summary>
          <select
            aria-label={t("Disagreement", "分歧回合")}
            value={idx}
            onChange={(e) => select(Number(e.target.value))}
          >
            {splits.map(({ probe, a }, i) => (
              <option key={probe.id} value={i}>
                {probe.id} · {a.pass ? "A" : "B"} {t("passed", "答对")}
              </option>
            ))}
          </select>
          <div aria-live="polite" className={css.example}>
            <strong>{row.probe.title}</strong>
            <p>{row.probe.prompt}</p>
            {[row.a, row.b].map((call, i) => (
              <p key={i}>
                <b>{i ? "B" : "A"}</b> <code>{call.answer || t("(empty)", "（空）")}</code> ·{" "}
                {call.pass
                  ? t("Pass", "答对")
                  : call.issues.includes("truncated")
                    ? t("Truncated", "输出截断")
                    : t("Fail", "答错")}
              </p>
            ))}
            <details key={row.probe.id}>
              <summary>{t("Reference and order history", "参考答案与历次要求")}</summary>
              <p>{row.probe.checks.join(" ")}</p>
              <pre>{row.probe.bundle?.table}</pre>
              <p>{row.probe.bundle?.instructions}</p>
              <ol>
                {row.probe.history.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ol>
            </details>
          </div>
        </details>
      )}
    </section>
  );
}

export function FrontierEvidence({ first, second, scoring }: Props) {
  const { t } = useLocale();
  const [result, setResult] = useState<Comparison | "error">();
  const [attempt, retry] = useState(0);
  const { overall, advanced, paired } = scoring.values;
  useEffect(() => {
    const controller = new AbortController();
    async function compare() {
      if (first.file !== second.file || !first.frontier || !second.frontier) throw new Error();
      const res = await fetch("/benchmark/" + first.file, { signal: controller.signal });
      if (!res.ok) throw new Error();
      const runs = await readFrontier(
        await res.json(),
        first.file === "frontier-zh.json" ? "zh" : "en",
      );
      const find = (row: LeaderRow) =>
        runs.find((r) => r.live.id === row.model && r.createdAt === row.createdAt);
      const a = find(first),
        b = find(second);
      if (!a || !b) throw new Error();
      if (!controller.signal.aborted)
        setResult(frontierGap(a.pairs, b.pairs, { overall, advanced, paired }));
    }
    compare().catch(() => {
      if (!controller.signal.aborted) setResult("error");
    });
    return () => controller.abort();
  }, [first, second, overall, advanced, paired, attempt]);
  if (result === "error")
    return (
      <button
        onClick={() => {
          setResult(undefined);
          retry(attempt + 1);
        }}
      >
        {t("Could not verify records. Retry", "记录校验失败，点击重试")}
      </button>
    );
  if (!result) return <p role="status">{t("Checking paired records…", "正在核对配对记录…")}</p>;
  return <Evidence result={result} />;
}
