import { ArrowUpRight, BookOpenText, ChevronRight, Download } from "lucide-react";
import { useLocale } from "@/components/locale";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import hidden from "../../../public/benchmark/hidden.json";
import type { HiddenPair, HiddenRow } from "./hidden";
import { ModelMarks } from "./model-marks";
import styles from "./leaderboard.module.css";
import s from "./result-notes.module.css";
import { More, ModelScore } from "./result-notes";
import chart from "./hidden.module.css";

const { repeats } = hidden;
const comparisons = hidden.reports.all.pairs.length;
export const providerFor = (name: string) => (name.startsWith("GPT") ? "OpenAI" : "Paratera");
const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2);
const range = (ci: number[]) => "[" + ci.map((x) => x.toFixed(2)).join(", ") + "]";
const probability = (p: number) => (p < 0.0001 ? p.toExponential(2) : p.toFixed(4));
const short = (row: HiddenRow) =>
  row.name
    .split(" → ")
    .map((part) => part.replace(/^GPT-\S+\s+/, ""))
    .join(" → ");

export function HiddenRules() {
  const { locale, t } = useLocale();
  const docs = locale === "zh" ? "zh/leaderboard.md" : "leaderboard.md";
  return (
    <Dialog>
      <DialogTrigger className={styles.action}>
        <BookOpenText size={16} />
        {t("How we rank", "排名规则")}
      </DialogTrigger>
      <DialogContent
        className={s.dialog + " sm:max-w-xl max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]"}
      >
        <DialogTitle>{t("How we rank", "排名规则")}</DialogTitle>
        <DialogDescription>Frontier 100 · {t("Hidden test", "隐藏测试集")}</DialogDescription>
        <div className={s.notes}>
          <More title={t("100 cross-store orders", "100 道跨店采购题")}>
            <p>
              {t(
                "Each order has 625 or 1,024 possible bundles. The model reads ten requests and picks the best bundle, or answers NONE if no bundle qualifies. The 50 Chinese and 50 English tasks are distinct. We keep the tasks and answers private.",
                "每题有 625 或 1,024 种候选组合。模型读完十轮需求，选出最优方案，无解时答 NONE。中文和英文各 50 题，题目互不重复。为保留复测价值，题面与答案不公开。",
              )}
            </p>
          </More>
          <More title={t("Accuracy and repeats", "正确率与复测")} expanded>
            <p>
              {t(
                `Each entry answers every task ${repeats} times. We score the final answer only, with equal weights. Truncation fails. Ties share a rank. Ten orders are infeasible, so always answering NONE would score 10%.`,
                `每个模型和组合独立作答 ${repeats} 次，只评最后一轮。每次作答权重相同，截断算错，同分并列。100 题中有 10 题无解，始终回答 NONE 也会得到 10%。`,
              )}
            </p>
          </More>
          <More title={t("Second calls", "何时调用第二个模型")}>
            <p>
              {t(
                "The first model’s answer goes through a check. NONE, invalid codes and orders that break any requirement trigger a second call. So does any bundle that can improve with one swap. The second model sees the original task. Only the final answer is graded. Both calls count toward time and token usage.",
                "首答为 NONE、格式有误或违反条件时，第二个模型会根据原题独立重答。对于可行方案，逐件尝试替换，只要换一件就有更优解，也会交给第二个模型。只评最终答案，首答和重答都计入耗时和用量。",
              )}
            </p>
          </More>
          <More title={t("API, time and cost", "接口、耗时与费用")}>
            <p>
              {t(
                "All requests set a 1,536-token output limit. OpenAI used low reasoning effort. Paratera requests asked for direct answers with thinking disabled. Providers may implement these settings differently. Scores describe the tested configurations. Time includes network delays. Entries with unverified prices show a dash and receive no cost rank.",
                "两组请求的输出上限都设为 1,536 token。OpenAI 使用低推理强度，并行科技请求关闭思考。不同服务对这些参数的处理有差异，成绩只代表本次配置。耗时包括网络延迟。单价未核实的模型以“—”标注，不参与费用排名。",
              )}
            </p>
          </More>
          <More title={t("Reading the intervals", "怎样看置信区间")}>
            <p>
              {t(
                `We draw 20,000 paired bootstrap samples, keeping each task’s repeats together and preserving the mix of languages, changes and catalogue sizes. We apply a Bonferroni correction for ${comparisons} pairs across both boards in the selected view.`,
                `按题目语言、变更类型和候选组合数分层，配对重采样 20,000 次。每次都保留同一题的全部复测结果。比较正确率差距时，对当前语言范围内两个榜单的 ${comparisons} 组比较做 Bonferroni 校正。`,
              )}
            </p>
          </More>
        </div>
        <div className={styles.links}>
          <a
            href={"https://github.com/lcxyalcx/SpecAgent-Lab/blob/main/docs/" + docs}
            target="_blank"
            rel="noreferrer"
          >
            {t("Full report", "完整报告")} <ArrowUpRight size={15} />
          </a>
          <a href="/benchmark/hidden.json" download>
            <Download size={15} /> {t("Summary data", "汇总数据")}
          </a>
          <a href="/benchmark/hidden-observations.json" download>
            <Download size={15} /> {t("Anonymized results", "匿名作答记录")}
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function HiddenModel({
  row,
  n,
  reference,
}: {
  row: HiddenRow;
  n: number;
  reference?: HiddenRow;
}) {
  const { t } = useLocale();
  const count = n * repeats;
  const correct = (r: HiddenRow) => Math.round((r.score * count) / 100);
  const stats = [
    [t("Feasible orders correct", "有解时选对"), `${row.feasibleHits}/${count * 0.9}`],
    [t("No match identified", "无解时答对"), `${row.correctNone}/${count * 0.1}`],
    [t("Answered NONE", "回答无解"), `${row.none}/${count}`],
    ...(row.team
      ? [
          [
            t("Draft accepted", "直接采纳首答"),
            `${count - Math.round((row.escalation * count) / 100)}/${count}`,
          ],
        ]
      : []),
    [t("Always right", "每次都对"), row.stable + "%"],
    [t("Mixed", "有对有错"), row.variable + "%"],
    [t("Always wrong", "每次都错"), 100 - row.stable - row.variable + "%"],
    [t("Mean time", "平均耗时"), (row.mean / 1000).toFixed(2) + " s"],
    [t("Cost per 1k", "每千次费用"), row.cost == null ? "—" : "$" + row.cost.toFixed(3)],
    [t("Mean tokens", "平均 token 数"), row.tokens == null ? "—" : row.tokens.toFixed(1)],
    [t("Truncated finals", "最终回答截断"), `${row.truncated}/${count}`],
  ];
  return (
    <Dialog>
      <DialogTrigger className={styles.model}>
        <ModelMarks name={row.name} />
        <span>
          <b>{row.name}</b>
          <ChevronRight size={15} />
        </span>
        <small>
          {providerFor(row.name)} · {t("95% CI", "95% 区间")} {row.ci.join("–")}%
          {row.truncated > 0 && t(` · ${row.truncated} cut short`, ` · 截断 ${row.truncated} 次`)}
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
          Frontier 100 · {providerFor(row.name)} ·{" "}
          {t(`${n} tasks × ${repeats} runs`, `${n} 道题 × ${repeats} 次作答`)}
        </DialogDescription>
        <ModelScore score={row.score} ci={row.ci} count={count} />
        <dl className={styles.stats + " " + chart.summary}>
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {row.cost == null && (
          <p className="text-xs text-stone-600">
            {t(
              "Price unverified. Usage includes all input and output tokens.",
              "单价尚未核实。用量含全部调用的输入和输出 token。",
            )}
          </p>
        )}
        {row.team && row.reasons && (
          <section className={styles.comparison}>
            <h3>{t("Why the second model answered", "为什么需要重答")}</h3>
            <dl className={styles.stats + " " + chart.summary}>
              {(
                [
                  [t("Answered NONE", "首答无解"), row.reasons.none],
                  [t("Incomplete", "首答未完成"), row.reasons.incomplete],
                  [t("Invalid code", "组合码错误"), row.reasons.invalid],
                  [t("Constraint violated", "违反约束"), row.reasons.infeasible],
                  [t("Better with one swap", "换一件可改进"), row.reasons.improvable],
                ] as const
              ).map(([label, num]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{num}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {reference && (
          <section className={styles.comparison}>
            <h3>
              {t(
                "Compared with " + reference.name + " alone",
                "与 " + reference.name + " 单独作答相比",
              )}
            </h3>
            <dl className={styles.stats}>
              <div>
                <dt>{t("Accuracy", "正确率")}</dt>
                <dd>
                  {signed(((correct(row) - correct(reference)) * 100) / count)}
                  {t(" pp", " 个百分点")}
                </dd>
              </div>
              <div>
                <dt>{t("Second calls", "兜底次数")}</dt>
                <dd>
                  {Math.round((row.escalation * count) / 100)}/{count}
                </dd>
              </div>
              <div>
                <dt>{t("Mean time", "平均耗时")}</dt>
                <dd>{signed((row.mean - reference.mean) / 1000)} s</dd>
              </div>
              <div>
                <dt>{t("Cost", "费用")}</dt>
                <dd>
                  {row.cost == null || reference.cost == null || reference.cost === 0
                    ? "—"
                    : signed((row.cost / reference.cost - 1) * 100) + "%"}
                </dd>
              </div>
            </dl>
          </section>
        )}
        <section className={styles.modelDetail + " " + s.bars}>
          <h3>{t("Accuracy by run", "每次复测的正确率")}</h3>
          {row.rounds.map((score, i) => (
            <div key={i}>
              <span>{t(`Run ${i + 1}`, `第 ${i + 1} 次`)}</span>
              <span aria-hidden className={styles.track}>
                <i style={{ width: score + "%" }} />
              </span>
              <strong>{score}%</strong>
            </div>
          ))}
        </section>
      </DialogContent>
    </Dialog>
  );
}

export function HiddenComparison({
  models,
  pairs,
  index,
  select,
  groupLabels,
}: {
  models: HiddenRow[];
  pairs: HiddenPair[];
  index: number;
  select: (index: number) => void;
  groupLabels: Record<string, string>;
}) {
  const { t } = useLocale();
  const pair = pairs[index];
  const label = (id: string) => short(models.find((row) => row.id === id)!);
  const a = label(pair.a);
  const b = label(pair.b);
  const uncertain = pair.adjusted[0] <= 0 && pair.adjusted[1] >= 0;
  const more = [
    [a, pair.wins],
    [t("Tie", "持平"), pair.ties],
    [b, pair.losses],
  ] as const;
  return (
    <section
      id="accuracy-gap"
      tabIndex={-1}
      className={styles.trends + " " + chart.panel + " " + s.panel}
    >
      <div className={chart.heading}>
        <h2>{t("Accuracy gap", "正确率差距")}</h2>
        <div className={styles.filters}>
          <label>
            {t("Compare", "对比对象")}
            <select value={index} onChange={(e) => select(Number(e.target.value))}>
              {pairs.map(({ a, b }, i) => (
                <option key={a + b} value={i}>
                  {label(a)} − {label(b)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className={chart.comparison} aria-live="polite">
        <div className={chart.gap}>
          <strong key={index} className={s.amount}>
            {signed(pair.gap)} <small>{t("percentage points", "个百分点")}</small>
          </strong>
          <p>
            {uncertain
              ? t(
                  "The adjusted interval includes zero. Neither entry has a clear lead.",
                  "校正后区间含 0，领先优势不确定。",
                )
              : pair.adjustedP >= 0.05
                ? t(
                    `The adjusted interval favors ${a}. The paired permutation test is less conclusive (adjusted p = ${probability(pair.adjustedP)}).`,
                    `校正后的区间支持 ${a} 领先。配对置换检验的证据较弱，校正后 p = ${probability(pair.adjustedP)}。`,
                  )
                : t(
                    a + " leads on this set even after adjustment.",
                    "校正后，" + a + " 在这批题上仍有优势。",
                  )}
          </p>
          <dl className={chart.intervals}>
            <div>
              <dt>{t("Paired 95% CI", "配对 95% 区间")}</dt>
              <dd>{range(pair.ci)}</dd>
            </div>
            <div>
              <dt>{t("Adjusted 95% CI", "校正后 95% 区间")}</dt>
              <dd>{range(pair.adjusted)}</dd>
            </div>
          </dl>
        </div>
        <div>
          <h3>{t("More correct answers per task", "逐题胜负")}</h3>
          <div className={chart.bar + " " + s.split} aria-hidden>
            {more.map(([name, count]) => (
              <i key={name} style={{ flex: count }} />
            ))}
          </div>
          <dl className={chart.counts}>
            {more.map(([name, count]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{t(`${count} ${count === 1 ? "task" : "tasks"}`, `${count} 题`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <More className={chart.checks} title={t("Sensitivity and paired test", "分组复核与配对检验")}>
        <p className={chart.note}>
          {t(
            `Intervals use 20,000 paired resamples. We keep repeat answers together and adjust for all ${comparisons} comparisons across both boards.`,
            `按题目配对重采样 20,000 次，保留同一题的全部作答记录。校正范围包括两个榜单内的 ${comparisons} 组比较。`,
          )}
        </p>
        <p>
          {t(
            `We omit each group in turn and compare accuracy on the remaining ${pair.omitGroup[0].n} tasks. Each gap is ${a} minus ${b}, in percentage points.`,
            `每次去掉一类题，用其余 ${pair.omitGroup[0].n} 题重算正确率。下表为 ${a} 减去 ${b} 的差值，单位为百分点。`,
          )}
        </p>
        <dl>
          {pair.omitGroup.map(({ name, score }) => (
            <div key={name}>
              <dt>{t("Omit " + groupLabels[name], "去掉" + groupLabels[name] + "题")}</dt>
              <dd>{signed(score)}</dd>
            </div>
          ))}
        </dl>
        <p>
          {t(
            "As a separate check, we run an exact two-sided paired permutation test. It assumes the two model labels are exchangeable within each task, keeping repeated answers together.",
            "另做双侧配对置换检验。假设同一题上双方的模型标签可以互换，每次交换都保留这道题的整组复测结果。",
          )}
        </p>
        <p>
          <b>p = {probability(pair.permutationP)}</b> ·{" "}
          {t(`Bonferroni (${comparisons} pairs)`, `Bonferroni 校正（${comparisons} 组）`)}{" "}
          <b>p = {probability(pair.adjustedP)}</b>
        </p>
      </More>
    </section>
  );
}
