import { useState } from "react";
import { Check, ChevronDown, ListFilter, X } from "lucide-react";
import { categoryLabels } from "@/lib/assessment/catalog";
import { issueLabels } from "@/lib/assessment/stats";
import type { EvalCase, Experiment, Trace, Trial } from "@/lib/assessment/types";
import { armName, primaryIssue, queryLabel, tagName, time, usd, type CaseFilter } from "./labels";
import { Action, Failure, Heading, Panel, Pick, Tag } from "./ui";

function Turn({ trace, initial }: { trace: Trace; initial: boolean }) {
  const { grade, prompt, target, query, candidates, choice } = trace;
  return (
    <details className="ev-turn" open={initial}>
      <summary>
        <span className="ev-row ev-wrap">
          <strong>第 {trace.turn} 轮</strong>
          {grade.pass ? (
            <Tag tone="good">通过</Tag>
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
        <dt>目标约束</dt>
        <dd>{queryLabel(target)}</dd>
        <dt>工具参数</dt>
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
                    · <mark>遗漏{tagName(tag)}</mark>
                  </span>
                ))}
            </>
          ) : (
            "未取得有效参数"
          )}
        </dd>
        <dt>返回证据</dt>
        <dd>
          {candidates.length
            ? candidates.map((c) => (
                <div key={c.sku}>
                  <code>{c.sku}</code> {c.name} · ¥{c.price} · {c.tags.map(tagName).join("、")}
                </div>
              ))
            : query.category
              ? "无候选商品"
              : "未执行检索"}
        </dd>
        <dt>可接受结果</dt>
        <dd>{grade.expectedSkus.join(" / ") || "应说明无匹配商品"}</dd>
        <dt>实际回答</dt>
        <dd>
          <b>
            {!choice.explanation
              ? "未取得有效回答"
              : choice.action === "no_match"
                ? "无匹配商品"
                : choice.sku}
          </b>
          　{choice.explanation}
        </dd>
        <dt>评分理由</dt>
        <dd className={grade.pass ? "ev-up" : "ev-down"}>{grade.reason}</dd>
        <dt>耗时与用量</dt>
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
  const focusTurn = trial.turns.find((t) => !t.grade.pass) ?? trial.turns[0];
  const siblings = exp.trials.filter((t) => t.caseId === trial.caseId);
  return (
    <Panel
      title={task?.title ?? trial.caseId}
      actions={<Tag tone={trial.pass ? "good" : "bad"}>{trial.pass ? "通过" : "失败"}</Tag>}
    >
      <div className="ev-sub ev-stack">
        <div className="ev-mobile-choice">
          <Pick aria-label="切换当前题目的实验组" value={trial.id} onPick={choose}>
            {siblings.map((t) => (
              <option key={t.id} value={t.id}>
                {armName(exp.arms.find((a) => a.id === t.armId)!)} · {t.pass ? "通过" : "失败"}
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
        {trial.caseId} · {time(trial.latencyMs)} · {trial.tokens ?? "—"} tokens
        {trial.costUsd != null && " · " + usd(trial.costUsd)}
        {trial.error && <Failure>{trial.error}</Failure>}
        {trial.judge && (
          <p>
            解释质量 {trial.judge.rating} / 2　{trial.judge.reason}
          </p>
        )}
        {trial.judgeError && <p>解释评分失败　{trial.judgeError}</p>}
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
  const [arm, setArm] = useState(filter.armId ?? "");
  const [status, setStatus] = useState(filter.all ? "" : "failed");
  const [issue, setIssue] = useState<string>(filter.issue ?? "");
  const [caseId, setCase] = useState(filter.caseId ?? "");
  const [trialId, select] = useState("");
  const [filtering, setFiltering] = useState(false);
  const list = exp.trials.filter(
    (t) =>
      (!arm || t.armId === arm) &&
      (!status || (t.pass ? "passed" : "failed") === status) &&
      (!caseId || t.caseId === caseId) &&
      (!issue || primaryIssue(t) === issue),
  );
  const trial = list.find((t) => t.id === trialId) ?? list[0];
  const title = (id: string) => cases.find((c) => c.id === id)?.title ?? id;
  function choose(id: string) {
    setArm("");
    setStatus("");
    setIssue("");
    select(id);
  }
  return (
    <>
      <Heading title="案例诊断" info={exp.name + " · 当前匹配 " + list.length + " 条会话"}>
        <div className="ev-row">
          <Action
            className="ev-mobile-filter"
            aria-expanded={filtering}
            aria-controls="case-filters"
            onClick={() => setFiltering(!filtering)}
          >
            <ListFilter size={14} />
            筛选
          </Action>
          <a href="#compare" className="ev-btn">
            返回配对比较
          </a>
        </div>
      </Heading>
      <div id="case-filters" className={"ev-row ev-wrap" + (filtering ? "" : " ev-hide-filters")}>
        <Pick aria-label="筛选实验组" value={arm} onPick={setArm}>
          <option value="">全部实验组</option>
          {exp.arms.map((a) => (
            <option key={a.id} value={a.id}>
              {armName(a)}
            </option>
          ))}
        </Pick>
        <Pick
          aria-label="筛选通过状态"
          value={status}
          onPick={(v) => {
            setStatus(v);
            setIssue("");
          }}
        >
          <option value="">全部状态</option>
          <option value="failed">仅失败</option>
          <option value="passed">仅通过</option>
        </Pick>
        <Pick
          aria-label="按首次失败主因筛选"
          value={issue}
          onPick={(v) => {
            setIssue(v);
            if (v) setStatus("failed");
          }}
        >
          <option value="">全部首要原因</option>
          {Object.entries(issueLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Pick>
        <Pick aria-label="筛选题目" value={caseId} onPick={setCase}>
          <option value="">全部题目</option>
          {exp.caseIds.map((k) => (
            <option key={k} value={k}>
              {title(k)}
            </option>
          ))}
        </Pick>
        <Action
          quiet
          onClick={() => {
            choose("");
            setCase("");
          }}
        >
          重置筛选
        </Action>
      </div>
      {trial ? (
        <div className={list.length > 1 ? "ev-detail" : "ev-inspect"}>
          {list.length > 1 && (
            <div className="ev-list">
              {list.map((t) => {
                const reason = primaryIssue(t);
                return (
                  <button key={t.id} onClick={() => select(t.id)} aria-pressed={trial.id === t.id}>
                    <b>{title(t.caseId)}</b>
                    <span>{armName(exp.arms.find((a) => a.id === t.armId)!)}</span>
                    <Tag tone={t.pass ? "good" : "bad"}>
                      {reason ? issueLabels[reason] : t.pass ? "通过" : "失败"}
                    </Tag>
                  </button>
                );
              })}
            </div>
          )}
          <Details
            trial={trial}
            task={cases.find((c) => c.id === trial.caseId)}
            exp={exp}
            choose={choose}
          />
        </div>
      ) : (
        <Panel>
          <div className="ev-pad">
            没有符合条件的会话。
            <Action
              quiet
              onClick={() => {
                choose("");
                setCase("");
              }}
            >
              查看全部会话
            </Action>
          </div>
        </Panel>
      )}
    </>
  );
}
