import { useState } from "react";
import { ArrowLeftRight, ArrowRight, Search } from "lucide-react";
import { compare, changeLabels, summarize } from "@/lib/assessment/stats";
import { getProviderLabel } from "@/lib/ai/catalog";
import type { EvalCase, ExperimentSummary, Experiment } from "@/lib/assessment/types";
import { armName, date, pct, pp, queryLabel, splits, time, usd, type ViewData } from "./labels";
import { Action, Heading, Panel, Pick, Popup, Tag } from "./ui";

export function History({
  history,
  exp,
  open,
}: {
  history: ExperimentSummary[];
  exp: Experiment;
  open: (id: string) => void;
}) {
  const [q, search] = useState("");
  const visible = history.filter((e) =>
    [e.name, e.id, ...e.arms.map(armName)].join(" ").toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <>
      <Heading title="实验记录" info="打开一条记录，即可在同一批题目上比较实验组或继续盲评。">
        <label className="ev-search">
          <Search size={15} />
          <input
            type="search"
            aria-label="搜索实验"
            placeholder="搜索名称、模型或 ID"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </Heading>
      <Panel title={visible.length + " 个实验"}>
        <div className="ev-scroll">
          <table>
            <thead>
              <tr>
                <th>实验名称</th>
                <th>来源</th>
                <th>数据分区</th>
                <th>题目 × 实验组</th>
                <th>创建时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <tr key={e.id}>
                  <td>
                    <button className="ev-link" onClick={() => open(e.id)}>
                      {e.name}
                    </button>
                    {exp.id === e.id && <Tag tone="good">当前</Tag>}
                    <small>{e.id}</small>
                  </td>
                  <td>{e.provider === "lab_sim" ? "本地模拟" : getProviderLabel(e.provider)}</td>
                  <td>{splits[e.split]}</td>
                  <td>
                    {e.caseIds.length} × {e.arms.length}
                  </td>
                  <td>{date(e.createdAt)}</td>
                  <td>
                    <Action onClick={() => open(e.id)}>
                      打开
                      <ArrowRight size={14} />
                    </Action>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && <div className="ev-pad">没有匹配的记录。</div>}
      </Panel>
    </>
  );
}

export function Dataset({
  cases,
  create,
}: {
  cases: EvalCase[];
  create: (task: EvalCase) => void;
}) {
  const [split, setSplit] = useState("dev");
  const [change, setChange] = useState("");
  const [task, setTask] = useState<EvalCase>();
  const part = cases.filter((c) => c.split === split);
  const visible = part.filter((c) => !change || c.change === change);
  return (
    <>
      <Heading
        title="多轮商品推荐"
        info={`${cases.length} 道题 · 每题 4 轮 · 所有轮次通过才算会话成功`}
      >
        <div className="ev-row">
          <Pick
            aria-label="切换数据分区"
            value={split}
            onPick={(v) => {
              setSplit(v);
              setChange("");
            }}
          >
            {Object.entries(splits).map(([k, v]) => (
              <option key={k} value={k}>
                {v} · {cases.filter((c) => c.split === k).length} 题
              </option>
            ))}
          </Pick>
          <Pick aria-label="筛选约束变化" value={change} onPick={setChange}>
            <option value="">全部类型</option>
            {[...new Set(part.map((c) => c.change))].map((k) => (
              <option key={k} value={k}>
                {changeLabels[k]}
              </option>
            ))}
          </Pick>
        </div>
      </Heading>
      <Panel title={"题目列表 · " + visible.length}>
        {split === "holdout" && (
          <p className="ev-sub">
            仅用于内部复测。查看题目或据此调整方案后，请另选独立样本验证泛化效果。
          </p>
        )}
        <div className="ev-scroll">
          <table>
            <thead>
              <tr>
                <th>题目 ID</th>
                <th>场景</th>
                <th>约束变化</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((c) => (
                <tr key={c.id}>
                  <td>
                    <code>{c.id}</code>
                  </td>
                  <td>
                    <button className="ev-link" onClick={() => setTask(c)}>
                      {c.title}
                    </button>
                  </td>
                  <td>
                    <Tag>{changeLabels[c.change]}</Tag>
                  </td>
                  <td>
                    <Action quiet onClick={() => setTask(c)}>
                      题目详情
                      <ArrowRight size={14} />
                    </Action>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {task && (
        <Popup title={task.title} close={() => setTask(undefined)}>
          <p className="ev-muted">
            {task.id} · {splits[task.split]} · {changeLabels[task.change]}
          </p>
          {task.turns.map(({ prompt, target }, i) => (
            <div className="ev-box" key={i}>
              <b>第 {i + 1} 轮</b>
              <p>{prompt}</p>
              <p className="ev-muted">目标约束　{queryLabel(target)}</p>
            </div>
          ))}
          <Action
            primary
            onClick={() => {
              create(task);
              setTask(undefined);
            }}
          >
            用这道题新建实验
          </Action>
        </Popup>
      )}
    </>
  );
}

export function Compare({ exp, pair, setPair, inspect, cases }: ViewData & { cases: EvalCase[] }) {
  const { base, candidate } = pair;
  if (!base)
    return (
      <Panel title="需要两个实验组">
        <p className="ev-pad">当前实验只有一组。请新建实验，选择两个模型或两种工具版本。</p>
        <a className="ev-btn ev-quiet" href="#history">
          切换实验
          <ArrowRight size={14} />
        </a>
      </Panel>
    );
  const diff = compare(exp, base.id, candidate.id);
  const a = summarize(exp, base.id);
  const b = summarize(exp, candidate.id);
  const groups = [
    { label: "修复", ids: diff.fixed, tone: "good" },
    { label: "退化", ids: diff.regressed, tone: "bad" },
    { label: "新增无解误荐", ids: diff.newSevere, tone: "warn" },
  ] as const;
  return (
    <>
      <Heading
        title="同题配对比较"
        info={exp.name + " · " + splits[exp.split] + " · " + diff.total + " 对会话"}
      >
        <a className="ev-btn" href="#history">
          切换实验
        </a>
      </Heading>
      <div className="ev-pair">
        <label>
          基线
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
          aria-label="交换基线和候选"
          onClick={() => setPair({ base: candidate, candidate: base })}
        >
          <ArrowLeftRight size={16} />
        </Action>
        <label>
          候选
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
      <Panel className="ev-verdict">
        <div>
          <span className="ev-muted">会话通过率变化</span>
          <b>{pp(diff.delta)}</b>
          {diff.total <= 1 || diff.interval[0] === diff.interval[1] ? (
            "样本或差异不足，区间不可解释"
          ) : (
            <>
              95% 区间　{pp(diff.interval[0])} 至 {pp(diff.interval[1])}
            </>
          )}
        </div>
        <div>
          <h2>{diff.decision}</h2>
          {diff.reason}
          {base.strategy !== candidate.strategy && base.model !== candidate.model && (
            <p>模型与工具同时变化，无法单独归因。</p>
          )}
          <p className="ev-muted">
            均通过 {diff.bothPass}　均失败 {diff.bothFail}　修复 {diff.fixed.length}　退化{" "}
            {diff.regressed.length}
          </p>
        </div>
      </Panel>
      <Panel
        title="变化案例"
        actions={
          <Action quiet onClick={() => inspect({ all: true })}>
            所有案例
            <ArrowRight size={14} />
          </Action>
        }
      >
        <div className="ev-pad ev-stack">
          {groups.map((g) => (
            <div key={g.label} className="ev-row ev-wrap">
              <Tag tone={g.tone}>
                {g.label} {g.ids.length}
              </Tag>
              {g.ids.map((id) => (
                <button
                  className="ev-link"
                  key={id}
                  onClick={() =>
                    inspect({
                      caseId: id,
                      all: true,
                      armId: g.tone === "good" ? base.id : candidate.id,
                    })
                  }
                >
                  {cases.find((c) => c.id === id)?.title ?? id} ↗
                </button>
              ))}
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="分项表现">
        <div className="ev-scroll">
          <table>
            <thead>
              <tr>
                <th>评测指标</th>
                <th>基线</th>
                <th>候选</th>
                <th>变化</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>会话通过率</td>
                <td>{pct(a.passRate)}</td>
                <td>{pct(b.passRate)}</td>
                <td>{pp(diff.delta)}</td>
              </tr>
              {Object.entries(a.dimensions).map(([label, left]) => {
                const right = b.dimensions[label];
                return (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>
                      {pct(left.rate)}　({left.hits}/{left.total})
                    </td>
                    <td>
                      {pct(right.rate)}　({right.hits}/{right.total})
                    </td>
                    <td>
                      {left.rate == null || right.rate == null ? "—" : pp(right.rate - left.rate)}
                    </td>
                  </tr>
                );
              })}
              <tr>
                <td>P95 耗时</td>
                <td>{time(a.p95)}</td>
                <td>{time(b.p95)}</td>
                <td>{a.p95 && b.p95 ? Math.round(b.p95 - a.p95) + " ms" : "—"}</td>
              </tr>
              <tr>
                <td>每次成功成本</td>
                <td>{usd(a.costPerSuccess)}</td>
                <td>{usd(b.costPerSuccess)}</td>
                <td>
                  {a.costPerSuccess == null || b.costPerSuccess == null
                    ? "—"
                    : usd(b.costPerSuccess - a.costPerSuccess)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="ev-foot">
          pp 表示百分点。按整道题配对重采样 2,000 次估计区间。分项括号中为命中数 / 适用轮数。
        </p>
      </Panel>
    </>
  );
}
