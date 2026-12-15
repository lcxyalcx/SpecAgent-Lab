import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import { useState } from "react";
import { Check, ChevronDown, ListFilter, X } from "lucide-react";
import { catalog } from "@/lib/assessment/catalog";

import type { Change, EvalCase, Experiment, Trace, Trial } from "@/lib/assessment/types";
import { primaryIssue, time, usd, type CaseFilter } from "./labels";
import { Action, Failure, Heading, Panel, Pick, Tag } from "./ui";
import "./diagnosis.css";

const productNames = new Map(catalog.map(({ sku, name }) => [sku, name]));

function Turn({ trace, initial }: { trace: Trace; initial: boolean }) {
  const { locale } = useLocale();
  const { categoryLabels, tagName, issueLabels, queryLabel, turnLabel, tr } = studioLabels(locale);

  const { grade, prompt, target, query, candidates, choice } = trace;
  return (
    <details className="ev-turn" open={initial}>
      <summary>
        <span className="ev-row ev-wrap">
          <strong>{turnLabel(trace.turn)}</strong>
          {grade.pass ? (
            <Tag tone="good">{tr("Passed", "通过")}</Tag>
          ) : (
            grade.issues.map((i) => (
              <Tag key={i} tone="bad">
                {issueLabels[i]}
              </Tag>
            ))
          )}
        </span>
        <span className="ev-prompt">{prompt}</span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <dl>
        <dt>{tr("Requirements", "实际要求")}</dt>
        <dd>{queryLabel(target)}</dd>
        <dt>{tr("Query", "检索条件")}</dt>
        <dd>
          {query.category ? (
            <>
              {query.category !== target.category ? (
                <mark>{categoryLabels[query.category]}</mark>
              ) : (
                categoryLabels[query.category]
              )}
              {" · "}
              {query.maxPrice !== target.maxPrice ? (
                <mark>≤ ¥{query.maxPrice}</mark>
              ) : (
                "≤ ¥" + query.maxPrice
              )}
              {query.tags.map((tag) => (
                <span key={tag}>
                  {" "}
                  · {target.tags.includes(tag) ? tagName(tag) : <mark>{tagName(tag)}</mark>}
                </span>
              ))}
              {target.tags
                .filter((tag) => !query.tags.includes(tag))
                .map((tag) => (
                  <span key={tag}>
                    {" "}
                    ·{" "}
                    <mark>
                      {tr("Missing", "缺少")} {tagName(tag)}
                    </mark>
                  </span>
                ))}
            </>
          ) : (
            tr("Invalid query", "检索参数无效")
          )}
        </dd>
        <dt>{tr("Retrieved", "检索结果")}</dt>
        <dd>
          {candidates.length
            ? candidates.map((c) => (
                <div key={c.sku}>
                  {c.name} · ¥{c.price} · {c.tags.map(tagName).join(", ")} <code>{c.sku}</code>
                </div>
              ))
            : query.category
              ? tr("No products found", "未找到商品")
              : tr("No search performed", "未执行检索")}
        </dd>
        <dt>{tr("Valid choices", "合格商品")}</dt>
        <dd>
          {grade.expectedSkus.length
            ? grade.expectedSkus.map((sku) => (
                <div key={sku}>
                  {productNames.get(sku)} <code>{sku}</code>
                </div>
              ))
            : tr("No product meets all requirements", "没有满足全部要求的商品")}
        </dd>
        <dt>{tr("Answer", "回答")}</dt>
        <dd>
          {choice.explanation && choice.action === "no_match" && (
            <b>{tr("No match ·", "无匹配 ·")} </b>
          )}
          {choice.explanation && choice.sku && <code>{choice.sku} </code>}
          {choice.explanation || tr("No valid response", "没有有效回答")}
        </dd>
        <dt>{tr("Verdict", "判定依据")}</dt>
        <dd className={grade.pass ? "ev-up" : "ev-down"}>{grade.reason}</dd>
        <dt>{tr("Usage", "用量")}</dt>
        <dd>
          {time(trace.latencyMs)} · {trace.tokens ?? "—"} tokens
        </dd>
      </dl>
    </details>
  );
}

function Details({
  trial,
  exp,
  task,
  choose,
}: {
  trial: Trial;
  exp: Experiment;
  task?: EvalCase;
  choose: (id: string) => void;
}) {
  const { locale } = useLocale();
  const { changeLabels, armName, tr } = studioLabels(locale);

  const focusTurn = trial.turns.find((t) => !t.grade.pass) ?? trial.turns[0];
  const siblings = exp.trials.filter((t) => t.caseId === trial.caseId);
  return (
    <Panel
      title={task?.title ?? trial.caseId}
      actions={
        <Tag tone={trial.pass ? "good" : "bad"}>
          {trial.pass ? tr("Passed", "通过") : tr("Failed", "失败")}
        </Tag>
      }
    >
      <div className="ev-sub ev-stack">
        <div className="ev-mobile-choice">
          <Pick
            aria-label={tr("Select a run for this task", "选择本题的运行记录")}
            value={trial.id}
            onPick={choose}
          >
            {siblings.map((t) => (
              <option key={t.id} value={t.id}>
                {armName(exp.arms.find((a) => a.id === t.armId)!)} ·{" "}
                {t.pass ? tr("Passed", "通过") : tr("Failed", "失败")}
              </option>
            ))}
          </Pick>
        </div>
        <div className="ev-row ev-wrap ev-trial-options">
          {siblings.map((t) => (
            <Action key={t.id} aria-pressed={t.id === trial.id} onClick={() => choose(t.id)}>
              {t.pass ? <Check size={14} className="ev-up" /> : <X size={14} className="ev-down" />}
              {armName(exp.arms.find((a) => a.id === t.armId)!)}
            </Action>
          ))}
        </div>
        {task && changeLabels[task.change] + " · "}
        {trial.caseId} · {time(trial.latencyMs)} · {trial.tokens ?? "—"} tokens
        {trial.costUsd != null && " · " + usd(trial.costUsd)}
        {trial.error && <Failure>{trial.error}</Failure>}
        {trial.judge && (
          <p>
            {tr("Explanation", "解释质量")} {trial.judge.rating} / 2 {trial.judge.reason}
          </p>
        )}
        {trial.judgeError && (
          <p>
            {tr("Review failed ·", "评审失败 ·")} {trial.judgeError}
          </p>
        )}
      </div>
      {trial.turns.map((trace) => (
        <Turn key={trial.id + ":" + trace.turn} trace={trace} initial={trace === focusTurn} />
      ))}
    </Panel>
  );
}

export function Diagnosis({
  exp,
  cases,
  filter,
}: {
  exp: Experiment;
  cases: EvalCase[];
  filter: CaseFilter;
}) {
  const { locale } = useLocale();
  const { changeLabels, issueLabels, armName, countLabel, tr } = studioLabels(locale);

  const tasks = new Map(cases.map((task) => [task.id, task]));
  const [change, setChange] = useState<Change | "">(filter.change ?? "");
  const [arm, setArm] = useState(filter.armId ?? "");
  const shortTypes: Record<Change, string> = {
    add: tr("Add", "新增"),
    replace: tr("Replace", "替换"),
    remove: tr("Drop", "撤回"),
    no_match: tr("No match", "无匹配"),
    partial: tr("Partial", "部分匹配"),
  };
  const taskTypes = ["", ...(Object.keys(changeLabels) as Change[])] as const;
  const [status, setStatus] = useState(filter.all ? "" : "failed");
  const [issue, setIssue] = useState<string>(filter.issue ?? "");
  const [caseId, setCase] = useState(filter.caseId ?? "");
  const [trialId, select] = useState("");
  const [filtering, setFiltering] = useState(false);
  const byArm = exp.trials.filter((t) => !arm || t.armId === arm);
  const byStatus = byArm.filter((t) => !status || t.pass === (status === "passed"));
  const byIssue = byStatus.filter((t) => !issue || primaryIssue(t) === issue);
  // Every number in this row counts conversations under the other active filters.
  const scoped = byIssue.filter((t) => !caseId || t.caseId === caseId);
  const byType = (key: Change | "") =>
    key ? scoped.filter((t) => tasks.get(t.caseId)?.change === key) : scoped;
  const list = byType(change);
  const groups = new Map<string, Trial[]>();
  for (const row of list) {
    const group = groups.get(row.caseId);
    if (group) group.push(row);
    else groups.set(row.caseId, [row]);
  }
  const trial = list.find((t) => t.id === trialId) ?? list[0];
  const title = (id: string) => tasks.get(id)?.title ?? id;
  const extraCount = [arm, caseId, issue].filter(Boolean).length;

  function pickCase(id: string) {
    setCase(id);
    if (!id) return;
    // Keep compatible filters, but never strand a newly selected task in an empty list.
    if (tasks.get(id)?.change !== change) setChange("");
    if (!byIssue.some((t) => t.caseId === id)) setIssue("");
    if (!byStatus.some((t) => t.caseId === id)) setStatus("");
    if (!byArm.some((t) => t.caseId === id)) setArm("");
  }

  function choose(id: string) {
    if (!list.some((row) => row.id === id)) {
      setArm("");
      setStatus("");
      setIssue("");
    }
    select(id);
  }

  function clear() {
    choose("");
    setCase("");
    setChange("");
  }

  return (
    <>
      <Heading
        title={tr("Case review", "案例诊断")}
        info={
          <>
            {exp.name} ·{" "}
            <span role="status">
              {countLabel(groups.size, "task")} · {countLabel(list.length, "run")}
            </span>
          </>
        }
      >
        {exp.arms.length > 1 && (
          <a href="#compare" className="ev-btn">
            {tr("Compare", "对比分析")}
          </a>
        )}
      </Heading>
      <div className="ev-dx-filters">
        <div
          className="ev-dx-types"
          role="group"
          aria-label={tr("Filter by task type", "按任务类型筛选")}
        >
          {taskTypes.map((key) => {
            const count = byType(key).length;
            const label = key ? changeLabels[key] : tr("All types", "全部类型");
            return (
              <button
                type="button"
                key={key}
                aria-pressed={key === change}
                aria-label={label + ", " + countLabel(count, "run")}
                disabled={!!key && !count && key !== change}
                onClick={() => setChange(key === change ? "" : key)}
              >
                {key ? shortTypes[key] : label}
                <span>{count}</span>
              </button>
            );
          })}
        </div>
        <div className="ev-row ev-dx-actions">
          <Pick
            aria-label={tr("Filter by outcome", "按结果筛选")}
            value={status}
            onPick={(v) => {
              setStatus(v);
              setIssue("");
            }}
          >
            <option value="">{tr("All outcomes", "全部结果")}</option>
            <option value="failed">{tr("Failed only", "只看失败")}</option>
            <option value="passed">{tr("Passed only", "只看通过")}</option>
          </Pick>
          <Action
            aria-label={tr("Filters", "筛选")}
            aria-expanded={filtering}
            aria-controls="case-filters"
            onClick={() => setFiltering(!filtering)}
          >
            <ListFilter size={14} />
            {tr("Filters", "筛选")}
            {extraCount > 0 && " " + extraCount}
          </Action>
          <Action quiet disabled={!extraCount && !change && !status} onClick={clear}>
            {tr("Reset", "重置")}
          </Action>
        </div>
      </div>
      <div id="case-filters" className="ev-dx-extra" hidden={!filtering}>
        <Pick aria-label={tr("Filter by group", "按组筛选")} value={arm} onPick={setArm}>
          <option value="">{tr("All groups", "全部组")}</option>
          {exp.arms.map((a) => (
            <option key={a.id} value={a.id}>
              {armName(a)}
            </option>
          ))}
        </Pick>
        <Pick
          aria-label={tr("Filter by first failure", "按首个失败原因筛选")}
          value={issue}
          onPick={(v) => {
            setIssue(v);
            if (v) setStatus("failed");
          }}
        >
          <option value="">{tr("All failure reasons", "全部失败原因")}</option>
          {Object.entries(issueLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Pick>
        <Pick aria-label={tr("Filter by task", "按题筛选")} value={caseId} onPick={pickCase}>
          <option value="">{tr("All tasks", "全部任务")}</option>
          {exp.caseIds.map((k) => (
            <option key={k} value={k}>
              {title(k)}
            </option>
          ))}
        </Pick>
      </div>
      {trial ? (
        <div className={groups.size > 1 ? "ev-detail" : "ev-inspect"}>
          {groups.size > 1 && (
            <div
              className="ev-list ev-dx-index"
              role="group"
              aria-label={tr("Browse runs by task", "按任务浏览运行记录")}
            >
              {[...groups].map(([id, rows]) => {
                const task = tasks.get(id);
                const failures = rows.filter((t) => !t.pass);
                const reasons = new Set(failures.map(primaryIssue));
                const reason = reasons.size === 1 && primaryIssue(failures[0]);
                return (
                  <button
                    key={id}
                    onClick={() => select(rows[0].id)}
                    aria-pressed={trial.caseId === id}
                  >
                    <b>{title(id)}</b>
                    <span>
                      {task && changeLabels[task.change] + " · "}
                      {countLabel(rows.length, "run")}
                    </span>
                    <Tag tone={failures.length ? "bad" : "good"}>
                      {failures.length === 0
                        ? tr("All passed", "全部通过")
                        : reason && failures.length === rows.length
                          ? issueLabels[reason]
                          : failures.length + tr(" failed", " 次失败")}
                    </Tag>
                  </button>
                );
              })}
            </div>
          )}
          <Details trial={trial} task={tasks.get(trial.caseId)} exp={exp} choose={choose} />
        </div>
      ) : (
        <Panel>
          <div className="ev-pad">
            {tr("No runs match these filters.", "未找到符合条件的运行记录。")}
            <Action quiet onClick={clear}>
              {tr("Show all runs", "查看所有记录")}
            </Action>
          </div>
        </Panel>
      )}
    </>
  );
}
