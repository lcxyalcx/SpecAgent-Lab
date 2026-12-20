import { BookOpenText, ChevronRight } from "lucide-react";
import { rankingName, ReleaseDownloads, RetestRules, type Release } from "./retest";
import { useLocale } from "@/components/locale";
import type { GradeReport, GradeRow, GradeReports, VendorReport } from "./graded";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ModelMarks } from "./model-marks";
import { GradedTasks } from "./graded-tasks";
import { grades } from "./difficulty";
import styles from "./leaderboard.module.css";
import s from "./result-notes.module.css";
import { More, ModelScore } from "./result-notes";
import css from "./graded.module.css";

const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2);
const percent = (n: number) => n.toFixed(2) + "%";

export function GradedRules({ release }: { release: Release }) {
  const { t } = useLocale();
  return (
    <Dialog>
      <DialogTrigger className={styles.action}>
        <BookOpenText size={16} /> {t("How we rank", "排名规则")}
      </DialogTrigger>
      <DialogContent
        className={s.dialog + " sm:max-w-xl max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]"}
      >
        <DialogTitle>{t("How we rank", "排名规则")}</DialogTitle>
        <DialogDescription>Graded 120 · {t("Public tasks", "公开测试集")}</DialogDescription>
        <div className={s.notes}>
          <More title={t("Three levels, equal weight", "三档难度，权重相同")}>
            <p>
              {t(
                "Each level has 20 Chinese and 20 English tasks with distinct catalogs. The last request changes the answer. L1 restates the current requirements for picking one item from five. L2 adds shipping fees and revises one of several requirements. L3 asks for one item from each of two groups, with shipping charged once per store.",
                "每档中文、英文各 20 题，每题使用不同的商品表。最后一次修改都会改变正确答案。L1 从五件商品中选一件，末轮会列出当前条件。L2 从八件商品中选一件，要计入运费并识别哪项条件变了。L3 从两组商品中各选一件，同店只收一次运费。",
              )}
            </p>
          </More>
          <More title={t("Final choice", "如何计分")} expanded>
            <p>
              {t(
                "One call includes the full request history. Each entry answers each task independently three times. The final ID must match the best choice exactly. Truncation counts as a miss. All attempts carry equal weight and ties share a rank. Frontier 100 is ranked separately.",
                "模型一次收到商品表和逐轮要求，包含历次修改。每个模型或组合每题独立作答三次，只评最终答案。有解时须选出最优商品或组合，无解时须回答 NONE。回答被截断算错。每次作答权重相同，同分并列。Frontier 100 单独排名。",
              )}
            </p>
          </More>
          <RetestRules release={release} />
          <More title={t("Constant answers", "始终填同一个答案会得多少分？")}>
            <p>
              {t(
                "Each level has four unsolvable tasks. Always answering NONE scores 10%. On the combined Chinese and English tasks, repeating the most frequent correct ID in each level scores 20% (8 of 40). That ID is chosen after seeing the answers.",
                "每档 40 题中有 4 题无解，始终回答 NONE 的正确率为 10%。查看中英文参考答案后，每档选出最常见的正确编号，整档都填这个编号，可答对 8 题，正确率为 20%。",
              )}
            </p>
          </More>
          <More title={t("Fallback and usage", "兜底与用量")}>
            <p>
              {t(
                "All teams use the V1 feasibility check. A complete, valid choice that meets all hard constraints passes, even if another choice is better. Otherwise, including NONE, the second model answers from scratch. Time and tokens include both calls. Paratera prices are unverified.",
                "所有组合都使用约束检查（V1）。首答完整、编号有效且满足所有硬性条件就采纳，即使还有更好的选择。首答为 NONE 或未通过检查时，第二个模型根据相同的输入独立重答。发生兜底时，两次调用的耗时和 token 用量都计入总数。并行科技的单价尚未核实。",
              )}
            </p>
          </More>
          <More title={t("95% intervals", "95% 置信区间")}>
            <p>
              {t(
                "We resample whole tasks 20,000 times within level and language, keeping all models and repeats together. Team gaps use paired samples. Intervals are unadjusted for multiple comparisons.",
                "按难度和语言分层，以题为单位重复抽样 20,000 次。每次抽中一道题，就保留所有模型和组合在该题上的三次作答。组合与单模型的正确率差按同题配对计算，置信区间未做多重比较校正。",
              )}
            </p>
          </More>
        </div>
        <ReleaseDownloads run="graded" />
      </DialogContent>
    </Dialog>
  );
}

export function GradedModel({
  row,
  report,
  repeats,
  title,
}: {
  row: GradeRow;
  report: GradeReport;
  repeats: number;
  title: string;
}) {
  const { t } = useLocale();
  const total = report.n * repeats;
  const label = rankingName(row.id, row.name, t);
  const correct = Math.round((row.score * total) / 100);
  const taken = Math.round((row.escalation * total) / 100);
  const noSolution = report.noSolution * repeats;
  const stats = [
    [t("Feasible orders", "有解时选对"), correct - row.correctNone + "/" + (total - noSolution)],
    [t("No match", "无解时答对"), row.correctNone + "/" + noSolution],
    [t("Mean time", "平均耗时"), row.mean + " ms"],
    [t("P95 time", "P95 耗时"), row.p95 + " ms"],
    [t("Mean tokens", "平均 token 数"), row.tokens],
    [t("Truncated finals", "最终答案截断次数"), row.truncated + "/" + total],
    ...(row.team
      ? [
          [t("Drafts kept", "采纳首答"), total - taken + "/" + total],
          [t("Fallbacks", "兜底次数"), taken + "/" + total],
        ]
      : []),
  ];
  return (
    <Dialog>
      <DialogTrigger className={styles.model}>
        <ModelMarks name={row.name} />
        <span>
          <b title={label === row.name ? undefined : row.name}>{label}</b>
          <ChevronRight size={15} />
        </span>
        <small>
          {t("95% CI", "95% 置信区间")} {row.ci.join("–")}%
        </small>
      </DialogTrigger>
      <DialogContent
        className={s.dialog + " sm:max-w-lg max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]"}
      >
        <DialogTitle className={styles.modelHeading}>
          <ModelMarks name={row.name} />
          {row.name}
        </DialogTitle>
        <DialogDescription>
          Graded 120 · {title} ·{" "}
          {t(`${report.n} tasks × ${repeats} runs`, `${report.n} 题 × ${repeats} 次作答`)}
        </DialogDescription>
        <ModelScore score={row.score} ci={row.ci} count={total} />
        <dl className={styles.stats}>
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <section className={styles.modelDetail + " " + s.bars}>
          <h3>{t("Accuracy by level", "各难度的正确率")}</h3>
          {grades.map((g) => (
            <div key={g}>
              <span>{g}</span>
              <span aria-hidden className={styles.track}>
                <i style={{ width: row.levels[g] + "%" }} />
              </span>
              <strong>{percent(row.levels[g])}</strong>
            </div>
          ))}
        </section>
      </DialogContent>
    </Dialog>
  );
}

export function GradeSeparation({
  reports,
  language,
}: {
  reports: GradeReports["all"];
  language: keyof GradeReports;
}) {
  const { t } = useLocale();
  return (
    <section id="graded-comparison" className={styles.trends + " " + s.panel}>
      <h2>{t("Which tasks separate the models?", "哪些题能区分模型？")}</h2>
      <p>
        {t(
          "Bars count tasks that only some models passed (at least two correct answers in three runs). Ranges show the lowest and highest accuracy.",
          "每题三次作答中至少答对两次算通过。色条表示只有部分模型通过的题目占比，百分数为该档单模型的最低和最高正确率。",
        )}
      </p>
      <div className={css.distribution + " " + s.bars}>
        {grades.map((g) => {
          const { n, mixed, rows } = reports[g];
          const scores = rows.filter((r) => !r.team).map((r) => r.score);
          return (
            <div key={g}>
              <strong>{g}</strong>
              <span aria-hidden>
                <i style={{ width: (mixed / n) * 100 + "%" }} />
              </span>
              <b>
                {mixed} / {n}
              </b>
              <small>
                {percent(Math.min(...scores))} – {percent(Math.max(...scores))}
              </small>
              <GradedTasks level={g} language={language} teams={false} defaultMixed />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function GradedComparison({ rows, title }: { rows: GradeRow[]; title: string }) {
  const { t } = useLocale();
  const columns = [
    t("Team", "模型组合"),
    t("Accuracy (pp)", "正确率差（百分点）"),
    t("95% interval (pp)", "95% 置信区间（百分点）"),
    t("Mean time (ms)", "平均耗时 (毫秒)"),
    t("Mean tokens", "平均 token 数"),
  ];
  return (
    <section id="graded-comparison" className={styles.trends + " " + s.panel}>
      <h2>{t("Teams vs. the second model alone", "模型组合与单用兜底模型相比，表现如何？")}</h2>
      <p>
        {title} ·{" "}
        {t(
          "Team − second model alone. Negative time and token gaps mean savings.",
          "组合的结果减去兜底模型单独作答的结果。耗时差为负表示更快，用量差为负表示消耗的 token 更少。",
        )}
      </p>
      <table className={css.delta}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(
            ({ id, name, vsSolo: d }) =>
              d && (
                <tr key={id}>
                  <th scope="row" title={name}>
                    {rankingName(id, name, t)}
                  </th>
                  <td data-improved={d.score > 0}>
                    <small>{columns[1]}</small>
                    {signed(d.score)}
                  </td>
                  <td>
                    <small>{columns[2]}</small>[{d.ci.map((v) => v.toFixed(2)).join(", ")}]
                  </td>
                  <td data-improved={d.mean < 0}>
                    <small>{columns[3]}</small>
                    {signed(d.mean)}
                  </td>
                  <td data-improved={d.tokens < 0}>
                    <small>{columns[4]}</small>
                    {signed(d.tokens)}
                  </td>
                </tr>
              ),
          )}
        </tbody>
      </table>
      <p>
        {t(
          "Paired intervals are unadjusted. A range spanning zero leaves the accuracy lead uncertain.",
          "置信区间按同题配对计算，未做多重比较校正。区间包含 0 时，正确率差异尚不明确。",
        )}
      </p>
    </section>
  );
}

export function GradedVendors({
  report,
  title,
  repeats,
}: {
  report: VendorReport;
  title: string;
  repeats: number;
}) {
  const { t } = useLocale();
  const { same, cross, delta, ci, n } = report;
  const attempts = n * repeats * 2;
  const columns = [
    t("Pairing", "搭配"),
    t("Accuracy", "正确率"),
    t("Fallback", "兜底率"),
    t("Mean time (ms)", "平均耗时 (毫秒)"),
    t("Mean tokens", "平均 token 数"),
  ];
  const groups = [
    [t("Same vendor", "同厂"), same],
    [t("Cross-vendor", "跨厂"), cross],
  ] as const;
  const interval = "[" + ci.score.map((v) => v.toFixed(2)).join(", ") + "]";
  const uncertain = ci.score[0] <= 0 && ci.score[1] >= 0;
  return (
    <section id="graded-vendors" className={styles.trends + " " + s.panel}>
      <h2>{t("Same vs. cross-vendor teams", "同厂商与跨厂商组合")}</h2>
      <p>
        {title} · {t("Original Qwen and GLM teams", "仅统计首批 Qwen 和 GLM 的四种搭配")} ·{" "}
        {t(`Each group covers ${attempts} decisions`, `每组 ${attempts} 次决策`)}
      </p>
      <table className={css.delta}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map(([name, r]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {[
                percent(r.score),
                percent(r.escalation),
                r.mean.toFixed(2),
                r.tokens.toFixed(2),
              ].map((v, i) => (
                <td key={columns[i + 1]}>
                  <small>{columns[i + 1]}</small>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {t(
          `Cross − same vendor · ${signed(delta.score)} pp · Paired 95% CI ${interval}`,
          `跨厂 − 同厂 · 正确率差 ${signed(delta.score)} 个百分点 · 95% 配对置信区间 ${interval}`,
        )}
        {uncertain && t(" · No clear lead", " · 优势尚不确定")}
      </p>
      <More title={t("Pairings and weights", "搭配与权重")}>
        <p>
          {t(
            "GLM-4.5-AirX and Qwen3.8-Flash each pair with GLM-5.2 and Qwen3.8-Max. Each group averages two equally weighted pairings. Intervals are unadjusted for multiple comparisons.",
            "GLM-4.5-AirX 和 Qwen3.8-Flash 分别作为首答模型。每款都测试两种兜底模型，分别为 GLM-5.2 和 Qwen3.8-Max。同厂和跨厂各有两种搭配，按相同权重取平均。置信区间未做多重比较校正。",
          )}
        </p>
      </More>
    </section>
  );
}
