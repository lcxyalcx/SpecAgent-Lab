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
            "Place failed.json in the project root. Subsets support diagnostics only.",
            "将 failed.json 放到项目根目录。子集复测仅用于诊断。",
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
    format: [t("Valid syntax ↑", "格式合规 ↑"), t("All responses", "全部返回")],
    catalog: [t("SKU in catalog ↑", "目录命中 ↑"), t("SKU-shaped answers", "SKU 形式的返回")],
    none: [t("NONE share", "NONE 比例"), t("All responses", "全部返回")],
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
    <div className={s.checks}>
      <h3>{t("Direct checks · selected turns", "逐项验收 · 所选轮次")}</h3>
      <p>
        {t(
          "Syntax accepts NONE or a single SKU-shaped string. Only in-catalog selections count as recommendations. Excludes request failures.",
          "格式允许 NONE 或单个 SKU 形式的字符串。仅目录内选择计为推荐。各项均排除请求失败。",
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
          "A stale answer passes the preceding reference and fails the current one. Only turns with an available preceding reference and a changed eligible set count.",
          "上轮残留指回答符合上一轮金标却未通过本轮。只统计有相邻上轮且可选集合发生变化的轮次。",
        )}
      </p>
    </div>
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
          <h2>{t("Skill heatmap", "能力热力图")}</h2>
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
            "Pass rate on tagged main turns. Tags overlap. Empty cells have no observations.",
            "统计带有该能力标签的主序列轮次通过率。标签可重叠，空值表示没有观测。",
          )}
        </p>
        <div className={s.scroll}>
          <table className={s.matrix}>
            <thead>
              <tr>
                <th>{t("Skill", "能力")}</th>
                <th>{t("Tasks", "题数")}</th>
                <th>{t("Turns", "轮数")}</th>
                <th>{t("Small", "小模型")}</th>
                <th>{t("Large", "大模型")}</th>
                <th>{t("Small − large", "小减大")}</th>
              </tr>
            </thead>
            <tbody>
              {[null, ...skillIds].map((id) => {
                const rows = id ? selected.filter((p) => p.probe.skills.includes(id)) : selected;
                const small = passRate(rows, "small");
                const large = passRate(rows, "large");
                return (
                  <tr key={id ?? "total"}>
                    <th scope="row" title={id ? skills[id].description : undefined}>
                      {id ? skills[id].name : t("All selected", "全部所选")}
                    </th>
                    <td>{new Set(rows.map((p) => p.probe.taskId)).size}</td>
                    <td>{rows.length}</td>
                    <HeatCell rate={small} />
                    <HeatCell rate={large} />
                    <td>{small !== null && large !== null ? pp(small - large) : "—"}</td>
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
            "Each pair links turn 10 to one additional edit with a disjoint answer set. Count a pair as correct only when both answers pass.",
            "第 10 轮与单次条件变更后的答案集合互不相交。两次都答对才计入双过。",
          )}
        </p>
        <div className={s.scroll}>
          <table>
            <thead>
              <tr>
                <th>{t("Model", "模型")}</th>
                <th>{t("Both pass", "双过")}</th>
                <th>{t("Pass → fail", "对 → 错")}</th>
                <th>{t("Fail → pass", "错 → 对")}</th>
                <th>{t("Both fail", "双错")}</th>
                <th>{t("Missing anchor", "缺锚点")}</th>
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
      <h2>{t("Paired differences · main turns", "主序列配对差异")}</h2>
      {!stats ? (
        <p>
          {t("Intervals require a complete, compatible run.", "仅对完整且兼容的两组数据计算区间。")}
        </p>
      ) : (
        <>
          <p>
            {t(
              "All 300 main turns. Resample 30 whole tasks together across models, 2,000 fixed-seed bootstrap draws.",
              "全部 300 个主序列轮次。将同题两组回答一同抽样，以 30 道整题为单位，固定种子自助抽样 2,000 次。",
            )}
          </p>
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
          <p>
            {t(
              "Relative cost per call uses (input + 4 × output tokens) × 0.2 for small or × 1 for large. These weights are estimates.",
              "单次相对成本按（输入 token + 4 × 输出 token）× 模型权重估算。小模型权重 0.2，大模型 1。",
            )}
          </p>
        </>
      )}
    </section>
  );
}

function Frontier({ run }: { run: SuiteRun }) {
  const { t } = useLocale();
  const [axis, setAxis] = useState<"cost" | "latency">("cost");
  const points = frontier(run.pairs);
  const maxTime = Math.max(...points.map((p) => p.latency));
  const maxCost = Math.max(...points.map((p) => p.cost));
  const max = axis === "cost" ? maxCost : maxTime;
  const columns = {
    cost: t("Mean relative cost", "平均相对成本"),
    latency: t("Mean time (ms)", "平均延迟 (ms)"),
  };
  const label = (through: number) =>
    through === 10 ? t("Small", "小") : through === 0 ? t("Large", "大") : "T" + through;
  return (
    <section className={s.panel}>
      <div className={s.header}>
        <h2>{t("Pareto frontier · main turns", "主序列 Pareto 前沿")}</h2>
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
          "A point is dominated when another has at least its pass rate, at most its mean time and cost, and improves one of the three.",
          "若另一策略的通过率、平均延迟和平均相对成本均不差，且至少一项更好，当前策略就被支配。",
        )}
      </p>
      {!points.length ? (
        <p>
          {t(
            "Requires measured main turns with complete usage data.",
            "需要可用的主序列和完整计量。",
          )}
        </p>
      ) : (
        <>
          <div className={s.chart} aria-hidden>
            {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
              <div key={tick}>
                <i className={s.guide} style={{ bottom: pct(tick) }}>
                  <span>{tick * 100}%</span>
                </i>
                <span className={s.tick} style={{ left: pct(tick) }}>
                  {(tick * max).toFixed(1)}
                </span>
              </div>
            ))}
            {points.map((p) => (
              <span
                key={p.through}
                title={pct(p.pass) + " · " + p[axis].toFixed(1)}
                data-efficient={p.efficient}
                className={s.dot}
                style={{ left: pct(p[axis] / max), bottom: pct(p.pass) }}
              >
                <span>{label(p.through)}</span>
              </span>
            ))}
          </div>
          <p>
            {t("Pass rate vs. ", "纵轴为通过率，横轴为")}
            {columns[axis]} ·{" "}
            {t(
              "Green marks the three-metric frontier. T denotes a replay cutoff.",
              "绿色为三项指标的前沿点。T 表示离线回放截止轮次。",
            )}
          </p>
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
                        : t("Replay · small through T", "回放 · 小模型至第 ") +
                          through +
                          t("", " 轮");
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
                        <i className={s.bar} style={{ width: pct(cost / maxCost) }} />
                      </td>
                      <td>{p95.toFixed(1)}</td>
                      <td className={efficient ? s.good : s.dim}>
                        {efficient ? t("Frontier", "前沿") : t("Dominated", "被支配")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p>
        {t(
          "Replay uses recorded small calls up to the cutoff, then large calls. It excludes switching overhead and adds no fallback calls.",
          "离线回放使用截止轮次前（含）的实测小模型调用，之后使用大模型调用。未计切换开销，无额外兜底调用。",
        )}
      </p>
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
        <summary>{t("History, checks and catalog", "完整历史、验收点与候选目录")}</summary>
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
            {t("Failure clusters", "失败案例聚类")} · {incidents.length} / {run.pairs.length}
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
        <p>
          {t(
            "Each failed turn belongs to one group by primary error and constraint change. Previous-turn matches show observable behavior only.",
            "按首要错误与条件变化分组，每个失败轮次仅归入一组。符合上轮条件只反映可观察行为。",
          )}
        </p>
        <details>
          <summary>{t("Grouping rules", "查看分类规则")}</summary>
          <p>
            {t(
              "Priority order is request, format, unknown SKU, false recommendation, false refusal, previous match, budget and tags. Tightening adds a tag or lowers the budget. A simultaneous relaxation counts as a replacement.",
              "依次优先识别请求失败、格式、目录外 SKU、误荐、误拒、符合上轮、预算、标签。新增标签或预算下调为收紧，同时存在放宽时记为替换。",
            )}
          </p>
        </details>
        <div className={s.clusters}>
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
            {t("All clusters", "全部案例簇")}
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
            {t("Turn evidence", "逐轮证据")} · {rows.length}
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
    failed: t("All candidate failures", "候选全部失败"),
  };
  const gatesText = {
    complete: t(
      "Same protocol, language and dataset, 330 matched turns",
      "协议、语言与数据集一致，配齐 330 轮",
    ),
    measured: t("Both calls measured and free of runtime errors", "两侧各轮计量完整，无运行错误"),
    quality: t("Pass rate Δ lower 95% bound ≥ 0", "通过率差值的 95% 区间下界 ≥ 0"),
    contrasts: t("No decline in double passes", "最小对照双过数不降"),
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
        <h2>{t("Release review", "版本准入")}</h2>
        <p>
          {baseline
            ? t(
                "Compare the uploaded baseline and selected candidate.",
                "对比上传的基线与当前候选。",
              )
            : t(
                "Both sides use the same run. Select another baseline run to measure version changes.",
                "当前在同一轮实验中比较两侧模型。选择另一份基线可分析版本差异。",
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
            "All checks must pass. Mean latency, cost and pass rate use main turns. New false recommendations include contrasts. This review does not deploy anything.",
            "所有条件均需通过。平均延迟、成本和通过率使用主序列，新增误荐包含对照轮次。建议仅用于离线评审，不触发发布。",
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
              "Counts use matched turns, including contrasts. New false recommendations and all candidate failures overlap the other filters.",
              "统计所有已配对轮次，含最小对照。新增误荐与候选全部失败会和其他筛选项重叠。",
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
