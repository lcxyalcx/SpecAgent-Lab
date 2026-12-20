import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import { useMemo, useState } from "react";
import { ArrowRight, ArrowUpRight, GitCompareArrows, ChevronRight } from "lucide-react";
import {
  compare,
  passedTrial,
  plannedTurns,
  summarize,
  trialsByCase,
  uniqueTrials,
} from "@/lib/assessment/stats";
import type { Arm, Experiment, Issue, Summary } from "@/lib/assessment/types";
import {
  firstIssueTurn,
  pairFor,
  pct,
  primaryIssue,
  time,
  usd,
  type Pair,
  type ViewData,
} from "./labels";
import { Action, Panel, Pick, Tag } from "./ui";
import s from "./reports.module.css";

function Metrics({ summary, baseline }: { summary: Summary; baseline?: Summary }) {
  const { locale } = useLocale();
  const { countLabel, pp, tr } = studioLabels(locale);

  const items = [
    {
      label: tr("Task pass rate", "任务通过率"),
      value: pct(summary.passRate),
      detail:
        baseline?.passRate != null && summary.passRate != null ? (
          <span className={summary.passRate >= baseline.passRate ? "ev-up" : "ev-down"}>
            {pp(summary.passRate - baseline.passRate)}{" "}
            <span className="ev-muted">{tr("vs. baseline", "相比基线")}</span>
          </span>
        ) : (
          summary.passed + " / " + summary.total + tr(" passed", " 道通过")
        ),
    },
    {
      label: tr("Failed runs", "失败次数"),
      value: summary.total - summary.missing - summary.passed,
      detail:
        tr("Out of ", "共 ") +
        countLabel(summary.total, "run") +
        (summary.errors ? " · " + countLabel(summary.errors, "error") : ""),
    },
    {
      label: tr("P95 latency", "P95 延迟"),
      value: time(summary.p95),
      detail: "P50  " + time(summary.p50),
    },
    {
      label: tr("Avg. tokens", "平均 Token 数"),
      value: summary.avgTokens?.toLocaleString() ?? "—",
      detail: tr("per run", "每次运行"),
    },
  ];
  return (
    <div className="ev-metrics">
      {items.map(({ label, value, detail }) => (
        <div key={label}>
          <span>{label}</span>
          <b key={value}>{value}</b>
          <div>{detail}</div>
        </div>
      ))}
    </div>
  );
}

function RoundChart({ exp, pair }: { exp: Experiment; pair: Pair }) {
  const { locale } = useLocale();
  const { strategies, armName, turnLabel, tr } = studioLabels(locale);

  const [mode, setMode] = useState("cumulative");
  const [hover, setHover] = useState<number | null>(null);
  const [locked, pin] = useState<number | null>(null);
  const groups = [pair.base, pair.candidate]
    .filter((arm): arm is Arm => !!arm)
    .map((arm) => ({ arm, runs: trialsByCase(exp, arm.id) }));
  const tasks = [...groups[0].runs.values()];
  const count = Math.max(0, ...tasks.map(plannedTurns));
  const aligned = groups.every(
    ({ runs }) =>
      runs.size === exp.caseIds.length &&
      tasks.every((t) => plannedTurns(t) === plannedTurns(runs.get(t.caseId)!)),
  );
  if (!count || !aligned)
    return (
      <Panel title={tr("Pass rate by turn", "各轮通过率")}>
        <p className="ev-pad ev-muted">
          {tr(
            "Turn rates are unavailable. Check for missing or duplicate runs and mismatched turn counts.",
            "暂时无法计算各轮通过率，请检查运行记录是否缺失、重复或轮数不一致。",
          )}
        </p>
      </Panel>
    );
  const rounds = Array.from({ length: count }, (_, i) => i);
  const current = Math.min(hover ?? locked ?? count - 1, count - 1);
  const spacing = 100 / Math.max(count - 1, 1);
  const series = groups.map(({ arm, runs }) => {
    const trials = [...runs.values()];
    return {
      arm,
      candidate: arm === pair.candidate,
      values: rounds.map((i) => {
        const assigned = trials.filter((t) => plannedTurns(t) > i);
        const passed = assigned.filter(
          (t) =>
            t.turns[i]?.grade.pass &&
            (mode === "round" || t.turns.slice(0, i).every((s) => s.grade.pass)),
        );
        return passed.length / assigned.length;
      }),
    };
  });
  const min = Math.min(...series.flatMap((s) => s.values));
  const step = Math.max(0.1, Math.ceil((1 - min) * 5) / 20);
  const y = (value: number) => ((1 - value) / (4 * step)) * 100;
  return (
    <Panel
      title={tr("Pass rate by turn", "各轮通过率")}
      actions={
        <div
          className={s.mode}
          role="group"
          aria-label={tr("Pass rate calculation", "通过率统计方式")}
        >
          {["cumulative", "round"].map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={mode === key}
              onClick={() => setMode(key)}
            >
              {key === "cumulative" ? tr("Cumulative", "累计") : tr("Per turn", "单轮")}
            </button>
          ))}
        </div>
      }
    >
      <div className={"ev-legend " + s.legend}>
        <b>{turnLabel(current + 1)}</b>
        {series.map(({ arm, candidate, values }) => (
          <span
            key={arm.id}
            title={
              pair.base
                ? (candidate ? tr("Candidate", "候选组") : tr("Baseline", "基线组")) +
                  " · " +
                  armName(arm)
                : armName(arm)
            }
          >
            <i className={candidate ? "ev-candidate" : ""} />
            {pair.base?.model !== pair.candidate.model ? armName(arm) : strategies[arm.strategy]}
            <b>{pct(values[current])}</b>
          </span>
        ))}
      </div>
      <div
        className={"ev-chart " + s.chart}
        key={mode + pair.candidate.id}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="ev-gridline" style={{ top: i * 25 + "%" }}>
            <span>{Math.round((1 - i * step) * 100)}%</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="ev-fill" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#c76540" stopOpacity=".18" />
              <stop offset="1" stopColor="#c76540" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {series.map(({ arm, candidate, values }) => {
            const line = "M" + values.map((v, i) => i * spacing + "," + y(v)).join(" L");
            return (
              <g key={arm.id}>
                {candidate && <path d={line + " L100 100 H0Z"} fill="url(#ev-fill)" />}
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
        <span aria-hidden className={s.cursor} style={{ left: current * spacing + "%" }} />
        {rounds.map((i) => (
          <button
            key={i}
            className="ev-point"
            style={{ left: i * spacing + "%", width: `min(${spacing}%, 70px)` }}
            aria-pressed={locked === i}
            data-current={current === i}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) setHover(i);
            }}
            onPointerEnter={(e) => {
              if (e.pointerType !== "touch") setHover(i);
            }}
            onBlur={() => setHover(null)}
            onClick={() => {
              pin(locked === i ? null : i);
              setHover(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                pin(null);
                setHover(null);
              }
              const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
              if (!step) return;
              event.preventDefault();
              const buttons = event.currentTarget.parentElement?.querySelectorAll("button");
              buttons?.[i + step]?.focus();
            }}
            aria-label={
              turnLabel(i + 1) +
              " " +
              series.map((s) => armName(s.arm) + pct(s.values[i])).join(", ")
            }
          >
            <span>{i + 1}</span>
            {series.map((s) => (
              <i
                key={s.arm.id}
                className={s.candidate ? "ev-candidate" : ""}
                style={{ top: y(s.values[i]) + "%" }}
              />
            ))}
          </button>
        ))}
      </div>
    </Panel>
  );
}

const palette = [
  "#d98160",
  "#83a99b",
  "#94a9c9",
  "#817692",
  "#588594",
  "#987258",
  "#626966",
  "#93a267",
  "#aea9a0",
];
function Errors({ exp, inspect }: Pick<ViewData, "exp" | "inspect">) {
  const { locale } = useLocale();
  const { issueLabels, tr } = studioLabels(locale);

  const [focus, setFocus] = useState<Issue | null>(null);
  const counts = new Map<Issue, number>();
  const trials = uniqueTrials(exp);
  const passed = trials.filter(passedTrial);
  const searchIssues = passed.filter((t) => firstIssueTurn(t, "wrong_query")).length;
  for (const trial of trials.filter((t) => !passedTrial(t))) {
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
      title={tr("Why runs failed", "失败原因")}
      actions={
        <Action quiet onClick={() => inspect({})}>
          {tr("Review cases", "查看案例")}
          <ArrowRight size={14} />
        </Action>
      }
    >
      <div className="ev-sub">
        {tr("First failure per run, all groups", "所有组 · 每次运行只计首个错误")}
      </div>
      <div className="ev-breakdown">
        <div
          className="ev-ring"
          style={{ background: total ? "conic-gradient(" + segments.join(",") + ")" : "#eae7df" }}
        >
          <div>
            <b>{focus && total ? pct((counts.get(focus) ?? 0) / total) : total}</b>
            {focus ? issueLabels[focus] : tr("Failed runs", "失败次数")}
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
              onClick={() => inspect({ firstFailure: issue })}
            >
              <i style={{ background: palette[i] }} />
              {issueLabels[issue]}
              <b>{n}</b>
            </button>
          ))}
          {!total && <span>{tr("No failures recorded", "暂无失败记录")}</span>}
        </div>
      </div>
      {searchIssues > 0 && (
        <div className="ev-foot">
          <button
            className="ev-link"
            onClick={() => inspect({ status: "passed", issue: "wrong_query" })}
          >
            {tr(
              `Search issues in ${searchIssues} of ${passed.length} passes`,
              `${passed.length} 次通过中有 ${searchIssues} 次检索偏差`,
            )}
            <ArrowRight size={13} />
          </button>
        </div>
      )}
    </Panel>
  );
}

function Scout({
  exp,
  pair: { candidate, base },
  inspect,
}: Pick<ViewData, "exp" | "pair" | "inspect">) {
  const { locale } = useLocale();
  const { countLabel, tr } = studioLabels(locale);

  const comparison = useMemo(
    () => (base ? compare(exp, base.id, candidate.id) : null),
    [exp, base, candidate],
  );
  const trials = [...trialsByCase(exp, candidate.id).values()];
  if (!trials.length) return null;
  const failure = trials.find((t) => !passedTrial(t));
  const eligible = comparison?.regressed ?? [];
  const regression = eligible.length > 0 && comparison?.total === exp.caseIds.length;
  const label = regression
    ? countLabel(eligible.length, "regression")
    : failure
      ? tr("Review first failure", "查看首个失败")
      : tr("Review a pass", "查看通过案例");
  return (
    <button
      className="ev-scout"
      aria-label={tr("Scout", "小谱") + " · " + label}
      type="button"
      onClick={() =>
        inspect({
          armId: candidate.id,
          caseId: regression ? eligible[0] : (failure?.caseId ?? trials[0]?.caseId),
          status: failure ? "failed" : "all",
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
  const { locale } = useLocale();
  const { splits, strategies, modelName, armName, date, countLabel, tr } = studioLabels(locale);

  const { candidate, base } = pair;
  const summary = summarize(exp, candidate.id);
  return (
    <>
      <section className={"ev-intro " + s.intro}>
        <div className="ev-intro-copy">
          <div className="ev-kicker">
            <span>
              {exp.provider === "lab_sim"
                ? tr("Lab Sim · estimates", "Lab Sim · 模拟估算")
                : tr("Live API", "在线模型")}
            </span>
            {exp.id.startsWith("demo") && tr("Sample · ", "示例 · ")}
            {splits[exp.split]} · {countLabel(exp.caseIds.length, "task")} ·{" "}
            {countLabel(exp.arms.length, "group")}
            {!exp.id.startsWith("demo") && (
              <time dateTime={exp.createdAt}>{date(exp.createdAt)}</time>
            )}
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
            aria-label={tr("Candidate group", "候选组")}
            value={candidate.id}
            onPick={(id) =>
              setPair(
                pairFor(
                  exp,
                  exp.arms.find((a) => a.id === id)!,
                ),
              )
            }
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
      <div className={"ev-charts " + s.charts}>
        <RoundChart exp={exp} pair={pair} />
        <Errors key={exp.id} exp={exp} inspect={inspect} />
      </div>
      <Panel
        title={tr("Results by group", "各组结果")}
        actions={
          base && (
            <a className="ev-btn ev-quiet" href="#compare">
              <GitCompareArrows size={15} />
              {tr("Compare", "对比分析")}
              <ArrowRight size={14} />
            </a>
          )
        }
      >
        <div className="ev-scroll">
          <table>
            <thead>
              <tr>
                <th>{tr("Model", "模型")}</th>
                <th>{tr("Tool", "检索策略")}</th>
                <th>{tr("Pass rate", "通过率")}</th>
                <th>{tr("Passed / total", "通过 / 总数")}</th>
                <th>{tr("P95 latency", "P95 延迟")}</th>
                <th>
                  {exp.provider === "lab_sim"
                    ? tr("Avg. tokens", "平均用量")
                    : tr("Cost per pass", "每次通过成本")}
                </th>
                <th>{tr("Failures", "失败")}</th>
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
                        <Tag tone="good">
                          {base ? tr("Candidate", "候选组") : tr("Selected", "当前组")}
                        </Tag>
                      ) : (
                        arm.id === base?.id && <Tag tone="blue">{tr("Baseline", "基线组")}</Tag>
                      )}
                    </td>
                    <td>{strategies[arm.strategy]}</td>
                    <td>
                      {s.passRate != null && (
                        <span className="ev-meter">
                          <i style={{ width: pct(s.passRate) }} />
                        </span>
                      )}
                      {pct(s.passRate)}
                    </td>
                    <td>
                      {s.passed} / {s.total}
                      {s.missing > 0 && (
                        <small className="ev-down">
                          {tr(`${s.missing} missing or duplicated`, `${s.missing} 条缺失或重复`)}
                        </small>
                      )}
                    </td>
                    <td>{time(s.p95)}</td>
                    <td>
                      {exp.provider === "lab_sim"
                        ? (s.avgTokens?.toLocaleString() ?? "—")
                        : usd(s.costPerSuccess)}
                    </td>
                    <td>
                      <button className="ev-link" onClick={() => inspect({ armId: arm.id })}>
                        {s.total - s.missing - s.passed} <ChevronRight size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <details className={"ev-foot " + s.more}>
          <summary>{tr("Measurement notes and versions", "统计口径与版本")}</summary>
          {exp.provider === "lab_sim"
            ? tr(
                "Local runs use estimated time and token counts. ",
                "本地运行的耗时和用量为估算值。",
              )
            : tr(
                "Cost excludes judging. A dash means pricing or successful runs are missing. ",
                "费用不含评审，缺少单价或没有通过任务时显示横线。",
              )}
          {tr("P50 and P95 cover completed runs only.", "P50 和 P95 仅统计已完成的运行。")}
          <br />
          {tr("Dataset", "数据版本")} {exp.datasetVersion} · {tr("Grader", "判分规则")}{" "}
          {exp.graderVersion}
        </details>
      </Panel>
    </>
  );
}
