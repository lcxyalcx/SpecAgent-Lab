import { useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, GitCompareArrows, ChevronRight } from "lucide-react";
import { compare, issueLabels, summarize } from "@/lib/assessment/stats";
import type { Arm, Experiment, Issue, Summary } from "@/lib/assessment/types";
import {
  armName,
  date,
  modelName,
  pairFor,
  pct,
  pp,
  primaryIssue,
  splits,
  strategies,
  time,
  usd,
  type Pair,
  type ViewData,
} from "./labels";
import { Action, Panel, Pick, Tag } from "./ui";

function Metrics({ summary, baseline }: { summary: Summary; baseline?: Summary }) {
  const items = [
    {
      label: "会话通过率",
      value: pct(summary.passRate),
      detail: baseline ? (
        <span className={summary.passRate >= baseline.passRate ? "ev-up" : "ev-down"}>
          {pp(summary.passRate - baseline.passRate)} <span className="ev-muted">较基线</span>
        </span>
      ) : (
        summary.passed + " / " + summary.total + " 通过"
      ),
    },
    {
      label: "失败案例",
      value: summary.total - summary.passed,
      detail:
        "共 " +
        summary.total +
        " 条会话" +
        (summary.errors ? " · " + summary.errors + " 次异常" : ""),
    },
    {
      label: "P95 耗时",
      value: time(summary.p95),
      detail: "P50  " + time(summary.p50),
    },
    {
      label: "平均用量",
      value: summary.avgTokens?.toLocaleString() ?? "—",
      detail: "tokens / 会话",
    },
  ];
  return (
    <div className="ev-metrics">
      {items.map(({ label, value, detail }) => (
        <div key={label}>
          <span>{label}</span>
          <b>{value}</b>
          <div>{detail}</div>
        </div>
      ))}
    </div>
  );
}

function RoundChart({ exp, pair }: { exp: Experiment; pair: Pair }) {
  const [mode, setMode] = useState("cumulative");
  const [hover, setHover] = useState<number | null>(null);
  const rounds = [0, 1, 2, 3];
  const series = [pair.base, pair.candidate]
    .filter((arm): arm is Arm => !!arm)
    .map((arm) => {
      const trials = exp.trials.filter((t) => t.armId === arm.id);
      return {
        arm,
        candidate: arm === pair.candidate,
        values: rounds.map(
          (i) =>
            trials.filter(
              (t) =>
                t.turns[i]?.grade.pass &&
                (mode === "round" || t.turns.slice(0, i).every((s) => s.grade.pass)),
            ).length / trials.length,
        ),
      };
    });
  const min = Math.min(...series.flatMap((s) => s.values));
  const step = Math.max(0.1, Math.ceil((1 - min) * 5) / 20);
  const y = (value: number) => ((1 - value) / (4 * step)) * 100;
  return (
    <Panel
      title="分轮通过率"
      actions={
        <Pick aria-label="分轮统计方式" value={mode} onPick={setMode}>
          <option value="cumulative">累计通过</option>
          <option value="round">当轮通过</option>
        </Pick>
      }
    >
      <div className="ev-legend">
        {series.map(({ arm, candidate }) => (
          <span key={arm.id} title={armName(arm)}>
            <i className={candidate ? "ev-candidate" : ""} />
            {pair.base ? (candidate ? "候选" : "基线") : "当前组"} ·{" "}
            {pair.base?.model !== pair.candidate.model ? armName(arm) : strategies[arm.strategy]}
          </span>
        ))}
      </div>
      <div className="ev-chart" key={mode + pair.candidate.id} onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="ev-gridline" style={{ top: i * 25 + "%" }}>
            <span>{Math.round((1 - i * step) * 100)}%</span>
          </div>
        ))}
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="ev-fill" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#c76540" stopOpacity=".18" />
              <stop offset="1" stopColor="#c76540" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {series.map(({ arm, candidate, values }) => {
            const line = "M" + values.map((v, i) => i * 100 + "," + y(v)).join(" L");
            return (
              <g key={arm.id}>
                {candidate && <path d={line + " L300 100 H0Z"} fill="url(#ev-fill)" />}
                <path
                  d={line}
                  stroke={candidate ? "var(--accent-ink)" : "var(--baseline)"}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="2.1"
                  strokeDasharray={candidate ? undefined : "5 5"}
                  fill="none"
                />
              </g>
            );
          })}
        </svg>
        {rounds.map((i) => (
          <button
            key={i}
            className="ev-point"
            style={{ left: (i / 3) * 100 + "%" }}
            onFocus={() => setHover(i)}
            onMouseEnter={() => setHover(i)}
            onBlur={() => setHover(null)}
            onClick={() => setHover(i)}
            aria-label={
              `第${i + 1}轮 ` + series.map((s) => armName(s.arm) + pct(s.values[i])).join("，")
            }
          >
            <span>第 {i + 1} 轮</span>
            {series.map((s) => (
              <i
                key={s.arm.id}
                className={s.candidate ? "ev-candidate" : ""}
                style={{ top: y(s.values[i]) + "%" }}
              />
            ))}
            {hover === i && (
              <span className="ev-tooltip">
                {series.map((s) => (
                  <span key={s.arm.id}>
                    {pair.base ? (s.candidate ? "候选" : "基线") : "当前组"}　{pct(s.values[i])}
                  </span>
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
    </Panel>
  );
}

const palette = [
  "#c76746",
  "#6b8176",
  "#cd9849",
  "#817692",
  "#588594",
  "#987258",
  "#626966",
  "#93a267",
  "#aea9a0",
];
function Errors({ exp, inspect }: Pick<ViewData, "exp" | "inspect">) {
  const [focus, setFocus] = useState<Issue | null>(null);
  const counts = new Map<Issue, number>();
  for (const trial of exp.trials.filter((t) => !t.pass)) {
    const issue = primaryIssue(trial);
    if (issue) counts.set(issue, (counts.get(issue) ?? 0) + 1);
  }
  const data = [...counts].sort((a, b) => b[1] - a[1]);
  const total = data.reduce((s, entry) => s + entry[1], 0);
  const segments = data.map(([, n], i) => {
    const before = data.slice(0, i).reduce((s, entry) => s + entry[1], 0);
    const color = focus && data[i][0] !== focus ? "#e9e6df" : palette[i];
    return `${color} ${(100 * before) / total}% ${(100 * (before + n)) / total - (data.length > 1 ? 0.65 : 0)}%, white 0 ${(100 * (before + n)) / total}%`;
  });
  return (
    <Panel
      title="失败原因分布"
      actions={
        <Action quiet onClick={() => inspect({})}>
          查看案例
          <ArrowRight size={14} />
        </Action>
      }
    >
      <div className="ev-sub">全部实验组 · 按首次失败主因统计</div>
      <div className="ev-breakdown">
        <div
          className="ev-ring"
          style={{ background: total ? "conic-gradient(" + segments.join(",") + ")" : "#eae7df" }}
        >
          <div>
            <b>{focus && total ? pct((counts.get(focus) ?? 0) / total) : total}</b>
            {focus ? issueLabels[focus] : "失败会话"}
          </div>
        </div>
        <div className="ev-causes">
          {data.map(([issue, n], i) => (
            <button
              key={issue}
              onMouseEnter={() => setFocus(issue)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(issue)}
              onBlur={() => setFocus(null)}
              onClick={() => inspect({ issue })}
            >
              <i style={{ background: palette[i] }} />
              {issueLabels[issue]}
              <b>{n}</b>
            </button>
          ))}
          {!total && <span>所有会话均通过</span>}
        </div>
      </div>
    </Panel>
  );
}

function Scout({
  exp,
  pair: { candidate, base },
  inspect,
}: Pick<ViewData, "exp" | "pair" | "inspect">) {
  const comparison = useMemo(
    () => (base ? compare(exp, base.id, candidate.id) : null),
    [exp, base, candidate],
  );
  const trials = exp.trials.filter((t) => t.armId === candidate.id);
  const failure = trials.find((t) => !t.pass);
  const eligible = comparison?.regressed ?? [];
  const regression = eligible.length > 0 && comparison?.decision !== "证据不足";
  const label = regression
    ? `发现 ${eligible.length} 道退化题`
    : failure
      ? "查看首个失败"
      : "回看通过案例";
  return (
    <button
      className="ev-scout"
      aria-label={`小谱 · ${label}`}
      type="button"
      onClick={() =>
        inspect({
          armId: candidate.id,
          caseId: regression ? eligible[0] : (failure?.caseId ?? trials[0]?.caseId),
          all: !failure,
        })
      }
    >
      <span>
        {label}
        <ArrowUpRight size={15} />
      </span>
      <i aria-hidden="true" />
    </button>
  );
}

export function Overview({ exp, pair, setPair, inspect }: ViewData) {
  const { candidate, base } = pair;
  const summary = summarize(exp, candidate.id);
  return (
    <>
      <section className="ev-intro">
        <div className="ev-intro-copy">
          <div className="ev-kicker">
            <span>{exp.provider === "lab_sim" ? "本地模拟" : "真实调用"}</span>
            {splits[exp.split]} · {exp.caseIds.length} 道题 · {exp.arms.length} 组
            {exp.id !== "demo" && <time dateTime={exp.createdAt}>{date(exp.createdAt)}</time>}
          </div>
          <h1>
            {exp.name.split(" · ").map((part, i) => (
              <span key={i}>
                {i > 0 && <span className="ev-divider"> · </span>}
                {part}
              </span>
            ))}
          </h1>
          <Pick
            aria-label="候选组"
            value={candidate.id}
            onPick={(id) => setPair(pairFor(exp, exp.arms.find((a) => a.id === id)!))}
          >
            {exp.arms.map((a) => (
              <option key={a.id} value={a.id}>
                {armName(a)}
              </option>
            ))}
          </Pick>
        </div>
        <Scout exp={exp} pair={pair} inspect={inspect} />
      </section>
      <Metrics summary={summary} baseline={base && summarize(exp, base.id)} />
      <div className="ev-charts">
        <RoundChart exp={exp} pair={pair} />
        <Errors key={exp.id} exp={exp} inspect={inspect} />
      </div>
      <Panel
        title="实验组表现"
        actions={
          base && (
            <a className="ev-btn ev-quiet" href="#compare">
              <GitCompareArrows size={15} />
              配对比较
              <ArrowRight size={14} />
            </a>
          )
        }
      >
        <div className="ev-scroll">
          <table>
            <thead>
              <tr>
                <th>模型</th>
                <th>工具版本</th>
                <th>通过率</th>
                <th>通过 / 总数</th>
                <th>P95 耗时</th>
                <th>{exp.provider === "lab_sim" ? "平均 tokens" : "每次成功成本"}</th>
                <th>失败案例</th>
              </tr>
            </thead>
            <tbody>
              {exp.arms.map((arm) => {
                const s = summarize(exp, arm.id);
                return (
                  <tr key={arm.id} className={arm.id === candidate.id ? "ev-selected" : ""}>
                    <td>
                      <button className="ev-link" onClick={() => setPair(pairFor(exp, arm))}>
                        {modelName(arm.model)}
                      </button>
                      {arm.id === candidate.id ? (
                        <Tag tone="good">{base ? "候选" : "当前组"}</Tag>
                      ) : (
                        arm.id === base?.id && <Tag tone="blue">基线</Tag>
                      )}
                    </td>
                    <td>{strategies[arm.strategy]}</td>
                    <td>
                      <span className="ev-meter">
                        <i style={{ width: pct(s.passRate) }} />
                      </span>
                      {pct(s.passRate)}
                    </td>
                    <td>
                      {s.passed} / {s.total}
                    </td>
                    <td>{time(s.p95)}</td>
                    <td>
                      {exp.provider === "lab_sim"
                        ? (s.avgTokens?.toLocaleString() ?? "—")
                        : usd(s.costPerSuccess)}
                    </td>
                    <td>
                      <button className="ev-link" onClick={() => inspect({ armId: arm.id })}>
                        {s.total - s.passed} 条 <ChevronRight size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="ev-foot">
          {exp.provider === "lab_sim"
            ? "本地模拟只验证评测流程，耗时与用量均为估算，不产生模型费用。"
            : "每次成功成本不含评委费用，未计价或无成功会话时显示 —。"}
          P50 和 P95 仅统计完整执行的会话。
          <br />
          数据集 {exp.datasetVersion} · 评分器 {exp.graderVersion}
        </div>
      </Panel>
    </>
  );
}
