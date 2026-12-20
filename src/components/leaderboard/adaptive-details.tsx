import { useState } from "react";
import { BookOpenText, ChevronRight, ExternalLink } from "lucide-react";
import { useLocale } from "@/components/locale";
import { labelFor, models } from "@/lib/suite/current";
import { inputLabel } from "@/lib/suite/input-mode";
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
  if (r.kind === "v1")
    return t("V1 · " + r.name, usesGPT(r) ? r.name + " · 约束检查" : "约束检查 · " + r.name);
  if (r.id === "luna-hybrid") return t(r.name, r.name.replace(" · Hybrid", " · 混合路由"));
  if (r.kind === "hybrid") return t("Hybrid", "混合路由 · L3 复核");
  if (r.kind === "mixed") return t("Mixed input", "混合路由 · 不复核");
  const name =
    r.kind === "single"
      ? modelLabel(r.models[0])
      : r.kind === "direct"
        ? t("Level only", usesGPT(r) ? "按难度" : "按难度分配")
        : t("Adaptive", usesGPT(r) ? "自适应" : "自适应路由");
  const prefix = r.kind !== "single" && usesGPT(r) ? "GPT · " : "";
  return prefix + name + t(r.compact ? " · Compact" : "", " · " + inputLabel(r.compact));
}

export function RouteRules({ run, release }: { run: RoutingRun; release: RouteRelease }) {
  const { locale, t } = useLocale();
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
          {release.calls.toLocaleString("en-US")} {t("completed calls", "次模型调用")}
        </DialogDescription>
        <div className={s.notes}>
          <More title={t("Tasks and scoring", "题目与计分")} expanded>
            <p>
              {t(
                "The three levels use the Graded 120 format with new catalogs. Each level has 20 Chinese and 20 English orders. Each entry answers every order three times. An exact final ID or a correct NONE earns one point. Truncated answers earn zero. Entries rank separately on each board by mean accuracy, with ties sharing a rank.",
                "沿用 Graded 120 的三档题型，换用新的商品表。每档中文、英文各 20 题，每个模型或组合每题独立作答三次。只评最终答案，选出最优商品或组合得 1 分，无解时回答 NONE 也得 1 分。回答被截断计 0 分。单模型和组合分榜按正确率排名，同分并列。",
              )}
            </p>
          </More>
          <RetestRules release={release} />
          <More title={t("Original and compact inputs", "逐轮要求与最终条件")}>
            <p>
              {t(
                "The original gives the full request history. Compact inputs keep every candidate and state the current rules. They omit free shipping on L1, add shipping to each L2 item and retain store fees on L3. Results include this preprocessing.",
                "“逐轮要求”把商品表和各轮要求按顺序一次发给模型，保留每次修改。L1 还会在末尾列出当前条件。",
              )}
            </p>
            {locale === "zh" && (
              <p>
                “最终条件”由程序先合并历次修改，只列出仍有效的要求。
                {run === "hybrid" && "例如 H002 的预算上限从 53 改为 21，模型只看到 21。"}
                商品全部保留。L1 免运费，表中省去店铺信息。L2 列出每件商品的含运费总价，L3 单列各店运费。整理输入的时间计入总耗时。
              </p>
            )}
          </More>
          {run === "hybrid" ? (
            <HybridRules openai={!!release.openai} />
          ) : (
            <>
              <More title={t("Routing policies", "路由方案")}>
                <p>
                  {t(
                    "V1 sends NONE and failed format or feasibility checks to the second model. In the original study, Level only sends L1 and L2 to Qwen3.8-Max and L3 to GLM-5.2. Adaptive uses AirX first for L1 capacity changes. Max answers independently if that draft fails the stricter check. Direct and fallback answers are final.",
                    "约束检查（V1）采用逐轮要求。首答符合格式和所有硬性条件就采纳，即使还有更好的选择。首答为 NONE 或未通过检查时，由第二个模型独立重答一次。",
                  )}
                </p>
                {locale === "zh" && (
                  <p>
                    按难度分配时，Qwen3.8-Max 回答 L1 和 L2，GLM-5.2 回答 L3。
                    自适应路由在此基础上把 L1 中修改容量要求的题先交给 AirX。首答不完整、不满足条件或未选出最优商品时，由 Max 独立重答一次。
                  </p>
                )}
                {release.openai && (
                  <p>
                    {t(
                      "GPT · Level only uses Terra for L1 and L2 and Sol for L3. GPT · Adaptive gives Luna the first attempt on L1 capacity changes, with Terra as fallback. Both policies use either full or compact input at all levels.",
                      "GPT 按难度分配时，Terra 回答 L1 和 L2，Sol 回答 L3。GPT 自适应路由把 L1 中修改容量的题先交给 Luna，首答未通过检查时由 Terra 兜底。两种方案都测试了“逐轮要求”和“最终条件”。",
                    )}
                  </p>
                )}
              </More>
              <More title={t("Paired 95% intervals", "95% 配对置信区间")}>
                <p>
                  {t(
                    "We resample whole orders 20,000 times within language and level, keeping all calls and repeats together. The two main comparisons use the original Adaptive · Compact against full-input GLM-5.2 and V1 Flash → Max. Other comparisons and subsets are exploratory. Intervals are unadjusted for multiple comparisons.",
                    "按语言和难度分层，以题为单位重复抽样 20,000 次。每次抽中一道题，就保留所有模型和组合在该题上的三次作答。首批实验将“自适应路由 · 最终条件”与两组结果对比，一组是“GLM-5.2 · 逐轮要求”，另一组是采用约束检查的 Flash → Max。其他比较仅供探索，置信区间未做多重比较校正。",
                  )}
                </p>
              </More>
            </>
          )}
          <More title={t("Time and estimated cost", "耗时与估算费用")}>
            <p>
              {t(
                "Time includes local processing and checks, network time, discarded drafts and fallback. Estimates use uncached list prices per 1,000 decisions, without discounts or CPU costs. Actual charges may differ.",
                "耗时包括输入处理、检查、网络传输和所有模型调用，未采纳的首答也计时。每千次决策的费用按官方未缓存单价估算，未计折扣和本地计算费用。",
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
                      `${originalInterruptions} 次请求中断，重试等待时间已计入耗时。中断请求的用量和费用未知。`,
                    )
                  : t(
                      ` In the original run, all ${originalInterruptions} interruptions occurred on the second run of R007, with compact inputs to Qwen3.8-Max alone, Level only and Adaptive. Each affected Max call took about 239 seconds including retry waits. We kept these times. Interrupted attempts returned no token counts, so their cost is unknown.`,
                      `首批 ${originalInterruptions} 次请求中断均发生在 R007 的第二次作答。Qwen3.8-Max 单模型、按难度分配和自适应路由三组都受影响，均使用最终条件。计入重试等待后，每次 Max 调用约耗时 239 秒。中断请求的用量和费用未知。`,
                    ))}
            </p>
          </More>
          <More title={t("Model prices", "各模型单价")}>
            <table className={styles.prices}>
              <caption>
                {t("List prices in USD per million tokens", "公开单价（美元/百万 token）")}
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
    [t("Completed calls", "模型调用次数"), count + fallback],
    [t("Fallbacks", "兜底次数"), fallback],
    [t("Mean time", "平均耗时"), r.mean + " ms"],
    [t("P95 time", "P95 耗时"), r.p95.toFixed(2) + " ms"],
    [t("Local time", "平均本地耗时"), r.localMs + " ms"],
    [t("Tokens per decision", "平均 token 数"), r.tokens],
    [t("USD / 1k (est.)", "每千次费用（美元）"), "$" + r.cost.toFixed(4)],
    [t("Truncated finals", "最终答案截断次数"), r.truncated],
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
          {t("95% CI", "95% 置信区间")} {r.ci.map((v) => v.toFixed(2)).join("–")}%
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
            ? t("Only L2 uses compact input", "L2 用最终条件，L1 和 L3 用逐轮要求")
            : r.compact
              ? t("Compact input", "程序先合并各轮修改")
              : t("Full history", "保留逐轮要求和每次修改")}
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
            <h3>{t("First calls by model", "各模型首次作答次数")}</h3>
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
          <h3>{t("Accuracy by level", "各难度的正确率")}</h3>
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
    if (low >= 0) return { status: "good", label: t("No loss", "未降低") };
    if (high < 0) return { status: "bad", label: t("Less accurate", "下降") };
  } else {
    if (high < 0) return { status: "good", label: t("Lower", "下降") };
    if (low > 0) return { status: "bad", label: t("Higher", "上升") };
  }
  return { status: "uncertain", label: t("Uncertain", "差异不明确") };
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
    ["cost", t("USD / 1k (est.)", "每千次费用（美元）"), 4],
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
            "差值为方案减去对照，正确率差以百分点计",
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
                : t("Compare V1 Flash → Max", "对照 Flash → Max（约束检查）")}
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
                t("Paired 95% interval", "95% 配对置信区间"),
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
                    <small>{t("Paired 95% interval", "95% 配对置信区间")}</small>[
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
              ? t("Accuracy held while time and cost fell", "正确率未降低，耗时和费用均减少。")
              : findings.score.status === "good" &&
                  findings.mean.status === "bad" &&
                  findings.cost.status === "bad"
                ? t(
                    "Accuracy held, but answers took longer and cost more.",
                    "正确率没有下降，但耗时和费用都增加了。",
                  )
                : t(
                    "No clear evidence of faster, cheaper answers at equal or better accuracy.",
                    "尚不能确认该方案能在保持正确率的同时降低耗时和费用。",
                  )}
          </b>
          {crossProvider && (
            <p>
              {t(
                "These timings reflect different API endpoints and network conditions.",
                "两组使用不同的 API，网络和服务端响应速度都会影响耗时。",
              )}
            </p>
          )}
          <More title={t("How to read the gaps", "怎样判断差异？")}>
            <p>
              {t(
                "Each bar compares two values within its row. The accuracy interval must start at zero or above. The time and cost intervals must both end below zero. Intervals are unadjusted for multiple comparisons.",
                "只比较同一行的条形长度。要认定方案保持了正确率且更快、更省钱，正确率差的置信区间下限须大于或等于 0，耗时差和费用差的区间上限都须小于 0。区间未做多重比较校正。",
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
          <More title={t("What Graded 120 showed", "为何让 AirX 先答容量变更题？")}>
            <p>
              {t(
                "On L1, AirX needed about 356 ms and Max 860 ms. At those speeds, more than 41% of drafts must be kept to save time. AirX got 32/60 capacity changes right but only 20/60 ranking changes.",
                "Graded 120 的 L1 题中，AirX 平均用时约 356 毫秒，Max 约 860 毫秒。按当时的速度，AirX 首答采纳率超过 41% 才有望省时。修改容量要求时 AirX 答对 32/60 次，修改排序偏好时只答对 20/60 次。",
              )}
            </p>
          </More>
        )}
        <More title={t("Routing rules", "分配与检查规则")}>
          <p>
            {t(
              `${first} goes first only on L1 capacity changes. The checker rejects incomplete, invalid or suboptimal choices. NONE passes only when no item meets capacity. ${second} handles rejected drafts, other L1 tasks and L2. ${third} handles L3.`,
              `只有 L1 中修改容量要求的题由 ${first} 先答。首答不完整、选项无效或存在更优选择时，由 ${second} 独立重答。仅当所有商品的容量都不足时才接受 NONE。其余 L1 题和全部 L2 题由 ${second} 回答，L3 由 ${third} 回答。`,
            )}
          </p>
        </More>
      </div>
    </section>
  );
}
