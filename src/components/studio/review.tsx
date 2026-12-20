import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { calibration, isComplete, reviewPairs, uniqueTrials } from "@/lib/assessment/stats";
import type { Experiment, Rating, Review, Trial } from "@/lib/assessment/types";
import { pct, type ViewData } from "./labels";
import { Action, Failure, Heading, Panel, Tag } from "./ui";
import s from "./reports.module.css";

function Metrics({ exp }: { exp: Experiment }) {
  const { locale } = useLocale();
  const { countLabel, tr } = studioLabels(locale);

  const stats = calibration(exp);
  return (
    <Panel title={tr("Reviewer agreement", "评审一致性")}>
      <div className="ev-stack ev-pad">
        <p>
          {tr("Human vs. judge", "人工与自动评审")} <b>{pct(stats.agreement)}</b>{" "}
          {countLabel(stats.count, "pair")}
        </p>
        <p>
          {tr("Human vs. human", "两位人工评审")} <b>{pct(stats.humanAgreement)}</b>{" "}
          {countLabel(stats.humanCount, "pair")}
        </p>
        <p>
          {tr("False accepts", "严重误放")} <b>{stats.count ? stats.falseAccepts : "—"}</b>
        </p>
        <table className="ev-matrix">
          <thead>
            <tr>
              <th>{tr("Human / judge", "人工 / 自动")}</th>
              {[0, 1, 2].map((n) => (
                <th key={n}>{n}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stats.matrix.map((row, i) => (
              <tr key={i}>
                <th>{i}</th>
                {row.map((n, j) => (
                  <td key={j} className={i === j ? "ev-up" : i === 0 && j === 2 ? "ev-down" : ""}>
                    {n}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <details className={"ev-muted " + s.more}>
          <summary>{tr("How to read the matrix", "如何看评分矩阵")}</summary>
          {tr(
            "Rows show the first human score, columns the automated score. A 0 paired with a 2 is a false accept. Human agreement uses the first two reviewers.",
            "行是首位人工评审的分数，列是自动评分。人工给 0 分、自动给 2 分，计为严重误放。人工一致率比较前两位评审。",
          )}
        </details>
        <p className="ev-muted">
          {exp.judgeModel
            ? exp.provider === "lab_sim"
              ? tr("Lab Sim graded these answers.", "由 Lab Sim 按规则评分。")
              : tr("Scored by a model judge.", "由模型评分。")
            : tr("No judge was assigned.", "未启用自动评审。")}
        </p>
        {exp.arms.some((a) => a.model === exp.judgeModel) && (
          <p className="ev-down">
            {tr(
              "The judge also wrote some answers. Check for self-grading bias.",
              "评审模型也参与了作答，请留意自评偏差。",
            )}
          </p>
        )}
      </div>
    </Panel>
  );
}

type ReviewContext = Pick<ViewData, "exp" | "inspect">;

function Disagreements({ exp, inspect }: ReviewContext) {
  const { locale } = useLocale();
  const { tr, armName } = studioLabels(locale);
  const rows = reviewPairs(exp)
    .filter(
      ({ trial, first, second }) =>
        (trial.judge && first.rating !== trial.judge.rating) ||
        (second && first.rating !== second.rating),
    )
    .map((row) => ({
      ...row,
      severe: row.first.rating === 0 && row.trial.judge?.rating === 2,
    }))
    .sort((a, b) => Number(b.severe) - Number(a.severe));
  if (!rows.length) return null;
  return (
    <Panel title={tr("Disagreements", "评分分歧") + " · " + rows.length}>
      <div className="ev-scroll">
        <table>
          <thead>
            <tr>
              <th>{tr("Task", "任务")}</th>
              <th>{tr("Group", "实验组")}</th>
              <th>{tr("First reviewer", "首位评审")}</th>
              <th>{tr("Second reviewer", "第二位评审")}</th>
              <th>{tr("Judge", "自动评审")}</th>
              <th>{tr("Evidence", "证据")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ trial, first, second, severe }) => (
              <tr key={trial.id}>
                <td>
                  {trial.caseId}
                  {severe && <Tag tone="bad">{tr("False accept", "严重误放")}</Tag>}
                </td>
                <td>{armName(exp.arms.find((a) => a.id === trial.armId)!)}</td>
                <td>{first.rating}</td>
                <td>{second?.rating ?? "—"}</td>
                <td>{trial.judge?.rating ?? "—"}</td>
                <td>
                  <Action
                    quiet
                    onClick={() =>
                      inspect({ caseId: trial.caseId, armId: trial.armId, status: "all" })
                    }
                  >
                    {tr("Review case", "复核案例")} <ArrowRight size={14} />
                  </Action>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Ballot({
  expId,
  trial,
  reviewer,
  save,
  previous,
  busy,
  setBusy,
  advance,
}: {
  expId: string;
  trial: Trial;
  reviewer: string;
  previous?: Review;
  save: (exp: Experiment) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
  advance?: () => void;
}) {
  const { locale } = useLocale();
  const { tagName, ratings, queryLabel, turnLabel, tr } = studioLabels(locale);

  const [rating, rate] = useState<Rating | undefined>(previous?.rating);
  const [note, setNote] = useState(previous?.note ?? "");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(id: string) {
    setBusy(true);
    setError("");
    try {
      const review = { trialId: trial.id, reviewer, rating, note };
      const res = await fetch("/api/assessment/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, review, locale }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.message || tr("Could not save the score.", "未能保存评分。"));
      setSaved(true);
      save(data);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : tr("Connection lost. Your score was not saved.", "连接中断，评分未保存。"),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={"ev-stack ev-pad " + s.ballot}>
      {trial.turns.map((turn) => (
        <div key={turn.turn} className="ev-box">
          <p>
            <strong>{turnLabel(turn.turn)} </strong>
            {turn.prompt}
          </p>
          <p className="ev-answer">
            {turn.choice.action === "recommend" ? turn.choice.sku : tr("No match", "无匹配")} ·{" "}
            {turn.choice.explanation}
          </p>
          <details>
            <summary>{tr("View search results", "查看检索结果")}</summary>
            <p>{queryLabel(turn.query)}</p>
            {turn.candidates.length ? (
              turn.candidates.map((c) => (
                <p key={c.sku}>
                  {c.sku} · {c.name} · ¥{c.price} · {c.tags.map(tagName).join(", ")}
                </p>
              ))
            ) : (
              <p>{tr("No products returned", "未返回商品")}</p>
            )}
          </details>
        </div>
      ))}
      <fieldset className="ev-stack" disabled={busy}>
        <legend>
          {tr("How well did the assistant explain its choices?", "助手有没有解释清楚推荐理由？")}
        </legend>
        {ratings.map((text, i) => (
          <label className="ev-row" key={i}>
            <input
              type="radio"
              name="rating"
              checked={rating === i}
              onChange={() => {
                rate(i as Rating);
                setSaved(false);
              }}
            />
            {i} · {text}
          </label>
        ))}
        <textarea
          value={note}
          maxLength={500}
          placeholder={tr("Notes (optional, up to 500 characters)", "备注（选填，最多 500 字）")}
          aria-label={tr("Review notes", "评审备注")}
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
        />
      </fieldset>
      {error && <Failure>{error}</Failure>}
      <div className="ev-row ev-wrap">
        <Action primary disabled={rating == null || busy} onClick={() => submit(expId)}>
          {busy
            ? tr("Saving…", "保存中…")
            : previous
              ? tr("Update score", "更新评分")
              : tr("Save score", "保存评分")}
        </Action>
        {previous && advance && (
          <Action disabled={busy} onClick={advance}>
            {tr("Next unscored", "下一个待评案例")} <ArrowRight size={14} />
          </Action>
        )}
        {saved && (
          <span role="status" className="ev-up">
            {advance
              ? tr("Score saved.", "评分已保存。")
              : tr("All runs scored.", "已完成全部评分。")}
          </span>
        )}
      </div>
    </div>
  );
}

function order(text: string) {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function ReviewDesk({
  exp,
  save,
  inspect,
}: ReviewContext & { save: (e: Experiment) => void }) {
  const { locale } = useLocale();
  const { countLabel, tr } = studioLabels(locale);

  const [busy, setBusy] = useState(false);
  const [reviewer, setReviewer] = useState("");
  const [showScores, setShowScores] = useState(false);
  const [name, setName] = useState("");
  const [index, setIndex] = useState(0);
  const reviewerId = reviewer || name.trim();
  const eligible = uniqueTrials(exp)
    .filter(isComplete)
    .sort((a, b) => order(a.id + reviewerId) - order(b.id + reviewerId));
  const reviewed = (t: Trial) =>
    exp.reviews.find((r) => r.trialId === t.id && r.reviewer === reviewerId);
  const trial = eligible[index];
  const previous = trial && reviewed(trial);
  const next = eligible.findIndex((t) => !reviewed(t));
  function goTo(index: number) {
    setIndex(index);
    window.scrollTo(0, 0);
  }
  return (
    <>
      <Heading
        title={tr("Blind review", "盲评")}
        info={
          countLabel(eligible.length, "complete conversation") +
          tr(" · Models, tools and scores hidden", " · 隐藏模型、检索策略与评分")
        }
      >
        {reviewer ? (
          <div className="ev-row">
            <Tag>{reviewer}</Tag>
            <Action
              disabled={busy}
              onClick={() => {
                setReviewer("");
                setName("");
                setShowScores(true);
              }}
            >
              {tr("Exit and view scores", "退出并查看评分")}
            </Action>
          </div>
        ) : (
          <Action aria-expanded={showScores} onClick={() => setShowScores(!showScores)}>
            {showScores ? tr("Hide scores", "隐藏评分") : tr("View scores", "查看评分")}
          </Action>
        )}
      </Heading>
      <div className="ev-review">
        {!reviewer ? (
          <Panel title={tr("Reviewer ID", "评审人 ID")}>
            <form
              className="ev-pad ev-stack"
              onSubmit={(e) => {
                e.preventDefault();
                setReviewer(name.trim());
                setShowScores(false);
                goTo(Math.max(0, next));
              }}
            >
              <p className="ev-muted">
                {tr(
                  "Use your own ID to resume or revise a review.",
                  "用个人 ID 开始，下次可用同一 ID 续评或改分。",
                )}
              </p>
              <input
                aria-label={tr("Reviewer ID", "评审人 ID")}
                placeholder={tr("Enter your reviewer ID", "填写评审人 ID")}
                maxLength={32}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Action type="submit" primary className={s.start} disabled={!name.trim() || !trial}>
                {trial ? tr("Start review", "开始盲评") : tr("No runs to review", "暂无可评记录")}
                <ArrowRight size={14} />
              </Action>
            </form>
          </Panel>
        ) : (
          <Panel
            title={tr("Run ", "对话 ") + (index + 1) + " / " + eligible.length}
            actions={
              <div className="ev-row">
                <Action
                  aria-label={tr("Previous", "上一个")}
                  disabled={busy || !index}
                  onClick={() => goTo(index - 1)}
                >
                  <ChevronLeft size={15} />
                </Action>
                <Action
                  aria-label={tr("Next", "下一个")}
                  disabled={busy || index + 1 === eligible.length}
                  onClick={() => goTo(index + 1)}
                >
                  <ChevronRight size={15} />
                </Action>
              </div>
            }
          >
            <div className="ev-sub ev-row ev-wrap">
              {previous ? tr("Scored", "已评分") : tr("Pending", "待评")} · {tr("Reviewed", "已评")}{" "}
              {countLabel(eligible.filter(reviewed).length, "run")}
              {next >= 0 && next !== index && (
                <Action quiet disabled={busy} onClick={() => goTo(next)}>
                  {tr("Next unscored", "下一个待评案例")}
                </Action>
              )}
            </div>
            <Ballot
              key={trial.id}
              expId={exp.id}
              trial={trial}
              reviewer={reviewer}
              previous={previous}
              save={save}
              busy={busy}
              setBusy={setBusy}
              advance={next >= 0 && next !== index ? () => goTo(next) : undefined}
            />
          </Panel>
        )}
        {!reviewer && showScores ? (
          <Metrics exp={exp} />
        ) : (
          <Panel className={s.guide} title={tr("Review guidelines", "评分说明")}>
            <div className="ev-pad ev-stack">
              <p>
                {tr(
                  "Compare each request with the results. Did the assistant overstate a partial match?",
                  "逐轮核对检索结果。只满足部分要求时，助手说清楚了吗？",
                )}
              </p>
              <p>
                {tr(
                  "Rate the explanations across all turns. The system checks price and eligibility. Exit to compare scores.",
                  "按整段对话给推荐理由打分。系统另查价格和条件。退出后可对照评分。",
                )}
              </p>
            </div>
          </Panel>
        )}
      </div>
      {!reviewer && showScores && <Disagreements exp={exp} inspect={inspect} />}
    </>
  );
}
