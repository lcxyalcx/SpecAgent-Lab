import { useLocale } from "@/components/locale";
import core from "../../../public/benchmark/core-vendor.json";
import type { VendorReport } from "@/lib/suite/vendor-comparison";
import type { HiddenRow } from "./hidden";
import { ModelMarks } from "./model-marks";
import styles from "./leaderboard.module.css";
import s from "./result-notes.module.css";
import { More } from "./result-notes";
import css from "./vendor-panel.module.css";

type Metric = keyof VendorReport["delta"];

function formatMetric(value: number, key: Metric, signed = false) {
  const magnitude = Math.abs(value);
  const amount = key === "mean" ? (magnitude / 1000).toFixed(3) : magnitude.toFixed(2);
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
  return sign + amount;
}

function modelLabel(row: HiddenRow, role: "draft" | "fallback") {
  const label = row.name.split(" → ")[role === "draft" ? 0 : 1];
  return (
    <span className={css.name}>
      <ModelMarks name={label} />
      {label}
    </span>
  );
}

export function VendorPanel({
  report,
  models,
  language,
}: {
  report: VendorReport;
  models: HiddenRow[];
  language: "all" | "en" | "zh";
}) {
  const { t } = useLocale();
  const { n, grid, same, cross, delta, ci } = report;
  const comparison = core.reports[language];
  const perSide = language === "all" ? 360 : 180;
  const accepted = (pct: number) => perSide - Math.round((pct * perSide) / 100);
  const teams = grid.map((ids) =>
    ids.map((id) => {
      const team = models.find((row) => row.id === id);
      if (!team) throw new Error("Missing team in the vendor comparison");
      return team;
    }),
  );
  const metrics: { key: Metric; label: string }[] = [
    { key: "score", label: t("Accuracy", "正确率") },
    { key: "escalation", label: t("Fallback", "兜底率") },
    { key: "mean", label: t("Mean (s)", "耗时 (秒)") },
    { key: "tokens", label: t("Tokens", "Token 数") },
  ];
  const gap = Math.abs(delta.score).toFixed(2);
  const change = delta.score > 0 ? t("higher", "高") : t("lower", "低");
  const uncertain = ci.score[0] <= 0 && ci.score[1] >= 0;
  const attempts = n * teams[0][0].rounds.length * 2;
  const retained = (pct: number) => attempts - Math.round((pct * attempts) / 100);
  function tables(panel: "frontier" | "core") {
    const { same, cross, delta, ci } = panel === "core" ? comparison : report;
    const stats = core.teams[language];
    const score = (team: HiddenRow) => {
      if (panel === "frontier") return team.score;
      const entry = stats[team.id as keyof typeof stats];
      return (100 * entry.hits) / entry.total;
    };
    return (
      <div className={css.body}>
        <table className={css.matrix}>
          <caption>{t("Accuracy by pairing", "各组合正确率")}</caption>
          <thead>
            <tr>
              <th scope="col">
                {t("Draft ↓", "首答 ↓")}
                <br />
                {t("Fallback →", "兜底 →")}
              </th>
              {teams[0].map((team) => (
                <th key={team.id} scope="col">
                  {modelLabel(team, "fallback")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.map((row, i) => (
              <tr key={row[0].id}>
                <th scope="row">{modelLabel(row[0], "draft")}</th>
                {row.map((team, j) => (
                  <td key={team.id} data-cross={i !== j}>
                    <strong>{score(team).toFixed(2)}%</strong>
                    <small>{i === j ? t("Same", "同厂商") : t("Cross", "跨厂商")}</small>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <table className={css.metrics}>
          <caption>{t("Group means and paired differences", "两组均值与差距")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("Metric", "指标")}</th>
              <th scope="col">{t("Same", "同厂商")}</th>
              <th scope="col">{t("Cross", "跨厂商")}</th>
              <th scope="col">
                <div>
                  <span>{t("Cross − same", "跨厂商 − 同厂商")}</span>
                  <span>{t("95% CI", "95% 区间")}</span>
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(({ key, label }) => {
              const suffix = key === "score" || key === "escalation" ? "%" : "";
              return (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>
                    {formatMetric(same[key], key)}
                    {suffix}
                  </td>
                  <td>
                    {formatMetric(cross[key], key)}
                    {suffix}
                  </td>
                  <td>
                    <div>
                      <strong>{formatMetric(delta[key], key, true)}</strong>
                      <span>[{ci[key].map((x) => formatMetric(x, key)).join(", ")}]</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <section
      id="vendor-comparison"
      aria-labelledby="vendor-title"
      tabIndex={-1}
      className={styles.trends + " " + css.panel + " " + s.panel}
    >
      <header>
        <h2 id="vendor-title">{t("Same vs. cross-vendor teams", "同厂与跨厂")}</h2>
        <span>{t(`Exploratory · ${n} tasks`, `探索性对照 · ${n} 题`)}</span>
      </header>
      <p>
        {delta.score === 0
          ? t("Both groups have the same average accuracy.", "两组的平均正确率相同。")
          : t(
              `Cross-vendor accuracy was ${gap} percentage points ${change}.`,
              `跨厂组合正确率${change} ${gap} 个百分点。`,
            )}
        {uncertain &&
          t(
            " The 95% interval includes zero, so the lead is uncertain.",
            "95% 区间含 0，领先优势不确定。",
          )}
      </p>
      <p>
        {t(
          `Drafts kept · Same vendor ${retained(same.escalation)}/${attempts} · Cross-vendor ${retained(cross.escalation)}/${attempts}.`,
          `采纳首答 · 同厂 ${retained(same.escalation)}/${attempts} · 跨厂 ${retained(cross.escalation)}/${attempts}。`,
        )}
        {Math.min(same.escalation, cross.escalation) >= 99 &&
          t(
            " The fallback answered independently, so the gap mainly reflects variation across repeated calls.",
            "兜底模型独立作答，分差主要来自复测波动。",
          )}
      </p>
      {tables("frontier")}
      <More title={t("Core 30 · What changes on simpler tasks?", "Core 30 · 换成单件选购会怎样？")}>
        <aside className={css.core}>
          <p>
            {t(
              `The same four teams ran on 30 public tasks. Same-vendor teams kept ${accepted(comparison.same.escalation)} of ${perSide} drafts and scored ${comparison.same.score}%. Cross-vendor teams kept ${accepted(comparison.cross.escalation)} and scored ${comparison.cross.score}%.`,
              `同样四种搭配再测 30 道公开题。同厂、跨厂各作答 ${perSide} 次。同厂商组合采纳了 ${accepted(comparison.same.escalation)} 次首答，正确率 ${comparison.same.score}%。跨厂商组合采纳了 ${accepted(comparison.cross.escalation)} 次，正确率 ${comparison.cross.score}%。`,
            )}
          </p>
          <p>
            {t(
              `Cross minus same is ${comparison.delta.score} percentage points (95% interval [${comparison.ci.score.join(", ")}]). Here the check only requires a listed item within budget. These results are separate from the ranking.`,
              `跨厂商减同厂商为 ${comparison.delta.score} 个百分点，95% 区间 [${comparison.ci.score.join(", ")}]。这里仅检查首答是否选中目录内且未超预算的商品，结果不计入排名。`,
            )}
          </p>
          {tables("core")}
        </aside>
      </More>
      <More title={t("Pairings and intervals", "搭配与区间算法")}>
        <p className={css.note}>
          {t(
            "Only GLM and Qwen have all four pairings. Each counts equally. Accuracy and fallback gaps are in percentage points. Time and tokens include both calls. The 95% intervals use 20,000 paired resamples of whole tasks. Each Core 30 task keeps its translations together. These exploratory intervals are unadjusted.",
            "仅 GLM 和 Qwen 有完整的四种搭配，结果只适用于这四组。每组权重相同。正确率和兜底率的差值以百分点计，耗时和用量含首答与兜底。按整题配对重采样 20,000 次，Core 30 同一题的两种译本一起抽取。探索性区间未做多重比较校正。",
          )}
        </p>
      </More>
    </section>
  );
}
