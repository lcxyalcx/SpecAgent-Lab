import { useState } from "react";
import { BookOpenText, ChevronRight, ExternalLink } from "lucide-react";
import { useLocale } from "@/components/locale";
import { labelFor, models } from "@/lib/suite/current";
import type {
  Contrast,
  RouteArm,
  RouteRelease,
  RouteReport,
  RouteRow,
} from "@/lib/suite/adaptive-types";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from "@/components/ui/dialog";
import { ModelMarks } from "./model-marks";
import { grades, useDifficulty } from "./difficulty";
import type { RoutingRun } from "./board-controls";
import { rankingName, ReleaseDownloads, RetestRules } from "./retest";
import { HybridBreakdown, HybridRules, HybridRoutes } from "./hybrid-details";
import styles from "./leaderboard.module.css";
import s from "./result-notes.module.css";
import { More, ModelScore } from "./result-notes";
import graded from "./graded.module.css";
import css from "./adaptive.module.css";

type Translate = ReturnType<typeof useLocale>["t"];
const pct = (value: number) => value.toFixed(2) + "%";
const usesGPT = (r: RouteArm) => r.models[0].startsWith("gpt-");
function modelLabel(id: string) {
  const model = models.find((m) => m === id);
  return model ? labelFor(model) : id;
}
export function entryName(r: RouteArm, t: Translate) {
  if (r.kind === "v1") return "V1 · " + r.name;
  if (r.id === "luna-hybrid") return r.name;
  if (r.kind === "hybrid") return t("Hybrid", "混合输入 · L3 质检");
  if (r.kind === "mixed") return t("Mixed input", "混合输入 · 无质检");
  const name =
    r.kind === "single"
      ? modelLabel(r.models[0])
      : r.kind === "direct"
        ? t("Level only", "仅按难度分配")
        : t("Adaptive", "自适应路由");
  const prefix = r.kind !== "single" && usesGPT(r) ? "GPT · " : "";
  return prefix + name + (r.compact ? t(" · Compact", " · 精简") : "");
}

export function RouteRules({ run, release }: { run: RoutingRun; release: RouteRelease }) {
  const { t } = useLocale();
  const originalInterruptions = release.interruptions - (release.openai?.interruptions ?? 0);
  return (
    <Dialog>
      <DialogTrigger className={styles.action}>
        <BookOpenText size={16} />
        {t("How we rank", "排名规则")}
      </DialogTrigger>
      <DialogContent
        className={s.dialog + " sm:max-w-2xl max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]"}
      >
        <DialogTitle>{t("How we rank", "排名规则")}</DialogTitle>
        <DialogDescription>
          {run === "hybrid" ? "Hybrid 120" : "Route 120"} ·{" "}
          {release.decisions.toLocaleString("en-US")} {t("decisions", "次决策")} ·{" "}
          {release.calls.toLocaleString("en-US")} {t("completed calls", "次已完成调用")}
        </DialogDescription>
        <div className={s.notes}>
          <More title={t("Tasks and scoring", "题目与计分")} expanded>
            <p>
              {t(
                "The three levels use the Graded 120 format with new catalogs. Each level has 20 Chinese and 20 English orders. Each entry answers every order three times. An exact final ID or a correct NONE earns one point. Truncated answers earn zero. Entries rank separately on each board by mean accuracy, with ties sharing a rank.",
                "沿用 Graded 120 的三档题型，换用全新目录，每档中英文各 20 题。每个配置每题独立作答三次，最终编号完全匹配或正确回答 NONE 得一分，截断计错。单模型与组合分榜按平均正确率排名，同分并列。",
              )}
            </p>
          </More>
          <RetestRules release={release} />
          <More title={t("Original and compact inputs", "原始与精简输入")}>
            <p>
              {t(
                "The original gives the full request history. Compact inputs keep every candidate and state the current rules. They omit free shipping on L1, add shipping to each L2 item and retain store fees on L3. Results include this preprocessing.",
                "原始输入包含逐轮需求。精简版先解析历史，保留所有候选和最终生效条件。L1 省去零运费，L2 把运费计入每件商品的总价，L3 保留各店运费。成绩包含这一步预处理的影响。",
              )}
            </p>
          </More>
          {run === "hybrid" ? (
            <HybridRules openai={!!release.openai} />
          ) : (
            <>
              <More title={t("Routing policies", "路由方案")}>
                <p>
                  {t(
                    "V1 sends NONE and failed format or feasibility checks to the second model. In the original study, Level only sends L1 and L2 to Qwen3.8-Max and L3 to GLM-5.2. Adaptive uses AirX first for L1 capacity changes. Max answers independently if that draft fails the stricter check. Direct and fallback answers are final.",
                    "V1 检查格式和硬约束，首答为 NONE 或未通过检查时由第二个模型重答。首轮仅按难度分配时，L1 和 L2 交给 Qwen3.8-Max，L3 交给 GLM-5.2。自适应版只在 L1 修改容量时让 AirX 先答，未通过更严格的检查则由 Max 独立重答。直答和兜底结果都不再重试。",
                  )}
                </p>
                {release.openai && (
                  <p>
                    {t(
                      "GPT · Level only uses Terra for L1 and L2 and Sol for L3. GPT · Adaptive gives Luna the first attempt on L1 capacity changes, with Terra as fallback. Both policies use either full or compact input at all levels.",
                      "GPT 仅按难度分配时，L1 和 L2 由 Terra 直答，L3 由 Sol 直答。GPT 自适应版仅在 L1 修改容量时让 Luna 先答，未通过检查则交给 Terra。两种方案都分别测试全程原文和全程精简输入。",
                    )}
                  </p>
                )}
              </More>
              <More title={t("Paired 95% intervals", "配对 95% 区间")}>
                <p>
                  {t(
                    "We resample whole orders 20,000 times within language and level, keeping all calls and repeats together. The two main comparisons use the original Adaptive · Compact against full-input GLM-5.2 and V1 Flash → Max. Other comparisons and subsets are exploratory. Intervals are unadjusted for multiple comparisons.",
                    "按语言和难度分层，整题重采样 20,000 次，保留同一题的全部配置和复测。主对照为首轮精简自适应路由分别与原始输入 GLM-5.2、V1 Flash → Max 比较。其余对照和分组结果用于探索。区间未做多重比较校正。",
                  )}
                </p>
              </More>
            </>
          )}
          <More title={t("Time and estimated cost", "耗时与估算费用")}>
            <p>
              {t(
                "Time includes local processing and checks, network time, discarded drafts and fallback. Estimates use uncached list prices per 1,000 decisions, without discounts or CPU costs. Actual charges may differ.",
                "总耗时包含本地处理与检查、网络、首答和兜底。按未缓存的原厂公开价格估算每千次决策费用，未计折扣和本地计算费用。实际扣费以账单为准。",
              )}
            </p>
          </More>
          <More title={t("Recorded usage", "实测用量")}>
            <p>
              {t(
                `Recorded usage totaled ${release.tokens.toLocaleString("en-US")} tokens, estimated at $${release.totalUsd.toFixed(4)}.`,
                `共记录 ${release.tokens.toLocaleString("en-US")} 个 token，按公开价格约合 ${release.totalUsd.toFixed(4)} 美元。`,
              )}
              {originalInterruptions > 0 &&
                (run === "hybrid"
                  ? t(
                      ` Latency includes retries for ${originalInterruptions} interrupted requests. Their token counts and cost are unknown.`,
                      `${originalInterruptions} 次中断后的重试等待已计入延迟。中断请求未返回用量，无法计价。`,
                    )
                  : t(
                      ` In the original run, all ${originalInterruptions} interruptions occurred on the second run of R007, with compact inputs to Qwen3.8-Max alone, Level only and Adaptive. Each affected Max call took about 239 seconds including retry waits. We kept these times. Interrupted attempts returned no token counts, so their cost is unknown.`,
                      `首批 ${originalInterruptions} 次中断均发生在 R007 的第二次作答，涉及精简输入下的 Qwen3.8-Max 单模型、仅按难度分配和自适应路由。受影响的 Max 调用各耗时约 239 秒，含重试等待，全部计入延迟。中断请求未返回用量，无法计价。`,
                    ))}
            </p>
          </More>
          <More title={t("Model prices", "各模型单价")}>
            <table className={styles.prices}>
              <caption>
                {t("List prices in USD per million tokens", "原厂单价，美元/百万 token")}
              </caption>
              <thead>
                <tr>
                  <th>{t("Model and source", "模型及来源")}</th>
                  <th>{t("Input", "输入")}</th>
                  <th>{t("Output", "输出")}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(release.prices).map(([name, p]) => (
                  <tr key={name}>
                    <th scope="row">
                      <a className={styles.compare} href={p.url} target="_blank" rel="noreferrer">
                        {modelLabel(name)} <ExternalLink size={13} />
                      </a>
                    </th>
                    <td>{p.input}</td>
                    <td>{p.output}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </More>
        </div>
        <ReleaseDownloads run={run} />
      </DialogContent>
    </Dialog>
  );
}

export function RouteDetails({
  run,
  row: r,
  count,
  title,
}: {
  run: RoutingRun;
  row: RouteRow;
  count: number;
  title: string;
}) {
  const { t } = useLocale();
  const { titles } = useDifficulty();
  const name = entryName(r, t);
  const label = rankingName(r.id, name, t);
  const marks = r.models.join(" → ");
  const fallback = Math.round((count * r.escalation) / 100);
  const metrics = [
    [t("Completed calls", "已完成调用"), count + fallback],
    [t("Fallbacks", "兜底次数"), fallback],
    [t("Mean time", "平均耗时"), r.mean + " ms"],
    [t("P95 time", "P95 耗时"), r.p95.toFixed(2) + " ms"],
    [t("Local time", "本地处理"), r.localMs + " ms"],
    [t("Tokens per decision", "每次 token"), r.tokens],
    [t("USD / 1k (est.)", "估算美元/千次"), "$" + r.cost.toFixed(4)],
    [t("Truncated finals", "终答截断"), r.truncated],
  ];
  return (
    <Dialog>
      <DialogTrigger className={styles.model}>
        <ModelMarks name={marks} />
        <span>
          <b title={label === name ? undefined : name}>{label}</b>
          <ChevronRight size={15} />
        </span>
        <small>
          {t("95% CI", "95% 区间")} {r.ci.map((v) => v.toFixed(2)).join("–")}%
        </small>
      </DialogTrigger>
      <DialogContent
        className={s.dialog + " sm:max-w-lg max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]"}
      >
        <DialogTitle className={styles.modelHeading}>
          <ModelMarks name={marks} />
          {name}
        </DialogTitle>
        <DialogDescription>
          {run === "hybrid" ? "Hybrid 120" : "Route 120"} · {title} ·{" "}
          {r.kind === "hybrid" || r.kind === "mixed"
            ? t("Only L2 uses compact input", "仅 L2 用精简输入")
            : r.compact
              ? t("Compact input", "精简输入")
              : t("Full history", "原始输入")}
        </DialogDescription>
        <ModelScore score={r.score} ci={r.ci} count={count} />
        <dl className={styles.stats}>
          {metrics.map(([label, v]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {r.team && (
          <div className={styles.comparison}>
            <h3>{t("First calls by model", "各模型首答次数")}</h3>
            {Object.entries(r.first).map(([id, n]) => (
              <div key={id} className={css.first}>
                <span>{modelLabel(id)}</span>
                <b>{n}</b>
              </div>
            ))}
            {fallback > 0 && (
              <div className={css.first}>
                <span>
                  {t("Fallback", "兜底")} ·{" "}
                  {modelLabel(r.id === "hybrid" ? r.models[0] : r.models[1])}
                </span>
                <b>{fallback}</b>
              </div>
            )}
          </div>
        )}
        {run === "hybrid" && <HybridBreakdown row={r} fallback={fallback} />}
        <section className={styles.modelDetail + " " + s.bars}>
          <h3>{t("Accuracy by level", "分档正确率")}</h3>
          {grades.map((g) => (
            <div key={g}>
              <span>
                {g} · {titles[g]}
              </span>
              <span aria-hidden className={styles.track}>
                <i style={{ width: r.levels[g] + "%" }} />
              </span>
              <strong>{pct(r.levels[g])}</strong>
            </div>
          ))}
        </section>
      </DialogContent>
    </Dialog>
  );
}

function format(value: number, digits: number, signed = false) {
  const amount = Math.abs(value);
  const label =
    amount > 0 && amount < 1 / 10 ** digits ? amount.toPrecision(2) : amount.toFixed(digits);
  return (value < 0 ? "−" : signed && value > 0 ? "+" : "") + label;
}

function finding(t: Translate, { ci: [low, high] }: Contrast, accuracy = false) {
  if (accuracy) {
    if (low >= 0) return { status: "good", label: t("No loss", "不降") };
    if (high < 0) return { status: "bad", label: t("Less accurate", "下降") };
  } else {
    if (high < 0) return { status: "good", label: t("Lower", "下降") };
    if (low > 0) return { status: "bad", label: t("Higher", "上升") };
  }
  return { status: "uncertain", label: t("Uncertain", "不确定") };
}

export function RouteReview({
  run,
  report,
  count,
  l3Count,
  title,
}: {
  run: RoutingRun;
  report: RouteReport;
  count: number;
  l3Count: number;
  title: string;
}) {
  const { t } = useLocale();
  const hybrid = run === "hybrid";
  const [route, setRoute] = useState(hybrid ? "hybrid" : "adaptive-compact");
  const [base, setBase] = useState("GLM-5.2");
  const singles = report.rows.filter((r) => !r.team);
  const previous = "Qwen3.8-Flash+Qwen3.8-Max";
  const strategies = report.rows
    .filter((r) => r.kind === (hybrid ? "hybrid" : "v2"))
    .sort((a, b) => Number(b.compact) - Number(a.compact));
  const a = strategies.find((r) => r.id === route)!;
  const b = report.rows.find((r) => r.id === base)!;
  const pair = report.pairs.find((p) => p.a === route && p.b === base)!;
  const shortcuts = hybrid
    ? usesGPT(a)
      ? [...a.models, "luna+" + a.models[1], "hybrid"]
      : ["GLM-5.2", "direct-compact", "adaptive-compact", "mixed"]
    : usesGPT(a)
      ? [a.models[1], a.models[2], "luna+" + a.models[1], a.id.replace("adaptive", "direct")]
      : null;
  const crossProvider = usesGPT(a) !== usesGPT(b);
  const measures = [
    ["score", t("Accuracy", "正确率"), 2],
    ["mean", t("Mean time (ms)", "平均耗时 (毫秒)"), 2],
    ["cost", t("USD / 1k (est.)", "估算美元/千次"), 4],
    ["tokens", t("Tokens", "Token 数"), 2],
  ] as const;
  const findings = {
    score: finding(t, pair.score, true),
    mean: finding(t, pair.mean),
    tokens: finding(t, pair.tokens),
    cost: finding(t, pair.cost),
  };
  const pass = [findings.score, findings.mean, findings.cost].every((f) => f.status === "good");
  const options = (rows: RouteRow[]) =>
    rows
      .filter((r) => r.id !== route)
      .map((r) => (
        <option key={r.id} value={r.id}>
          {entryName(r, t)}
        </option>
      ));
  return (
    <>
      <section className={styles.trends + " " + s.panel} id={run + "-comparison"}>
        <h2>{t("Route comparison", "路由对比")}</h2>
        <p>
          {title} ·{" "}
          {t(
            "Route − baseline · Accuracy in percentage points",
            "方案 − 对照 · 正确率差按百分点计",
          )}
        </p>
        <div className={styles.filters + " " + css.compare}>
          {strategies.length === 1 ? (
            <strong>{entryName(a, t)}</strong>
          ) : (
            <label>
              {t("Route", "方案")}
              <select
                value={route}
                onChange={(e) => {
                  if (e.target.value === base) setBase(route);
                  setRoute(e.target.value);
                }}
              >
                {strategies.map((r) => (
                  <option key={r.id} value={r.id}>
                    {entryName(r, t)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t("Compare with", "对照")}
            <select value={base} onChange={(e) => setBase(e.target.value)}>
              <optgroup label={t("Single models", "单模型")}>{options(singles)}</optgroup>
              <optgroup label={t("Teams", "模型组合")}>
                {options(report.rows.filter((r) => r.team))}
              </optgroup>
            </select>
          </label>
          {shortcuts ? (
            <div className={css.shortcuts + " " + s.shortcuts}>
              {shortcuts.map((id) => {
                const row = report.rows.find((r) => r.id === id);
                return (
                  row && (
                    <button
                      type="button"
                      key={id}
                      aria-pressed={id === base}
                      onClick={() => setBase(id)}
                    >
                      {entryName(row, t)}
                    </button>
                  )
                );
              })}
            </div>
          ) : (
            <button type="button" onClick={() => setBase(base === previous ? "GLM-5.2" : previous)}>
              {base === previous
                ? t("Compare GLM-5.2", "对照 GLM-5.2")
                : t("Compare V1 Flash → Max", "对照 V1 Flash → Max")}
            </button>
          )}
        </div>
        <table className={graded.delta + " " + s.delta}>
          <thead>
            <tr>
              <th>{t("Metric", "指标")}</th>
              {[
                t("Route", "方案"),
                t("Baseline", "对照"),
                t("Difference", "差值"),
                t("Paired 95% interval", "配对 95% 区间"),
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {measures.map(([key, label, digits]) => {
              const { gap, ci } = pair[key];
              return (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>
                    <small>{t("Route", "方案")}</small>
                    <span className={s.value} data-lane="a">
                      {key === "score" ? pct(a[key]) : format(a[key], digits)}
                      <i
                        aria-hidden
                        style={{ width: (100 * a[key]) / (Math.max(a[key], b[key]) || 1) + "%" }}
                      />
                    </span>
                  </td>
                  <td>
                    <small>{t("Baseline", "对照")}</small>
                    <span className={s.value} data-lane="b">
                      {key === "score" ? pct(b[key]) : format(b[key], digits)}
                      <i
                        aria-hidden
                        style={{ width: (100 * b[key]) / (Math.max(a[key], b[key]) || 1) + "%" }}
                      />
                    </span>
                  </td>
                  <td key={route + base} className={css.gap} data-status={findings[key].status}>
                    <small>{t("Difference", "差值")}</small>
                    {format(gap, digits, true)}
                    <span>{findings[key].label}</span>
                  </td>
                  <td>
                    <small>{t("Paired 95% interval", "配对 95% 区间")}</small>[
                    {ci.map((v) => format(v, digits)).join(", ")}]
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className={s.verdict} data-pass={pass}>
          <b role="status">
            {pass
              ? t("Accuracy held while time and cost fell", "正确率不降，耗时与费用均降低")
              : findings.score.status === "good" &&
                  findings.mean.status === "bad" &&
                  findings.cost.status === "bad"
                ? t(
                    "Accuracy held, but answers took longer and cost more.",
                    "正确率没有下降，但耗时和费用都增加了。",
                  )
                : t(
                    "No clear evidence of faster, cheaper answers at equal or better accuracy.",
                    "还不能确认在保持正确率的同时省时、省钱。",
                  )}
          </b>
          {crossProvider && (
            <p>
              {t(
                "These timings reflect different API endpoints and network conditions.",
                "两组使用不同的 API 入口，实测耗时受网络环境影响。",
              )}
            </p>
          )}
          <More title={t("How to read the gaps", "怎样判断差异？")}>
            <p>
              {t(
                "Each bar compares two values within its row. The accuracy interval must start at zero or above. The time and cost intervals must both end below zero. Intervals are unadjusted for multiple comparisons.",
                "条形长度只在同一行内比较。正确率差的区间下限须不低于 0，耗时差与费用差的区间上限须同时小于 0。区间未做多重比较校正。",
              )}
            </p>
          </More>
        </div>
      </section>
      {hybrid ? (
        <HybridRoutes row={a} count={count} l3Count={l3Count} title={title} />
      ) : (
        <AdaptiveRoutes row={a} count={count} title={title} />
      )}
    </>
  );
}

function AdaptiveRoutes({ row: a, count, title }: { row: RouteRow; count: number; title: string }) {
  const { t } = useLocale();
  const [draft, direct, bundle] = a.models;
  const gpt = usesGPT(a);
  const [first, second, third] = gpt ? ["Luna", "Terra", "Sol"] : ["AirX", "Max", "GLM-5.2"];
  const escalated = Math.round((count * a.escalation) / 100);
  const attempts = a.first[draft];
  const accepted = attempts - escalated;
  const paths = [
    [t(`${first} accepted`, `采纳 ${first}`), accepted],
    [t(`${first} → ${second} fallback`, `${first} → ${second} 兜底`), escalated],
    [t(`${second} direct`, `${second} 直答`), a.first[direct]],
    [t(`${third} direct`, `${third} 直答`), a.first[bundle]],
  ] as const;
  return (
    <section id="adaptive-routes" className={styles.trends + " " + s.panel}>
      <h2>{t("First answers and fallback", "首答与兜底")}</h2>
      <p>
        {title} · {entryName(a, t)} · {t(`${count} decisions`, `${count} 次决策`)}
        {" · "}
        {attempts
          ? t(
              `Kept ${accepted} of ${attempts} ${first} drafts (${pct((100 * accepted) / attempts)})`,
              `${first} 首答 ${attempts} 次，采纳 ${accepted} 次（${pct((100 * accepted) / attempts)}）`,
            )
          : t(`No first calls to ${first}`, `本组未调用 ${first}`)}
      </p>
      <div className={css.bar + " " + s.split} aria-hidden>
        {paths.map(([name, n]) => (
          <i key={name} style={{ width: (n / count) * 100 + "%" }} />
        ))}
      </div>
      <dl className={css.key}>
        {paths.map(([name, n]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {n} <small>{pct((100 * n) / count)}</small>
            </dd>
          </div>
        ))}
      </dl>
      <div className={gpt ? undefined : s.pair}>
        {!gpt && (
          <More title={t("What Graded 120 showed", "Graded 120 上的能力边界")}>
            <p>
              {t(
                "On L1, AirX needed about 356 ms and Max 860 ms. At those speeds, more than 41% of drafts must be kept to save time. AirX got 32/60 capacity changes right but only 20/60 ranking changes.",
                "在此前的 L1 上，AirX 平均耗时约 356 毫秒，Max 约 860 毫秒。按当时的速度估算，首答采纳率需超过 41% 才能省时。AirX 在修改容量时答对 32/60 次，修改排序时仅答对 20/60 次。",
              )}
            </p>
          </More>
        )}
        <More title={t("Routing rules", "分配与检查规则")}>
          <p>
            {t(
              `${first} goes first only on L1 capacity changes. The checker rejects incomplete, invalid or suboptimal choices. NONE passes only when no item meets capacity. ${second} handles rejected drafts, other L1 tasks and L2. ${third} handles L3.`,
              `只在 L1 修改容量时由 ${first} 先答。若回答不完整、选项无效或存在更优选择，就交给 ${second}。仅在所有商品容量均不足时采纳 NONE。其余 L1 和 L2 由 ${second} 直答，L3 由 ${third} 直答。`,
            )}
          </p>
        </More>
      </div>
    </section>
  );
}
