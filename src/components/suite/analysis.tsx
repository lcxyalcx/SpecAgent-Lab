"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, CircleAlert, Download, Minus, X } from "lucide-react";
import { useLocale } from "@/components/locale";
import { tagLabels, zhTagLabels } from "@/lib/assessment/catalog";
import {
  checkRates,
  compareRuns,
  contrastScores,
  failureGroups,
  frontier,
  passRate,
  sides,
  type Change,
  type Edit,
  type Side,
} from "@/lib/suite/analysis";
import { getSkills } from "@/lib/suite/dataset";
import {
  skillIds,
  type Observation,
  type Pair,
  type Probe,
  type SuiteRun,
} from "@/lib/suite/types";
import s from "./analysis.module.css";

type Props = {
  run: SuiteRun;
  baseline: SuiteRun | null;
  view: "profiles" | "failures" | "release";
};
type Comparison = ReturnType<typeof compareRuns>;
type Translate = ReturnType<typeof useLocale>["t"];

const pct = (x: number | null) => (x === null ? "—" : (100 * x).toFixed(1) + "%");
const signed = (x: number) => (x > 0 ? "+" : "") + x.toFixed(1);
const pp = (x: number) => signed(x * 100) + " pp";
const modelLabel = (side: Side, t: Translate) =>
  side === "small" ? t("Small", "小模型") : t("Large", "大模型");

function issueLabel(issue: string, t: Translate) {
  const labels: Record<string, string> = {
    illegal_format: t("Invalid format", "格式不符"),
    unknown_sku: t("Unknown SKU", "目录外 SKU"),
    over_budget: t("Over budget", "超过预算"),
    missing_tag: t("Missing tag", "缺少标签"),
    false_accept: t("Recommended despite no match", "无解时误荐"),
    false_refusal: t("Refused a valid match", "有解时拒答"),
    stale_constraint: t("Valid on previous turn only", "符合上一轮却不符合本轮"),
    runtime: t("Request failed", "请求失败"),
  };
  return labels[issue] ?? issue;
}

function editLabel(edit: Edit, t: Translate) {
  const labels: Record<Edit, string> = {
    initial: t("First turn", "首轮"),
    contrast: t("Contrast", "最小对照"),
    replace: t("Replacement", "条件替换"),
    tighten: t("Tighter constraints", "条件收紧"),
    relax: t("Looser constraints", "条件放宽"),
    repeat: t("Unchanged", "条件未变"),
    unavailable: t("Previous turn missing", "缺上一轮"),
  };
  return labels[edit];
}

function SidePicker({
  label,
  run,
  value,
  onChange,
}: {
  label: string;
  run: SuiteRun;
  value: Side;
  onChange: (side: Side) => void;
}) {
  const { t } = useLocale();
  return (
    <label className={s.field}>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as Side)}>
        {sides.map((side) => (
          <option key={side} value={side}>
            {modelLabel(side, t)} · {run.models[side]}
          </option>
        ))}
      </select>
    </label>
  );
}

function Export({ ids, locale }: { ids: string[]; locale: SuiteRun["locale"] }) {
  const { t } = useLocale();
  function download() {
    const link = document.createElement("a");
    const file = new Blob([JSON.stringify(ids, null, 2) + "\n"], { type: "application/json" });
    link.href = URL.createObjectURL(file);
    link.download = "failed.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div className={s.export}>
      <button type="button" disabled={!ids.length} onClick={download}>
        <Download size={15} aria-hidden />
        {t("Export filtered IDs", "导出筛选后的 ID")} · {ids.length}
      </button>
      <details>
        <summary>{t("Rerun this set", "复测这组样本")}</summary>
        <p>
          {t(
            "Save failed.json in the project root. Use a partial run to check specific errors only.",
            "把 failed.json 放在项目根目录。只复测部分题目时，结果仅供排查错误。",
          )}
        </p>
        <code>
          powershell -File scripts/run-local-p0.ps1 -CoreSuite -ProbeIds failed.json -SuiteOutput
          retry.json{locale === "en" && " -SuiteLocale en"}
        </code>
      </details>
    </div>
  );
}

function HeatCell({ rate }: { rate: number | null }) {
  const level = rate === null ? "none" : Math.min(4, Math.floor(rate * 5));
  return (
    <td className={s.heat} data-level={level}>
      {pct(rate)}
    </td>
  );
}

function Checks({ selected, main }: { selected: Pair[]; main: Pair[] }) {
  const { t } = useLocale();
  const small = checkRates(selected, "small", main);
  const large = checkRates(selected, "large", main);
  const checks = {
    format: [t("Valid syntax ↑", "格式合规 ↑"), t("All responses", "全部回答")],
    catalog: [t("SKU in catalog ↑", "目录命中 ↑"), t("SKU-shaped answers", "符合 SKU 格式的回答")],
    none: [t("NONE share", "NONE 比例"), t("All responses", "全部回答")],
    falseRefusal: [t("False refusal ↓", "误拒率 ↓"), t("Eligible item exists", "有解轮次")],
    falseAccept: [t("False recommendation ↓", "误荐率 ↓"), t("No eligible item", "无解轮次")],
    budget: [t("Within budget ↑", "预算合规 ↑"), t("Catalog selections", "已选目录内 SKU")],
    tags: [t("All tags present ↑", "标签齐全 ↑"), t("Catalog selections", "已选目录内 SKU")],
    stale: [
      t("Valid only on prior turn ↓", "仅符合上轮 ↓"),
      t("Eligible set changed", "可选集合变化"),
    ],
  };
  return (
    <details className={s.checks}>
      <summary>
        {t("Scoring checks", "分项验收")} · {Object.keys(checks).length}
      </summary>
      <p>
        {t(
          "A correctly formatted answer is NONE or a single product code. Only codes in the catalog count as recommendations. These checks exclude failed requests.",
          "格式合格的回答只能是 NONE 或一个商品编号（SKU）。编号在目录内才算推荐。以下各项都排除了请求失败的轮次。",
        )}
      </p>
      <div className={s.scroll}>
        <table>
          <thead>
            <tr>
              <th>{t("Check", "验收项")}</th>
              <th>{t("Denominator", "分母")}</th>
              <th>{t("Small", "小模型")}</th>
              <th>{t("Large", "大模型")}</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(checks) as (keyof typeof checks)[]).map((key) => (
              <tr key={key}>
                <th scope="row">{checks[key][0]}</th>
                <td>{checks[key][1]}</td>
                {[small[key], large[key]].map(({ value, n, total }, i) => (
                  <td key={i}>
                    {value === null ? (
                      "—"
                    ) : (
                      <>
                        <span>
                          {n}/{total}
                        </span>{" "}
                        <b>{pct(value)}</b>
                      </>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {t(
          "“Valid only on prior turn” means the answer would have passed one turn earlier. We count only turns where we can verify that the set of eligible products changed.",
          "“仅符合上轮”指回答满足上一轮的要求，但不符合本轮的要求。只统计有上一轮参考答案且可选商品发生变化的轮次。",
        )}
      </p>
    </details>
  );
}

function Profiles({ run }: { run: SuiteRun }) {
  const { locale, t } = useLocale();
  const skills = getSkills(locale);
  const main = run.pairs.filter((p) => p.probe.variant === "main");
  const [range, setRange] = useState("all");
  const selected = main.filter(
    (p) => range === "all" || (range === "early" ? p.probe.turn <= 5 : p.probe.turn > 5),
  );
  const metrics = useMemo(() => compareRuns(run, "small", run, "large"), [run]);
  const periods = [
    ["all", t("All turns", "全部轮次")],
    ["early", t("Turns 1–5", "第 1–5 轮")],
    ["late", t("Turns 6–10", "第 6–10 轮")],
  ];
  return (
    <>
      <section className={s.panel}>
        <div className={s.header}>
          <h2>{t("Pass rate by skill", "各项能力通过率")}</h2>
          <div className={s.pills}>
            {periods.map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={range === key}
                onClick={() => setRange(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p>
          {t(
            "A turn can test several skills. A dash means no matching turns.",
            "同一轮可考查多项能力。横线表示没有对应轮次。",
          )}
        </p>
        <div className={s.scroll}>
          <table className={s.matrix} key={range}>
            <thead>
              <tr>
                <th>{t("Skill", "能力")}</th>
                <th>{t("Tasks", "题数")}</th>
                <th>{t("Turns", "轮数")}</th>
                <th>{t("Small", "小模型")}</th>
                <th>{t("Large", "大模型")}</th>
                <th>
                  <span className={s.fullDelta}>
                    {t("Small − large", "差值（小模型 − 大模型）")}
                  </span>
                  <span className={s.compact}>{t("Small − lg.", "小 − 大")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[null, ...skillIds].map((id) => {
                const rows = id ? selected.filter((p) => p.probe.skills.includes(id)) : selected;
                const small = passRate(rows, "small");
                const large = passRate(rows, "large");
                const tasks = new Set(rows.map((p) => p.probe.taskId)).size;
                return (
                  <tr key={id ?? "total"}>
                    <th scope="row" title={id ? skills[id].description : undefined}>
                      {id ? skills[id].name : t("All selected", "全部所选")}
                      <small className={s.compact}>
                        {tasks} {t("tasks", "题")} · {rows.length} {t("turns", "轮")}
                      </small>
                    </th>
                    <td>{tasks}</td>
                    <td>{rows.length}</td>
                    <HeatCell rate={small} />
                    <HeatCell rate={large} />
                    <td>
                      {small !== null && large !== null ? (
                        <span className={s.difference}>
                          <i aria-hidden>
                            <b
                              data-direction={small >= large ? "right" : "left"}
                              style={{ width: Math.abs(small - large) * 50 + "%" }}
                            />
                          </i>
                          {pp(small - large)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className={s.legend}>
          <span>0%</span>
          {[0, 1, 2, 3, 4].map((n) => (
            <i key={n} className={s.heat} data-level={n} />
          ))}
          <span>100%</span>
          <span>{t("pp = percentage points", "pp 为百分点")}</span>
        </div>
        <Checks selected={selected} main={main} />
      </section>
      <Intervals stats={metrics.stats} before={t("Large", "大模型")} after={t("Small", "小模型")} />
      <section className={s.panel}>
        <h2>{t("Minimal contrast pairs", "最小对照题")}</h2>
        <p>
          {t(
            "After turn 10, one requirement changes. None of the valid answers from turn 10 still qualify. Both answers must be correct for the pair to pass.",
            "对照题只改动第 10 轮的一项条件，使原来的正确答案失效。原题和对照题都答对，这组才算通过。",
          )}
        </p>
        <div className={s.scroll}>
          <table>
            <thead>
              <tr>
                <th>{t("Model", "模型")}</th>
                <th>{t("Both pass", "两题均对")}</th>
                <th>{t("Pass → fail", "对 → 错")}</th>
                <th>{t("Fail → pass", "错 → 对")}</th>
                <th>{t("Both fail", "两题均错")}</th>
                <th>{t("Turn 10 missing", "缺第 10 轮")}</th>
              </tr>
            </thead>
            <tbody>
              {sides.map((side) => {
                const score = contrastScores(run.pairs, side);
                return (
                  <tr key={side}>
                    <th scope="row">{modelLabel(side, t)}</th>
                    <td>
                      <strong>{score.count ? score.both + " / " + score.count : "—"}</strong>
                    </td>
                    <td>{score.loss}</td>
                    <td>{score.recovery}</td>
                    <td>{score.neither}</td>
                    <td>{score.unmatched}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <Frontier run={run} />
    </>
  );
}

function Intervals({
  stats,
  before,
  after,
}: {
  stats: Comparison["stats"];
  before: string;
  after: string;
}) {
  const { t } = useLocale();
  return (
    <section className={s.panel}>
      <h2>{t("Paired differences · main turns", "主测结果逐题对比")}</h2>
      {!stats ? (
        <p>
          {t("Intervals require a complete, compatible run.", "仅对完整且兼容的两组数据计算区间。")}
        </p>
      ) : (
        <>
          <details>
            <summary>{t("How we estimate intervals and cost", "区间与成本算法")}</summary>
            <p>
              {t(
                "Intervals cover 300 main turns across 30 tasks. We resample whole tasks 2,000 times with a fixed seed, keeping both models’ answers together.",
                "区间根据 30 道题的 300 轮主测结果计算。固定随机种子，按整题有放回地抽样 2,000 次，每次保留同一题的两组回答。",
              )}
            </p>
            <p>
              {t(
                "Relative cost per call uses (input + 4 × output tokens) × 0.2 for small or × 1 for large. These weights are estimates.",
                "单次相对成本按（输入 token + 4 × 输出 token）× 模型权重估算。小模型权重 0.2，大模型 1。",
              )}
            </p>
          </details>
          <div className={s.scroll}>
            <table>
              <thead>
                <tr>
                  <th>{t("Metric", "指标")}</th>
                  <th>{before}</th>
                  <th>{after}</th>
                  <th>
                    {after} − {before}
                  </th>
                  <th>{t("95% interval of Δ", "差值 95% 区间")}</th>
                </tr>
              </thead>
              <tbody>
                {(["pass", "latency", "cost"] as const).map((key) => {
                  const metric = stats[key];
                  const delta = key === "pass" ? pp : signed;
                  const show = key === "pass" ? pct : (v: number) => v.toFixed(1);
                  const labels = {
                    pass: t("Pass rate", "通过率"),
                    latency: t("Mean time (ms)", "平均延迟 (ms)"),
                    cost: t("Mean relative cost", "平均相对成本"),
                  };
                  return (
                    <tr key={key}>
                      <th scope="row">{labels[key]}</th>
                      {metric ? (
                        <>
                          <td>{show(metric.before)}</td>
                          <td>{show(metric.after)}</td>
                          <td>
                            <strong>{delta(metric.delta)}</strong>
                          </td>
                          <td>
                            [{delta(metric.ci[0])}, {delta(metric.ci[1])}]
                          </td>
                        </>
                      ) : (
                        <td colSpan={4}>{t("Incomplete metering", "计量不完整")}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function Frontier({ run }: { run: SuiteRun }) {
  const { t } = useLocale();
  const [axis, setAxis] = useState<"cost" | "latency">("cost");
  const points = useMemo(() => frontier(run.pairs), [run]);
  const [picked, pick] = useState(0);
  const [preview, show] = useState<number | null>(null);
  const current = points[preview ?? picked];
  const maxTime = Math.max(...points.map((p) => p.latency));
  const maxCost = Math.max(...points.map((p) => p.cost));
  const max = (axis === "cost" ? maxCost : maxTime) || 1;
  const columns = {
    cost: t("Mean relative cost", "平均相对成本"),
    latency: t("Mean time (ms)", "平均延迟 (ms)"),
  };
  const label = (through: number) =>
    through === 10 ? t("Small", "小") : through === 0 ? t("Large", "大") : "T" + through;
  return (
    <section className={s.panel}>
      <div className={s.header}>
        <h2>{t("Pareto frontier", "帕累托前沿")}</h2>
        {points.length > 0 && (
          <div className={s.pills}>
            {(["cost", "latency"] as const).map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={axis === key}
                onClick={() => setAxis(key)}
              >
                {columns[key]}
              </button>
            ))}
          </div>
        )}
      </div>
      <p>
        {t(
          "Green points mark the frontier across pass rate, time and relative cost.",
          "绿点标出前沿策略。与任一绿点相比，其他策略若在通过率、耗时和相对成本中有一项更好，就至少有一项更差。",
        )}
      </p>
      {!points.length ? (
        <p>
          {t(
            "Requires measured main turns with complete usage data.",
            "请导入含完整耗时和用量记录的主测结果。",
          )}
        </p>
      ) : (
        <>
          <div
            className={s.chart}
            role="group"
            aria-label={t("Pass rate vs. ", "通过率与") + columns[axis]}
            onPointerLeave={() => show(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
              <div key={tick}>
                <i aria-hidden className={s.guide} style={{ bottom: pct(tick) }}>
                  <span>{tick * 100}%</span>
                </i>
                <span aria-hidden className={s.tick} style={{ left: pct(tick) }}>
                  {(tick * max).toFixed(1)}
                </span>
              </div>
            ))}
            {points.map((p, i) => (
              <button
                key={p.through}
                type="button"
                data-efficient={p.efficient}
                data-current={current === p}
                className={s.dot}
                style={{ left: pct(p[axis] / max), bottom: pct(p.pass) }}
                aria-pressed={picked === i}
                aria-label={[label(p.through), pct(p.pass), columns[axis], p[axis].toFixed(1)].join(
                  " · ",
                )}
                onClick={() => pick(i)}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "touch") show(i);
                }}
                onFocus={() => show(i)}
                onBlur={() => show(null)}
                onPointerLeave={() => show(null)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    show(null);
                    e.currentTarget.blur();
                  }
                }}
              >
                <span>{label(p.through)}</span>
              </button>
            ))}
          </div>
          <div className={s.reading}>
            <label>
              <select
                aria-label={t("Policy", "策略")}
                value={picked}
                onChange={(e) => {
                  pick(Number(e.target.value));
                  show(null);
                }}
              >
                {points.map((p, i) => (
                  <option key={p.through} value={i}>
                    {p.through === 0
                      ? t("Large model", "大模型")
                      : p.through === 10
                        ? t("Small model", "小模型")
                        : t("Switch after T", "第 ") + p.through + t("", " 轮后改用大模型")}
                  </option>
                ))}
              </select>
            </label>
            <output>
              <strong>
                {label(current.through)} · {pct(current.pass)}
              </strong>
              <span>{current.latency.toFixed(1)} ms</span>
              <span>
                {t("Relative cost", "相对成本")} {current.cost.toFixed(1)}
              </span>
              <b className={current.efficient ? s.good : s.dim}>
                {current.efficient ? t("Frontier", "位于前沿") : t("Dominated", "有更优策略")}
              </b>
            </output>
          </div>
          <details>
            <summary>
              {t("All policies", "策略明细")} · {points.length}
            </summary>
            <div className={s.scroll}>
              <table>
                <thead>
                  <tr>
                    <th>{t("Policy", "策略")}</th>
                    <th>{t("Pass ↑", "通过率 ↑")}</th>
                    <th>{t("Mean ms ↓", "平均 ms ↓")}</th>
                    <th>{t("Cost ↓", "相对成本 ↓")}</th>
                    <th>P95 ms</th>
                    <th>{t("Status", "状态")}</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((point) => {
                    const { through, pass, latency, cost, p95, efficient } = point;
                    const name =
                      through === 0
                        ? t("Large · measured", "大模型 · 实测")
                        : through === 10
                          ? t("Small · measured", "小模型 · 实测")
                          : t("Replay · small through T", "回放 · 前 ") +
                            through +
                            t("", " 轮用小模型");
                    return (
                      <tr key={through}>
                        <th scope="row">{name}</th>
                        <td>
                          {pct(pass)}
                          <i className={s.bar} style={{ width: pct(pass) }} />
                        </td>
                        <td>
                          {latency.toFixed(1)}
                          <i className={s.bar} style={{ width: pct(latency / maxTime) }} />
                        </td>
                        <td>
                          {cost.toFixed(1)}
                          <i className={s.bar} style={{ width: pct(cost / (maxCost || 1)) }} />
                        </td>
                        <td>{p95.toFixed(1)}</td>
                        <td className={efficient ? s.good : s.dim}>
                          {efficient ? t("Frontier", "位于前沿") : t("Dominated", "有更优策略")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
          <p>
            {t(
              "Replay switches from the small model to the large model after turn T. Switching and fallback costs are excluded.",
              "T 表示小模型作答的最后一轮。例如 T5 表示前 5 轮用小模型，其余轮次用大模型。回放按两款模型的实测记录计算，不计切换和兜底开销。",
            )}
          </p>
        </>
      )}
    </section>
  );
}

function Evidence({
  probe,
  previous,
  left,
  right,
  before,
  after,
}: {
  probe: Probe;
  previous?: Probe;
  left: Observation;
  right: Observation;
  before: string;
  after: string;
}) {
  const { locale, t } = useLocale();
  const labels = locale === "zh" ? zhTagLabels : tagLabels;
  const tags = (values: string[]) => values.map((tag) => labels[tag] ?? tag).join(" · ");
  const state = (p: Probe) =>
    ["≤ ¥" + p.target.maxPrice, tags(p.target.tags), "→ " + (p.validSkus.join(" / ") || "NONE")]
      .filter(Boolean)
      .join("   ");
  function result(observation: Observation, title: string) {
    const item = probe.catalog.find((candidate) => candidate.sku === observation.choice);
    const missing = item && probe.target.tags.filter((tag) => !item.tags.includes(tag));
    return (
      <div>
        <h3>
          {title} ·{" "}
          <span className={observation.pass ? s.good : s.bad}>
            {observation.pass ? t("Pass", "通过") : t("Fail", "未通过")}
          </span>
        </h3>
        <code>{observation.answer || t("(empty)", "（空）")}</code>
        {item && (
          <p>
            ¥{item.price} · {tags(item.tags)}
          </p>
        )}
        {missing && missing.length > 0 && (
          <p>
            {t("Missing ", "缺少 ")}
            {tags(missing)}
          </p>
        )}
        <p className={s.bad}>
          {observation.issues.map((issue) => issueLabel(issue, t)).join(" · ")}
        </p>
      </div>
    );
  }
  return (
    <div className={s.evidence}>
      <blockquote>{probe.prompt}</blockquote>
      {previous && (
        <p>
          {t("Previous", "上轮")}　{state(previous)}
        </p>
      )}
      <p>
        <b>
          {t("Current", "本轮")}　{state(probe)}
        </b>
      </p>
      <div className={s.answers}>
        {result(left, before)}
        {result(right, after)}
      </div>
      <details>
        <summary>{t("History, checks and catalog", "历次提问、评分标准和商品目录")}</summary>
        <ol>
          {[...probe.history, probe.prompt].map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
        <ul>
          {probe.checks.map((check) => (
            <li key={check}>{check}</li>
          ))}
        </ul>
        {probe.catalog.map((item) => (
          <p key={item.sku}>
            {item.sku} · ¥{item.price} · {tags(item.tags)}
          </p>
        ))}
      </details>
    </div>
  );
}

function Cases<T extends { probe: Probe }>({
  rows,
  evidence,
  label,
}: {
  rows: T[];
  evidence: (row: T) => ReactNode;
  label: (row: T) => string;
}) {
  const { t } = useLocale();
  const [limit, setLimit] = useState(12);
  if (!rows.length) return <p>{t("No matching turns.", "没有符合筛选条件的轮次。")}</p>;
  return (
    <div className={s.cases}>
      {rows.slice(0, limit).map((row) => (
        <details key={row.probe.id}>
          <summary>
            <code>{row.probe.id}</code> {row.probe.title} <span>{label(row)}</span>
          </summary>
          {evidence(row)}
        </details>
      ))}
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + 12)}>
          {t("Show more", "继续显示")} · {limit} / {rows.length}
        </button>
      )}
    </div>
  );
}

function Failures({ run }: { run: SuiteRun }) {
  const { t } = useLocale();
  const [side, setSide] = useState<Side>("small");
  const [cluster, setCluster] = useState("");
  const [issue, setIssue] = useState("");
  const [query, setQuery] = useState("");
  const { incidents, clusters } = useMemo(() => failureGroups(run.pairs, side), [run, side]);
  const issues = [...new Set(incidents.flatMap((row) => row.pair[side].issues))]
    .map((code) => ({
      code,
      count: incidents.filter((row) => row.pair[side].issues.includes(code)).length,
    }))
    .sort((a, b) => b.count - a.count);
  const rows = incidents
    .filter((row) => {
      const { probe } = row.pair;
      return (
        (!cluster || row.key === cluster) &&
        (!issue || row.pair[side].issues.includes(issue)) &&
        [probe.id, probe.title, probe.prompt]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      );
    })
    .map((row) => ({ ...row, probe: row.pair.probe }));
  const groupName = (row: (typeof incidents)[number]) =>
    issueLabel(row.primary, t) + " · " + editLabel(row.edit, t);
  function clear() {
    setIssue("");
    setCluster("");
    setQuery("");
  }
  return (
    <>
      <section className={s.panel}>
        <div className={s.header}>
          <h2>
            {t("Failed turns", "出错轮次")}{" "}
            <em className={s.total}>
              {incidents.length} / {run.pairs.length}
            </em>
          </h2>
          <SidePicker
            value={side}
            run={run}
            label={t("Inspect", "分析模型")}
            onChange={(value) => {
              clear();
              setSide(value);
            }}
          />
        </div>
        <details>
          <summary>{t("Grouping rules", "分类规则")}</summary>
          <p>
            {t(
              "Each failed turn appears once, grouped by its main error and what changed. A match with the previous turn alone cannot explain why the model got it wrong.",
              "按主要错误和条件变化分组，每个出错的轮次只计一次。即使回答符合上一轮的条件，也无法单凭这一点判断出错原因。",
            )}
          </p>

          <p>
            {t(
              "Priority order is request, format, unknown SKU, false recommendation, false refusal, previous match, budget and tags. Tightening adds a tag or lowers the budget. A simultaneous relaxation counts as a replacement.",
              "按请求失败、格式不符、目录外 SKU、误荐、误拒、仅符合上轮、超预算、缺少标签的顺序检查，取首个匹配项。新增标签或下调预算算收紧，同时放宽其他条件算替换。",
            )}
          </p>
        </details>
        <div className={s.clusters} key={side}>
          {clusters.slice(0, 6).map((group) => (
            <button
              type="button"
              key={group[0].key}
              aria-pressed={cluster === group[0].key}
              onClick={() => {
                setIssue("");
                setQuery("");
                setCluster(cluster === group[0].key ? "" : group[0].key);
              }}
            >
              <b>{groupName(group[0])}</b>
              <span>
                {group.length} {t("turns", "轮")} ·{" "}
                {new Set(group.map((r) => r.pair.probe.taskId)).size} {t("tasks", "题")}
              </span>
              <i className={s.bar} style={{ width: pct(group.length / clusters[0].length) }} />
            </button>
          ))}
        </div>
        <div className={s.filters}>
          <label className={s.field}>
            {t("Error group", "错误分组")}
            <select value={cluster} onChange={(event) => setCluster(event.target.value)}>
              <option value="">
                {t("All", "全部")} ({clusters.length})
              </option>
              {clusters.map((group) => (
                <option key={group[0].key} value={group[0].key}>
                  {groupName(group[0])} ({group.length})
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            {t("Any error tag", "错误标签（含次要）")}
            <select value={issue} onChange={(event) => setIssue(event.target.value)}>
              <option value="">{t("All", "全部")}</option>
              {issues.map(({ code, count }) => (
                <option key={code} value={code}>
                  {issueLabel(code, t)} ({count})
                </option>
              ))}
            </select>
          </label>
          <label className={s.field}>
            {t("ID, title, or prompt", "编号、标题或问题")}
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <button type="button" onClick={clear}>
            {t("Clear", "重置")}
          </button>
        </div>
      </section>
      <section className={s.panel}>
        <div className={s.header}>
          <h2>
            {t("Turn details", "逐轮详情")} · {rows.length}
          </h2>
          <Export ids={rows.map((row) => row.probe.id)} locale={run.locale} />
        </div>
        <Cases
          key={[side, cluster, issue, query].join("-")}
          rows={rows}
          label={groupName}
          evidence={(row) => (
            <Evidence
              probe={row.probe}
              previous={row.previous}
              left={row.pair.small}
              right={row.pair.large}
              before={modelLabel("small", t)}
              after={modelLabel("large", t)}
            />
          )}
        />
      </section>
    </>
  );
}

function Release({ run, baseline }: { run: SuiteRun; baseline: SuiteRun | null }) {
  const { t } = useLocale();
  const reference = baseline ?? run;
  const [side, setSide] = useState<Side>("small");
  const [ref, setRef] = useState<Side>(baseline ? "small" : "large");
  const [filter, setFilter] = useState<Change | "critical" | "failed">("regression");
  const report = useMemo(() => compareRuns(run, side, reference, ref), [run, side, reference, ref]);
  const { rows, mismatch, gates, verdict, stats } = report;
  const labels = {
    regression: t("Regression", "新增失败"),
    fix: t("Fixed", "已修复"),
    persistent: t("Still failing", "持续失败"),
    stable: t("Both pass", "均通过"),
    critical: t("New false recommendation", "新增误荐"),
    failed: t("All candidate failures", "候选版未通过的轮次"),
  };
  const gatesText = {
    complete: t(
      "Same protocol, language and dataset, 330 matched turns",
      "协议、语言与数据集一致，配齐 330 轮",
    ),
    measured: t("Both calls measured and free of runtime errors", "两侧各轮计量完整，无运行错误"),
    quality: t("Pass rate Δ lower 95% bound ≥ 0", "通过率差值的 95% 区间下界 ≥ 0"),
    contrasts: t("No fewer pairs with both answers correct", "对照题中两次都答对的题数不减少"),
    falseAccepts: t("Zero new no-match recommendations", "无解时零新增误荐"),
    latency: t("Lower mean latency", "平均延迟下降"),
    cost: t("Lower mean relative cost", "平均相对成本下降"),
  };
  const gateValues = {
    complete: rows.length + " / 330",
    measured: "",
    quality: stats ? pp(stats.pass.ci[0]) : "—",
    contrasts: gates.complete ? report.bothBefore + " → " + report.bothAfter : "—",
    falseAccepts: gates.complete ? report.newFalseAccepts : "—",
    latency: stats?.latency ? signed(stats.latency.delta) + " ms" : "—",
    cost: stats?.cost ? signed(stats.cost.delta) : "—",
  };
  const verdicts = {
    blocked: t("Insufficient evidence", "证据不足，暂缓判断"),
    hold: t("Hold rollout", "暂缓上线"),
    pilot: t("Eligible for a limited pilot", "建议小范围试点"),
  };
  const select = (option: typeof filter) =>
    rows.filter((row) =>
      option === "critical"
        ? row.newFalseAccept
        : option === "failed"
          ? !row.after.pass
          : row.change === option,
    );
  const chosen = select(filter);
  const before = t("Baseline", "基线");
  const after = t("Candidate", "候选");
  return (
    <>
      <section className={s.panel}>
        <h2>{t("Release check", "上线检查")}</h2>
        <p>
          {baseline
            ? t(
                "Compare the uploaded baseline and selected candidate.",
                "逐题比较导入的基线版本和当前候选版本。",
              )
            : t(
                "Same run. Import an earlier run to compare versions.",
                "当前比较同一批次的两个模型。导入基线可对比版本。",
              )}
        </p>
        <div className={s.choices}>
          <div>
            <SidePicker label={before} run={reference} value={ref} onChange={setRef} />
            <p>
              {reference.createdAt} · {reference.id.slice(0, 10)}
            </p>
          </div>
          <div>
            <SidePicker label={after} run={run} value={side} onChange={setSide} />
            <p>
              {run.createdAt} · {run.id.slice(0, 10)}
            </p>
          </div>
        </div>
        <div className={s.verdict} data-pass={verdict === "pilot"}>
          {verdict === "pilot" ? (
            <Check size={19} aria-hidden />
          ) : (
            <CircleAlert size={19} aria-hidden />
          )}
          <strong aria-live="polite">{verdicts[verdict]}</strong>
          <span className={s.gateMeter} aria-hidden>
            {(Object.keys(gates) as (keyof typeof gates)[]).map((key) => (
              <i
                key={key}
                data-status={
                  key !== "complete" && (!gates.complete || gateValues[key] === "—")
                    ? "na"
                    : gates[key]
                      ? "pass"
                      : "fail"
                }
              />
            ))}
          </span>
        </div>
        {mismatch.length > 0 && (
          <p className={s.bad}>
            {t("Incompatible fields", "不兼容字段")} · {mismatch.join(", ")}
          </p>
        )}
        <ul className={s.gates}>
          {(Object.keys(gates) as (keyof typeof gates)[]).map((key) => {
            const unavailable = key !== "complete" && (!gates.complete || gateValues[key] === "—");
            const Icon = unavailable ? Minus : gates[key] ? Check : X;
            return (
              <li key={key}>
                <Icon
                  size={17}
                  className={unavailable ? s.dim : gates[key] ? s.good : s.bad}
                  aria-label={
                    unavailable
                      ? t("Unknown", "未知")
                      : gates[key]
                        ? t("Pass", "通过")
                        : t("Fail", "未通过")
                  }
                />
                <span>{gatesText[key]}</span>
                <b>{gateValues[key]}</b>
              </li>
            );
          })}
        </ul>
        <p>
          {t(
            "All checks must pass. Mean latency, cost and pass rate cover main turns. New false recommendations also include contrast tasks. This check never deploys a model.",
            "所有检查都要通过。平均延迟、成本和通过率只看主测轮次，新增误荐还包括对照题。检查结果仅供参考，不会自动发布。",
          )}
        </p>
      </section>
      {stats && <Intervals stats={stats} before={before} after={after} />}
      {rows.length > 0 && (
        <section className={s.panel}>
          <div className={s.header}>
            <h2>
              {t("Version differences", "版本差异")} · {rows.length}
            </h2>
            <Export ids={chosen.map((r) => r.probe.id)} locale={run.locale} />
          </div>
          <p>
            {t(
              "Matched turns include contrasts. Filters can overlap.",
              "统计含对照题，各筛选项可能重叠。",
            )}
          </p>
          <div className={s.pills}>
            {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {labels[key]} · {select(key).length}
              </button>
            ))}
          </div>
          <Cases
            key={[side, ref, filter].join("-")}
            rows={chosen}
            label={(row) => labels[row.change]}
            evidence={(row) => (
              <Evidence
                probe={row.probe}
                left={row.before}
                right={row.after}
                before={before}
                after={after}
              />
            )}
          />
        </section>
      )}
    </>
  );
}

export function Analysis({ run, baseline, view }: Props) {
  return (
    <div className={s.root}>
      {view === "profiles" && <Profiles key={run.id} run={run} />}
      {view === "failures" && <Failures key={run.id} run={run} />}
      {view === "release" && <Release key={run.id + baseline?.id} run={run} baseline={baseline} />}
    </div>
  );
}
