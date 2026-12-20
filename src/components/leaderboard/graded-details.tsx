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
                "每档中文和英文各 20 题，使用不同目录，最后一轮要求都会改变答案。L1 在末轮列出当前要求，从五件商品中选一件。L2 加入运费，需跟踪多项要求的变更。L3 从两组商品里各选一件，同店只收一次运费。",
              )}
            </p>
          </More>
          <More title={t("Final choice", "最终选择")} expanded>
            <p>
              {t(
                "One call includes the full request history. Each entry answers each task independently three times. The final ID must match the best choice exactly. Truncation counts as a miss. All attempts carry equal weight and ties share a rank. Frontier 100 is ranked separately.",
                "每次请求包含全部轮次，每个配置对同一题独立作答三次。只评最后一轮，编号须与最优选择完全一致。截断计错。每次作答等权，同分并列。Frontier 100 单独排名。",
              )}
            </p>
          </More>
          <RetestRules release={release} />
          <More title={t("Constant answers", "固定答案基线")}>
            <p>
              {t(
                "Each level has four unsolvable tasks. Always answering NONE scores 10%. On the combined Chinese and English tasks, repeating the most frequent correct ID in each level scores 20% (8 of 40). That ID is chosen after seeing the answers.",
                "每档有四道无解题，始终回答 NONE 可得 10%。中英文合计时，若看过答案后为每档挑出最常出现的正确编号，每题都填这个编号，各档都能答对 8/40，正确率为 20%。",
              )}
            </p>
          </More>
          <More title={t("Fallback and usage", "兜底与用量")}>
            <p>
              {t(
                "All teams use the V1 feasibility check. A complete, valid choice that meets all hard constraints passes, even if another choice is better. Otherwise, including NONE, the second model answers from scratch. Time and tokens include both calls. Paratera prices are unverified.",
                "所有组合都使用 V1 可行性检查。首答正常结束、编号有效且满足全部硬约束就直接采纳，不判断是否最优。其他情况由第二个模型根据原题独立作答，包括首答为 NONE 的情况。耗时和 token 用量包含两次调用。并行科技单价尚未核实。",
              )}
            </p>
          </More>
          <More title={t("95% intervals", "95% 区间")}>
            <p>
              {t(
                "We resample whole tasks 20,000 times within level and language, keeping all models and repeats together. Team gaps use paired samples. Intervals are unadjusted for multiple comparisons.",
                "按难度和题目语言分层，整题重采样 20,000 次，每次保留同一题的所有模型和复测结果。组合与单模型的分差使用配对区间。区间未做多重比较校正。",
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
    [t("Truncated finals", "终答截断"), row.truncated + "/" + total],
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
          {t("95% CI", "95% 区间")} {row.ci.join("–")}%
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
          <h3>{t("Accuracy by level", "分档正确率")}</h3>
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
          "三次答对至少两次算通过。色条表示只有部分模型通过的题数，右侧是各档正确率范围。",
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
    t("Accuracy (pp)", "正确率 (百分点)"),
    t("95% interval (pp)", "95% 区间 (百分点)"),
    t("Mean time (ms)", "平均耗时 (毫秒)"),
    t("Mean tokens", "平均 token 数"),
  ];
  return (
    <section id="graded-comparison" className={styles.trends + " " + s.panel}>
      <h2>{t("Teams vs. the second model alone", "加上首答模型后，表现如何？")}</h2>
      <p>
        {title} ·{" "}
        {t(
          "Team − second model alone. Negative time and token gaps mean savings.",
          "组合减去兜底模型单独作答的结果。耗时和用量为负表示节省。",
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
          "配对区间未做多重比较校正。区间含 0 时，无法确认谁更准。",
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
      <h2>{t("Same vs. cross-vendor teams", "同厂与跨厂")}</h2>
      <p>
        {title} · {t("Original Qwen and GLM teams", "首轮 Qwen 与 GLM 组合")} ·{" "}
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
          `跨厂 − 同厂 · 正确率 ${signed(delta.score)} 个百分点 · 配对 95% 区间 ${interval}`,
        )}
        {uncertain && t(" · No clear lead", " · 优势尚不确定")}
      </p>
      <More title={t("Pairings and weights", "搭配与权重")}>
        <p>
          {t(
            "GLM-4.5-AirX and Qwen3.8-Flash each pair with GLM-5.2 and Qwen3.8-Max. Each group averages two equally weighted pairings. Intervals are unadjusted for multiple comparisons.",
            "GLM-4.5-AirX 和 Qwen3.8-Flash 先答，分别搭配 GLM-5.2 和 Qwen3.8-Max 兜底。同厂、跨厂各两种搭配，权重相同。区间未做多重比较校正。",
          )}
        </p>
      </More>
    </section>
  );
}
