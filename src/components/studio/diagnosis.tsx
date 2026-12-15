import { useState } from "react";
import { Check, X } from "lucide-react";
import { issueLabels } from "@/lib/assessment/stats";
import type { EvalCase, Experiment, Trace, Trial } from "@/lib/assessment/types";
import { armName, primaryIssue, queryLabel, tagName, time, usd, type CaseFilter } from "./labels";
import { Action, Failure, Heading, Panel, Pick, Tag } from "./ui";

function Turn({ trace }: { trace: Trace }) {
  const { grade, prompt, target, query, candidates, choice } = trace;
  return (
    <div className="ev-turn">
      <div className="ev-row ev-wrap">
        <h3>第 {trace.turn} 轮</h3>
        {grade.pass ? (
          <Tag tone="good">通过</Tag>
        ) : (
          grade.issues.map((i) => (
            <Tag key={i} tone="bad">
              {issueLabels[i]}
            </Tag>
          ))
        )}
        <span className="ev-muted">
          {time(trace.latencyMs)} · {trace.tokens ?? "—"} tokens
        </span>
      </div>
      <p>{prompt}</p>
      <dl>
        <dt>目标约束</dt>
        <dd>{queryLabel(target)}</dd>
        <dt>工具参数</dt>
        <dd className={grade.issues.includes("wrong_query") ? "ev-down" : ""}>
          {query.category ? queryLabel(query) : "未取得有效参数"}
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
      </dl>
    </div>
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
  return (
    <Panel
      title={task?.title ?? trial.caseId}
      actions={<Tag tone={trial.pass ? "good" : "bad"}>{trial.pass ? "通过" : "失败"}</Tag>}
    >
      <div className="ev-sub ev-stack">
        <div className="ev-row ev-wrap">
          {exp.trials
            .filter((t) => t.caseId === trial.caseId)
            .map((t) => (
              <Action key={t.id} aria-pressed={t.id === trial.id} onClick={() => choose(t.id)}>
                {t.pass ? (
                  <Check size={14} className="ev-up" />
                ) : (
                  <X size={14} className="ev-down" />
                )}
                {armName(exp.arms.find((a) => a.id === t.armId)!)}
              </Action>
            ))}
        </div>
        {trial.caseId} · {time(trial.latencyMs)} · {trial.tokens ?? "—"} tokens ·{" "}
        {usd(trial.costUsd)}
        {trial.error && <Failure>{trial.error}</Failure>}
        {trial.judge && (
          <p>
            解释质量 {trial.judge.rating} / 2　{trial.judge.reason}
          </p>
        )}
        {trial.judgeError && <p>解释评分失败　{trial.judgeError}</p>}
      </div>
      {trial.turns.map((trace) => (
        <Turn key={trace.turn} trace={trace} />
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
        <a href="#compare" className="ev-btn">
          返回配对比较
        </a>
      </Heading>
      <div className="ev-row ev-wrap">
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
        <div className="ev-detail">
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
