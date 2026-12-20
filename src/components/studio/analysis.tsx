import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import { useState } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  Radar,
  Search,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  compare,
  passedTrial,
  plannedTurns,
  summarize,
  trialsByCase,
} from "@/lib/assessment/stats";
import { getProviderLabel } from "@/lib/ai/catalog";
import type { Comparison, EvalCase, ExperimentSummary, Experiment } from "@/lib/assessment/types";
import { pct, primaryIssue, time, usd, type ViewData } from "./labels";
import { Action, Heading, Panel, Pick, Tag } from "./ui";
import "./paired.css";
import s from "./reports.module.css";

export function History({
  history,
  exp,
  open,
}: {
  history: ExperimentSummary[];
  exp: Experiment;
  open: (id: string) => void;
}) {
  const { locale } = useLocale();
  const { splits, armName, date, countLabel, tr } = studioLabels(locale);

  const [q, search] = useState("");
  const visible = history.filter((e) =>
    [e.name, e.id, ...e.arms.map(armName)].join(" ").toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <>
      <Heading
        title={tr("Experiment history", "实验记录")}
        info={<span role="status">{countLabel(visible.length, "experiment")}</span>}
      >
        <label className="ev-search">
          <Search size={15} />
          <input
            type="search"
            aria-label={tr("Search experiments", "搜索实验")}
            placeholder={tr("Search by name, model or ID", "搜索实验名、模型或编号")}
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </Heading>
      <Panel className={s.history}>
        <div className="ev-scroll">
          <table>
            <thead>
              <tr>
                <th>{tr("Experiment", "实验名称")}</th>
                <th>{tr("Provider", "服务商")}</th>
                <th>{tr("Split", "分区")}</th>
                <th>{tr("Tasks × groups", "题数 × 组数")}</th>
                <th>{tr("Created", "创建时间")}</th>
                <th>{tr("Actions", "操作")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <tr key={e.id}>
                  <td>
                    <button className="ev-link" onClick={() => open(e.id)}>
                      {e.name}
                    </button>
                    {exp.id === e.id && <Tag tone="good">{tr("Active", "当前")}</Tag>}
                    <small>{e.id}</small>
                  </td>
                  <td>{e.provider === "lab_sim" ? "Lab Sim" : getProviderLabel(e.provider)}</td>
                  <td>{splits[e.split]}</td>
                  <td>
                    {e.caseIds.length} × {e.arms.length}
                  </td>
                  <td>{date(e.createdAt)}</td>
                  <td>
                    <Action onClick={() => open(e.id)}>
                      {tr("Open", "打开")}
                      <ArrowRight size={14} />
                    </Action>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && (
          <div className="ev-pad">
            {tr(
              "No matches. Try a model or experiment name.",
              "没有匹配的实验，请换个模型名或实验名。",
            )}
          </div>
        )}
      </Panel>
    </>
  );
}

function PairMap({
  exp,
  left,
  right,
  cases,
  diff,
  inspect,
}: Pick<ViewData, "exp" | "inspect"> & {
  left: string;
  right: string;
  cases: EvalCase[];
  diff: Comparison;
}) {
  const { locale } = useLocale();
  const { issueLabels, turnLabel, tr } = studioLabels(locale);

  const outcomes = {
    fixed: { label: tr("Fixed", "修复"), icon: ArrowUp },
    regressed: { label: tr("Regressed", "退化"), icon: ArrowDown },
    bothPass: { label: tr("Both passed", "都通过"), icon: Check },
    bothFail: { label: tr("Both failed", "都失败"), icon: X },
  } as const;
  const [preview, setPreview] = useState<string>();
  const baseline = trialsByCase(exp, left);
  const candidate = trialsByCase(exp, right);
  const tiles = exp.caseIds.flatMap((id) => {
    const a = baseline.get(id);
    const b = candidate.get(id);
    if (!a || !b || plannedTurns(a) !== plannedTurns(b)) return [];
    const state: keyof typeof outcomes = diff.fixed.includes(id)
      ? "fixed"
      : diff.regressed.includes(id)
        ? "regressed"
        : passedTrial(a)
          ? "bothPass"
          : "bothFail";
    const severeTurn = diff.newSevereTurns[id];
    const trial = state === "fixed" && !severeTurn ? a : b;
    const failure = trial.turns.find((turn) => !turn.grade.pass);
    const issue = primaryIssue(trial);
    const reason = issue ? issueLabels[issue] : "";
    return [
      {
        id,
        state,
        title: cases.find((c) => c.id === id)?.title ?? id,
        critical: severeTurn,
        detail: failure
          ? (trial === a ? tr("Baseline", "基线组") : tr("Candidate", "候选组")) +
            " · " +
            turnLabel(failure.turn) +
            " · " +
            reason
          : outcomes[state].label,
        open: () => inspect({ status: "all", caseId: id, armId: trial.armId, turn: severeTurn }),
      },
    ];
  });
  const initial = diff.newSevere[0] ?? diff.regressed[0] ?? diff.fixed[0];
  const selected = tiles.find((t) => t.id === (preview ?? initial)) ?? tiles[0];
  if (!selected)
    return (
      <p className="ev-muted">{tr("No shared tasks in these groups.", "两组没有共同任务。")}</p>
    );
  return (
    <div className="ev-pm">
      <div className="ev-pm-head">
        <h2>{tr("Outcomes by task", "逐题结果")}</h2>
        <div className="ev-pm-key">
          {Object.entries(outcomes).map(([state, { label, icon: Icon }]) => (
            <span key={state} data-outcome={state}>
              <i>
                <Icon size={12} strokeWidth={3} aria-hidden />
              </i>
              {label} <b>{tiles.filter((t) => t.state === state).length}</b>
            </span>
          ))}
        </div>
      </div>
      <div
        className={"ev-pm-grid" + (tiles.length <= 12 ? " ev-pm-small" : "")}
        role="group"
        aria-label={tr(
          "Each tile represents one task. Use arrow keys to browse and Enter to review.",
          "每格代表一道题，用方向键浏览，按回车查看详情。",
        )}
      >
        {tiles.map((tile, i) => {
          const { icon: Icon, label } = outcomes[tile.state];
          return (
            <button
              key={tile.id}
              data-outcome={tile.state}
              data-critical={!!tile.critical || undefined}
              aria-current={tile === selected ? "true" : undefined}
              aria-label={[
                tile.id,
                tile.title,
                label,
                tile.critical && tr("New false recommendations", "新增无解误荐"),
                tile.detail !== label && tile.detail,
                tr("Review task", "查看任务"),
              ]
                .filter(Boolean)
                .join(", ")}
              tabIndex={tile === selected ? 0 : -1}
              style={{ animationDelay: i * 6 + "ms" }}
              onMouseEnter={() => setPreview(tile.id)}
              onFocus={() => setPreview(tile.id)}
              onClick={tile.open}
              onKeyDown={(event) => {
                const grid = event.currentTarget.parentElement!;
                const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
                const next: Record<string, number> = {
                  ArrowLeft: i - 1,
                  ArrowRight: i + 1,
                  ArrowUp: i - cols,
                  ArrowDown: i + cols,
                  Home: 0,
                  End: tiles.length - 1,
                };
                if (!Object.hasOwn(next, event.key)) return;
                event.preventDefault();
                grid.querySelectorAll("button")[next[event.key]]?.focus();
              }}
            >
              <Icon aria-hidden size={13} strokeWidth={2.6} />
              {tile.id.match(/\d+$/)?.[0] ?? i + 1}
            </button>
          );
        })}
      </div>
      <button className="ev-pm-preview" onClick={selected.open}>
        <span>
          <code>{selected.id}</code>
          <b>{selected.title}</b>
          <span>
            {selected.critical
              ? turnLabel(selected.critical) +
                " · " +
                tr("New false recommendation", "新增无解误荐")
              : selected.detail}
          </span>
        </span>
        <strong>
          {tr("Case review", "案例诊断")} <ArrowRight size={14} />
        </strong>
      </button>
    </div>
  );
}

function Difference({ value }: { value: number | null }) {
  const { locale } = useLocale();
  const { pp } = studioLabels(locale);

  if (value == null) return "—";
  return (
    <span className={value > 0 ? "ev-pm-up" : value < 0 ? "ev-pm-down" : ""}>{pp(value)}</span>
  );
}

export function Compare({ exp, pair, setPair, inspect, cases }: ViewData & { cases: EvalCase[] }) {
  const { locale } = useLocale();
  const { splits, armName, countLabel, pp, tr } = studioLabels(locale);

  const { base, candidate } = pair;
  if (!base)
    return (
      <Panel title={tr("One group only", "当前只有一组结果")}>
        <div className="ev-pad ev-stack">
          <p>
            {tr(
              "Choose an experiment with multiple groups, or run two models or retrieval strategies on the same tasks.",
              "请选择多组实验，或在同一批任务上运行两种模型或检索策略。",
            )}
          </p>
          <div>
            <a className="ev-btn" href="#history">
              {tr("Switch experiment", "切换实验")}
              <ArrowRight size={14} />
            </a>
          </div>
        </div>
      </Panel>
    );
  const diff = compare(exp, base.id, candidate.id, locale);
  const a = summarize(exp, base.id, locale);
  const b = summarize(exp, candidate.id, locale);
  const incomplete = diff.total !== exp.caseIds.length;
  const warn = incomplete || a.errors + b.errors > 0 || diff.newSevere.length > 0;
  const Signal = warn ? TriangleAlert : Radar;
  const groups = (
    [
      { label: tr("Fixed", "修复"), ids: diff.fixed, tone: "good" },
      { label: tr("Regressed", "退化"), ids: diff.regressed, tone: "bad" },
      { label: tr("New false recommendations", "新增无解误荐"), ids: diff.newSevere, tone: "warn" },
    ] as const
  ).filter((g) => g.ids.length);
  return (
    <>
      <Heading
        title={tr("Compare", "对比分析")}
        info={exp.name + " · " + splits[exp.split] + " · " + countLabel(diff.total, "paired task")}
      >
        <a className="ev-btn" href="#history">
          {tr("Switch experiment", "切换实验")}
        </a>
      </Heading>
      <div className="ev-pair ev-pm-controls">
        <label>
          {tr("Baseline", "基线组")}
          <Pick
            value={base.id}
            onPick={(id) => setPair({ base: exp.arms.find((a) => a.id === id)!, candidate })}
          >
            {exp.arms.map((a) => (
              <option key={a.id} value={a.id} disabled={a.id === candidate.id}>
                {armName(a)}
              </option>
            ))}
          </Pick>
        </label>
        <Action
          aria-label={tr("Swap baseline and candidate", "交换基线组和候选组")}
          onClick={() => setPair({ base: candidate, candidate: base })}
        >
          <ArrowLeftRight size={16} />
        </Action>
        <label>
          {tr("Candidate", "候选组")}
          <Pick
            value={candidate.id}
            onPick={(id) => setPair({ candidate: exp.arms.find((a) => a.id === id)!, base })}
          >
            {exp.arms.map((a) => (
              <option key={a.id} value={a.id} disabled={a.id === base.id}>
                {armName(a)}
              </option>
            ))}
          </Pick>
        </label>
      </div>
      <Panel className="ev-pm-board">
        <div className="ev-pm-content">
          <div className="ev-pm-summary">
            <h2>{tr("Change in pass rate", "通过率变化")}</h2>
            <b>
              <Difference value={diff.total && !incomplete ? diff.delta : null} />
            </b>
            {[
              { label: tr("Baseline", "基线组"), hits: diff.bothPass + diff.regressed.length },
              { label: tr("Candidate", "候选组"), hits: diff.bothPass + diff.fixed.length },
            ].map(({ label, hits }) => (
              <div className="ev-pm-bar" key={label}>
                <span>{label}</span>
                <i>
                  <i style={{ width: diff.total ? pct(hits / diff.total) : "0%" }} />
                </i>
                <strong>{diff.total ? pct(hits / diff.total) : "—"}</strong>
                <span>
                  {hits}/{diff.total}
                </span>
              </div>
            ))}
            <p className="ev-muted">
              {incomplete ? (
                tr("Some tasks could not be paired.", "部分任务无法配对。")
              ) : diff.total <= 1 || diff.interval[0] === diff.interval[1] ? (
                tr(
                  "Too few tasks or too little variation to estimate an interval.",
                  "题目太少或两组结果变化太小，无法估计置信区间。",
                )
              ) : (
                <>
                  {tr("95% CI", "95% 置信区间")} {pp(diff.interval[0]).split(" ")[0]}{" "}
                  {tr("to", "至")} {pp(diff.interval[1])}
                </>
              )}
            </p>
          </div>
          <PairMap
            key={base.id + ":" + candidate.id}
            exp={exp}
            cases={cases}
            left={base.id}
            right={candidate.id}
            diff={diff}
            inspect={inspect}
          />
        </div>
        <div className="ev-pm-decision" data-warning={warn || undefined}>
          <strong>
            <Signal size={18} aria-hidden />
            {diff.decision}
          </strong>
          <div>
            {diff.reason}
            {incomplete && (
              <p>
                {tr("Paired results", "已配对")} · {diff.total} / {exp.caseIds.length}
              </p>
            )}
            {base.strategy !== candidate.strategy && base.model !== candidate.model && (
              <p>
                {tr(
                  "Both the model and the tool changed, so this comparison cannot separate their effects.",
                  "模型和检索策略都换了，无法判断各自的影响。",
                )}
              </p>
            )}
          </div>
        </div>
      </Panel>
      <Panel
        title={tr("Changed tasks", "变化明细")}
        actions={
          <Action quiet onClick={() => inspect({ status: "all" })}>
            {tr("All tasks", "全部任务")}
            <ArrowRight size={14} />
          </Action>
        }
      >
        <div className="ev-pad ev-pm-changes">
          {!groups.length && (
            <p className="ev-muted">
              {diff.total
                ? tr(
                    "No task changed outcome or gained a false recommendation.",
                    "所有任务的结果都没变，也没有新增无解误荐。",
                  )
                : tr("No shared tasks to compare.", "没有可比较的共同任务。")}
            </p>
          )}
          {groups.map((g) => (
            <details key={g.label} className={s.change} open={g.tone === "warn"}>
              <summary>
                <Tag tone={g.tone}>
                  {g.label} {g.ids.length}
                </Tag>
              </summary>
              <div className="ev-pm-links">
                {g.ids.map((id) => (
                  <button
                    key={id}
                    onClick={() =>
                      inspect({
                        caseId: id,
                        status: "all",
                        armId: g.tone === "good" ? base.id : candidate.id,
                        turn: g.tone === "warn" ? diff.newSevereTurns[id] : undefined,
                      })
                    }
                  >
                    {cases.find((c) => c.id === id)?.title ?? id}{" "}
                    <ArrowUpRight size={13} aria-hidden />
                  </button>
                ))}
              </div>
            </details>
          ))}
        </div>
      </Panel>
      <Panel title={tr("Metrics", "分项指标")} className="ev-pm-metrics">
        <div className="ev-scroll">
          <table>
            <thead>
              <tr>
                <th>{tr("Metric", "指标")}</th>
                <th>{tr("Baseline", "基线组")}</th>
                <th>{tr("Candidate", "候选组")}</th>
                <th>{tr("Change", "变化")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{tr("Task pass rate", "任务通过率")}</td>
                <td>{a.total ? pct(a.passRate) : "—"}</td>
                <td>{b.total ? pct(b.passRate) : "—"}</td>
                <td>
                  <Difference value={incomplete ? null : diff.delta} />
                </td>
              </tr>
              {Object.entries(a.dimensions).map(([label, left]) => {
                const right = b.dimensions[label];
                return (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>
                      {pct(left.rate)}{" "}
                      <span>
                        ({left.hits}/{left.total})
                      </span>
                    </td>
                    <td>
                      {pct(right.rate)}{" "}
                      <span>
                        ({right.hits}/{right.total})
                      </span>
                    </td>
                    <td>
                      <Difference
                        value={
                          incomplete || left.rate == null || right.rate == null
                            ? null
                            : right.rate - left.rate
                        }
                      />
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td>{tr("P95 latency", "P95 延迟")}</td>
                <td>{time(a.p95)}</td>
                <td>{time(b.p95)}</td>
                <td>{!incomplete && a.p95 && b.p95 ? Math.round(b.p95 - a.p95) + " ms" : "—"}</td>
              </tr>
              <tr>
                <td>{tr("Cost per pass", "每次通过成本")}</td>
                <td>{usd(a.costPerSuccess)}</td>
                <td>{usd(b.costPerSuccess)}</td>
                <td>
                  {incomplete || a.costPerSuccess == null || b.costPerSuccess == null
                    ? "—"
                    : usd(b.costPerSuccess - a.costPerSuccess)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <details className={"ev-foot " + s.more}>
          <summary>{tr("How to read these numbers", "指标说明")}</summary>
          {tr(
            "pp = percentage points. The interval uses 2,000 paired bootstrap samples. Counts show correct turns out of eligible turns.",
            "按题配对抽样 2,000 次，估计置信区间。分项显示答对轮数 / 适用轮数。",
          )}
        </details>
      </Panel>
    </>
  );
}
