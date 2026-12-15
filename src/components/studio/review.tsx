import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { calibration } from "@/lib/assessment/stats";
import type { Experiment, Rating, Review, Trial } from "@/lib/assessment/types";
import { pct, queryLabel, ratings, tagName } from "./labels";
import { Action, Failure, Heading, Panel, Tag } from "./ui";

function Metrics({ exp }: { exp: Experiment }) {
  const stats = calibration(exp);
  return (
    <Panel title="评分一致性">
      <div className="ev-stack ev-pad">
        <p>
          人与评委一致率　<b>{pct(stats.agreement)}</b>　{stats.count} 对
        </p>
        <p>
          双人一致率　<b>{pct(stats.humanAgreement)}</b>　{stats.humanCount} 对
        </p>
        <p>
          评委误放　<b>{stats.falseAccepts}</b> 条
        </p>
        <table className="ev-matrix">
          <thead>
            <tr>
              <th>人工 ＼ 评委</th>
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
        <p className="ev-muted">
          每条会话取首位评审与评委对比。双人一致率使用前两位不同评审的打分。人工 0 分、评委 2
          分计为误放。
        </p>
        <p className="ev-muted">
          {exp.judgeModel
            ? exp.provider === "lab_sim"
              ? "当前评委由本地规则模拟。"
              : "当前评委为远端模型。"
            : "本实验未启用解释评委。"}
        </p>
        {exp.arms.some((a) => a.model === exp.judgeModel) && (
          <p className="ev-down">评委与部分受评模型相同，可能存在自评偏差。</p>
        )}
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
}: {
  expId: string;
  trial: Trial;
  reviewer: string;
  previous?: Review;
  save: (exp: Experiment) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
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
        body: JSON.stringify({ id, review }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "提交失败");
      setSaved(true);
      save(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "网络异常，未保存评分。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="ev-stack ev-pad">
      {trial.turns.map((turn) => (
        <div key={turn.turn} className="ev-box">
          <p>
            <strong>第 {turn.turn} 轮　</strong>
            {turn.prompt}
          </p>
          <p className="ev-answer">
            {turn.choice.action === "recommend" ? turn.choice.sku : "无匹配商品"}　
            {turn.choice.explanation}
          </p>
          <details>
            <summary>查看本轮检索证据</summary>
            <p>{queryLabel(turn.query)}</p>
            {turn.candidates.length ? (
              turn.candidates.map((c) => (
                <p key={c.sku}>
                  {c.sku} · {c.name} · ¥{c.price} · {c.tags.map(tagName).join("、")}
                </p>
              ))
            ) : (
              <p>未返回商品</p>
            )}
          </details>
        </div>
      ))}
      <fieldset className="ev-stack" disabled={busy}>
        <legend>整段解释质量</legend>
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
            {i} 分 · {text}
          </label>
        ))}
        <textarea
          value={note}
          maxLength={500}
          placeholder="评分依据（可选，最多 500 字）"
          aria-label="评分依据"
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
        />
      </fieldset>
      {error && <Failure>{error}</Failure>}
      <div className="ev-row">
        <Action primary disabled={rating == null || busy} onClick={() => submit(expId)}>
          {busy ? "保存中…" : previous ? "更新评分" : "提交评分"}
        </Action>
        {saved && (
          <span role="status" className="ev-up">
            已保存，可继续评审下一条。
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

export function ReviewDesk({ exp, save }: { exp: Experiment; save: (e: Experiment) => void }) {
  const [busy, setBusy] = useState(false);
  const [reviewer, setReviewer] = useState("");
  const [name, setName] = useState("");
  const [index, setIndex] = useState(0);
  const eligible = exp.trials
    .filter((t) => !t.error && t.turns.length === 4)
    .sort((a, b) => order(a.id + reviewer) - order(b.id + reviewer));
  const reviewed = (t: Trial) =>
    exp.reviews.find((r) => r.trialId === t.id && r.reviewer === reviewer);
  const trial = eligible[index];
  const previous = trial && reviewed(trial);
  const next = eligible.findIndex((t) => !reviewed(t));
  return (
    <>
      <Heading
        title="人工盲评"
        info={`隐藏模型、工具版本和机器评分 · ${eligible.length} 条完整会话可评`}
      >
        {reviewer && (
          <div className="ev-row">
            <Tag>{reviewer}</Tag>
            <Action
              disabled={busy}
              onClick={() => {
                setReviewer("");
                setName("");
              }}
            >
              退出盲评并查看统计
            </Action>
          </div>
        )}
      </Heading>
      <div className="ev-review">
        {!reviewer ? (
          <Panel title="加入本轮评审">
            <form
              className="ev-pad ev-stack"
              onSubmit={(e) => {
                e.preventDefault();
                setReviewer(name.trim());
                setIndex(0);
              }}
            >
              <p className="ev-muted">
                只依据四轮对话判断解释质量。使用相同代号可修改原评分，独立评审请使用不同代号。
              </p>
              <input
                aria-label="评审代号"
                placeholder="输入评审代号"
                maxLength={32}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Action type="submit" primary disabled={!name.trim() || !trial}>
                {trial ? "开始盲评" : "没有可评会话"}
              </Action>
            </form>
          </Panel>
        ) : (
          <Panel
            title={`会话 ${index + 1} / ${eligible.length}`}
            actions={
              <div className="ev-row">
                <Action
                  aria-label="上一条"
                  disabled={busy || !index}
                  onClick={() => setIndex(index - 1)}
                >
                  <ChevronLeft size={15} />
                </Action>
                <Action
                  aria-label="下一条"
                  disabled={busy || index + 1 === eligible.length}
                  onClick={() => setIndex(index + 1)}
                >
                  <ChevronRight size={15} />
                </Action>
              </div>
            }
          >
            <div className="ev-sub ev-row ev-wrap">
              {previous ? "已评" : "待评"} · 已完成 {eligible.filter(reviewed).length} 条
              {next >= 0 && next !== index && (
                <Action quiet disabled={busy} onClick={() => setIndex(next)}>
                  跳至待评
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
            />
          </Panel>
        )}
        {!reviewer ? (
          <Metrics exp={exp} />
        ) : (
          <Panel title="盲评规则">
            <div className="ev-pad ev-stack">
              <p>
                先核对用户当前仍有效的要求，再逐轮展开检索证据。确认回答是否把部分匹配说成完全符合条件。
              </p>
              <p>
                只评价整段解释质量。对商品和价格的硬性校验由规则单独完成。退出盲评后可查看一致性统计。
              </p>
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}
