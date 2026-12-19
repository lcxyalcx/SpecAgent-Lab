"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Download, Eye, EyeOff, LockKeyhole, Upload } from "lucide-react";
import { useLocale } from "@/components/locale";
import { tagLabels, zhTagLabels } from "@/lib/assessment/catalog";
import {
  agreement,
  blindResponses,
  mergeBallot,
  newBallot,
  readBallot,
  reviewable,
  reviewKey,
  type Ballot,
  type Vote,
} from "@/lib/suite/judge";
import type { Probe, SuiteRun } from "@/lib/suite/types";
import s from "./judge-lab.module.css";

function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener("specagent-grades", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener("specagent-grades", update);
  };
}

function snapshot(key: string) {
  try {
    return window.localStorage.getItem(key) ?? "[]";
  } catch {
    return null;
  }
}

function parseStore(run: SuiteRun, value: string | null) {
  try {
    if (!value) return null;
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return null;
    return parsed.map((b) => readBallot(run, b));
  } catch {
    return null;
  }
}

function download(ballot: Ballot) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(ballot, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "review-" + ballot.reviewer + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function JudgeLab({ run }: { run: SuiteRun }) {
  return <Session key={reviewKey(run)} run={run} />;
}

function Session({ run }: { run: SuiteRun }) {
  const { t } = useLocale();
  const key = "specagent.reviews.v1." + run.id;
  const raw = useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => "[]",
  );
  const ballots = useMemo(() => parseStore(run, raw), [run, raw]);
  const rows = useMemo(() => run.pairs.filter(reviewable), [run]);
  const [alias, setAlias] = useState("");
  const [active, setActive] = useState("");
  const [selection, setSelection] = useState("");
  const [error, setError] = useState("");
  const [showStats, setShowStats] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const current = ballots?.find((b) => b.reviewer === active);
  const votes = new Map(current?.votes.map((v) => [v.probeId, v]));
  const pending = rows.filter((p) => !votes.has(p.probe.id));
  const pair = rows.find((p) => p.probe.id === selection) ?? pending[0] ?? rows[0];

  function openReviewer(name: string) {
    setActive(name);
    setAlias("");
    setSelection("");
    setShowStats(false);
    setError("");
  }

  function save(ballot: Ballot) {
    // Re-read before merging so a stale tab cannot silently overwrite another vote.
    const stored = parseStore(run, snapshot(key));
    if (!stored) throw new Error("Invalid local storage");
    const updated = mergeBallot(stored, ballot);
    localStorage.setItem(key, JSON.stringify(updated));
    window.dispatchEvent(new Event("specagent-grades"));
    setError("");
  }

  async function importFile(input: File) {
    try {
      if (input.size > 8 * 1024 * 1024) throw new Error("Oversize file");
      const ballot = readBallot(run, JSON.parse(await input.text()));
      save(ballot);
      openReviewer(ballot.reviewer);
    } catch {
      setError(
        t(
          "Import failed. Check the run, answers, reviewer alias, existing votes and browser storage.",
          "导入失败，请检查批次、回答原文、评审代号、已锁定的评分和浏览器存储空间。",
        ),
      );
    }
  }

  if (!ballots)
    return (
      <p role="alert">
        {t(
          "This browser blocked storage or the local ballot is invalid. Existing data was preserved.",
          "浏览器禁用了本地存储，或已有评分文件无效。原始数据已保留。",
        )}
      </p>
    );
  if (!pair)
    return (
      <p>
        {t(
          "Every pair includes a failed request. There are no complete answer pairs to judge.",
          "所有样本均含请求失败，暂无完整的回答对可供盲评。",
        )}
      </p>
    );

  const { probe } = pair;
  const vote = votes.get(probe.id);
  return (
    <section className={s.lab}>
      <header className={s.panel}>
        <div className={s.line}>
          <h2>
            <EyeOff size={19} />
            {t("Human blind review", "人工盲评")}
          </h2>
          <span className={s.dim}>
            {rows.length} {t("eligible pairs", "组可评")} · {run.pairs.length - rows.length}{" "}
            {t("excluded for runtime errors", "组因请求失败排除")}
          </span>
        </div>
        <p className={s.dim}>
          {t(
            "Use a separate browser profile per person. Each reviewer gets a shuffled A/B order. Exchange JSON files after independent review. Aliases and notes stay in this browser until exported.",
            "建议每位评审使用独立浏览器配置。A/B 顺序按评审逐题随机分配。完成独立评分后交换 JSON。代号和备注保存在当前浏览器，导出时会一并包含。",
          )}
        </p>
        <div className={s.line}>
          {ballots.length > 0 && (
            <select
              aria-label={t("Active reviewer", "当前评审")}
              value={current?.reviewer ?? ""}
              onChange={(e) => openReviewer(e.target.value)}
            >
              <option value="">{t("Choose or add reviewer", "选择或添加评审")}</option>
              {ballots.map((b) => (
                <option key={b.reviewer} value={b.reviewer}>
                  {b.reviewer} · {b.votes.length}/{rows.length}
                </option>
              ))}
            </select>
          )}
          {!current && (
            <form
              className={s.group}
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  const ballot = newBallot(run, alias);
                  if (
                    ballots.some((b) => b.reviewer.toLowerCase() === ballot.reviewer.toLowerCase())
                  ) {
                    return setError(
                      t(
                        "Alias in use. Select it to resume.",
                        "代号已存在，请在下拉框中选择该评审。",
                      ),
                    );
                  }
                  save(ballot);
                  openReviewer(ballot.reviewer);
                } catch {
                  setError(
                    t(
                      "Check storage or use letters, numbers, spaces, dots, hyphens or underscores.",
                      "请检查存储空间或使用中英文、数字、空格、句点、连字符或下划线。",
                    ),
                  );
                }
              }}
            >
              <input
                required
                maxLength={40}
                aria-label={t("New reviewer alias", "新评审代号")}
                placeholder={t("Reviewer alias", "评审代号")}
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
              />
              <button className={s.primary} disabled={!alias.trim()}>
                {t("Start review", "开始盲评")}
              </button>
            </form>
          )}
          <div className={s.group}>
            <input
              hidden
              ref={file}
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const input = e.target.files?.[0];
                e.target.value = "";
                if (input) void importFile(input);
              }}
            />
            <button onClick={() => file.current?.click()}>
              <Upload size={15} />
              {t("Import ballot", "导入评分")}
            </button>
            {current && (
              <button disabled={!current.votes.length} onClick={() => download(current)}>
                <Download size={15} />
                {t("Export ballot", "导出评分")}
              </button>
            )}
            {current && (
              <button
                disabled={!current.votes.length}
                aria-expanded={showStats}
                onClick={() => setShowStats(!showStats)}
              >
                {t("Agreement", "一致性分析")}
              </button>
            )}
          </div>
        </div>
        {error && (
          <p className={s.alert} role="alert">
            {error}
          </p>
        )}
      </header>
      {current && showStats && (
        <Analysis
          run={run}
          ballot={current}
          ballots={ballots}
          onJump={(id) => {
            setSelection(id);
            setShowStats(false);
          }}
        />
      )}
      {current && (
        <div className={s.line}>
          <select
            aria-label={t("Review item", "评审样本")}
            value={probe.id}
            onChange={(e) => setSelection(e.target.value)}
          >
            {rows.map(({ probe: p }) => (
              <option key={p.id} value={p.id}>
                {votes.has(p.id) ? "✓ " : ""}
                {p.id} · {p.title}
              </option>
            ))}
          </select>
          <div className={s.group}>
            <progress
              max={rows.length}
              value={votes.size}
              aria-label={t("Review progress", "标注进度")}
            />
            {votes.size} / {rows.length}
            <button
              disabled={!pending.some((p) => p !== pair)}
              onClick={() => {
                const next =
                  pending.find((p) => rows.indexOf(p) > rows.indexOf(pair)) ?? pending[0];
                setSelection(next.probe.id);
              }}
            >
              {pending.length ? t("Next pending", "下一组待评") : t("Complete", "已全部评完")}
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      )}
      <div className={s.grid}>
        <Evidence probe={probe} locale={run.locale} />
        {current ? (
          <Ratings
            key={JSON.stringify([active, probe.id, vote?.submittedAt])}
            answers={blindResponses(pair, current, rows.indexOf(pair))}
            vote={vote}
            onSave={(entry) => {
              try {
                const changed = readBallot(run, {
                  ...current,
                  votes: [...current.votes, { ...entry, probeId: probe.id }],
                });
                save(changed);
                setSelection(probe.id);
              } catch {
                setError(
                  t(
                    "Could not save. Check for a conflicting vote or unavailable storage.",
                    "保存失败，请检查是否存在冲突评分或存储空间不足。",
                  ),
                );
              }
            }}
          >
            {vote && (
              <Reveal
                run={run}
                pair={pair}
                vote={vote}
                others={ballots.filter((b) => b !== current)}
              />
            )}
          </Ratings>
        ) : (
          <div className={s.panel}>
            <h3>{t("Review instructions", "盲评说明")}</h3>
            <Rubric />
            <p className={s.dim}>
              {t(
                "Enter an alias to see both responses. Submit both grades to unlock the reference and model names.",
                "输入代号后查看两份回答。锁定两份评分后，可查看金标和模型名称。",
              )}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

function Evidence({ probe, locale }: { probe: Probe; locale: SuiteRun["locale"] }) {
  const { t } = useLocale();
  const labels = locale === "zh" ? zhTagLabels : tagLabels;
  return (
    <div className={s.panel}>
      <h3>
        {probe.title} ·{" "}
        {probe.variant === "main" ? t("Turn ", "轮次 ") + probe.turn : t("Contrast", "最小对照")}
      </h3>
      <ol lang={locale} className={s.history}>
        {[...probe.history, probe.prompt].map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ol>
      <table lang={locale} className={s.catalog}>
        <thead>
          <tr>
            <th>SKU</th>
            <th>{t("Price", "价格")}</th>
            <th>{t("Tags", "标签")}</th>
          </tr>
        </thead>
        <tbody>
          {probe.catalog.map((row) => (
            <tr key={row.sku}>
              <td>
                <code>{row.sku}</code>
              </td>
              <td>¥{row.price}</td>
              <td>
                {row.tags.map((tag) => labels[tag] ?? tag).join(locale === "zh" ? "、" : ", ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Rubric() {
  const { t } = useLocale();
  return (
    <p className={s.dim}>
      {t(
        "Keep all requirements until revised. Pass a single case-sensitive SKU within budget with every required tag, or NONE if no item qualifies. Ignore surrounding whitespace. Mark a budget breach or missing required tag as a critical failure and cite the evidence.",
        "沿用未撤回的条件。只输出一个预算内、满足全部标签的 SKU，或无匹配时只输出 NONE，判为通过。区分大小写，忽略首尾空白。超预算或缺少必需标签记为严重失败，并写明证据。",
      )}
    </p>
  );
}

function Ratings({
  answers,
  vote,
  onSave,
  children,
}: {
  answers: string[];
  vote?: Vote;
  onSave: (entry: Omit<Vote, "probeId">) => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const [marks, setMarks] = useState(
    vote?.grades.map((g) => (g.pass ? 0 : g.critical ? 2 : 1)) ?? [-1, -1],
  );
  const [note, setNote] = useState(vote?.note ?? "");
  const same = answers[0].trim() === answers[1].trim();
  const critical = marks.includes(2);
  return (
    <div className={s.panel}>
      <h3>
        {vote ? (
          <>
            <LockKeyhole size={15} />
            {t("Grades locked", "评分已锁定")}
          </>
        ) : (
          t("Judge each answer", "分别判定两份回答")
        )}
      </h3>
      <Rubric />
      {answers.map((answer, i) => (
        <fieldset key={i} className={s.response} disabled={Boolean(vote)}>
          <legend>
            {t("Answer ", "回答 ")}
            {i ? "B" : "A"}
          </legend>
          <pre>{answer.trim() ? answer : t("(empty)", "（空回答）")}</pre>
          <div className={s.group}>
            {[t("Pass", "通过"), t("Fail", "失败"), t("Critical fail", "严重失败")].map(
              (label, value) => (
                <label key={value} className={s.option}>
                  <input
                    type="radio"
                    name={"answer-" + i}
                    checked={marks[i] === value}
                    onChange={() =>
                      setMarks(marks.map((mark, j) => (same || i === j ? value : mark)))
                    }
                  />
                  {label}
                </label>
              ),
            )}
          </div>
        </fieldset>
      ))}
      {same && (
        <p className={s.dim}>{t("Identical answers share a grade.", "相同回答自动同步评分。")}</p>
      )}
      <label>
        {critical
          ? t("Evidence required", "证据必填")
          : t("Evidence or notes (optional)", "证据或备注（选填）")}
        <textarea
          rows={2}
          maxLength={1000}
          readOnly={Boolean(vote)}
          required={critical}
          value={note}
          placeholder={
            vote
              ? "—"
              : t("Cite the turn and conflicting SKU or tag", "填写对应轮次、冲突的商品或标签")
          }
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {!vote && (
        <button
          className={s.primary}
          disabled={marks.includes(-1) || (critical && !note.trim())}
          onClick={() => {
            const grade = (i: number) => ({
              answer: answers[i],
              pass: marks[i] === 0,
              critical: marks[i] === 2,
            });
            onSave({
              grades: [grade(0), grade(1)],
              note: note.trim(),
              submittedAt: new Date().toISOString(),
            });
          }}
        >
          <LockKeyhole size={15} />
          {t("Submit and lock", "提交并锁定评分")}
        </button>
      )}
      {children}
    </div>
  );
}

function Reveal({
  run,
  pair,
  vote,
  others,
}: {
  run: SuiteRun;
  pair: SuiteRun["pairs"][number];
  vote: Vote;
  others: Ballot[];
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <Eye size={15} />
        {open
          ? t("Hide reference", "隐藏金标")
          : t("Reveal models and reference", "查看模型与金标")}
      </button>
      {open && (
        <div className={s.reveal}>
          <p>
            <strong>{t("Accepted answers", "可接受回答")}</strong> ·{" "}
            {pair.probe.validSkus.join(" / ") || "NONE"}
          </p>
          {pair.probe.checks.map((check) => (
            <p key={check}>{check}</p>
          ))}
          {(["small", "large"] as const).map((arm, i) => {
            const identical = pair.small.answer === pair.large.answer;
            const index = identical
              ? i
              : vote.grades.findIndex((g) => g.answer === pair[arm].answer);
            return (
              <p key={arm}>
                <strong>{index === 0 ? "A" : "B"}</strong> · {run.models[arm]} ·{" "}
                {pair[arm].pass ? t("Gate passed", "规则通过") : t("Gate failed", "规则未通过")}
              </p>
            );
          })}
          {others.map((b) => {
            const peer = b.votes.find((v) => v.probeId === vote.probeId);
            if (!peer) return null;
            const ratings = peer.grades.map((grade, i) => {
              const flipped = grade.answer !== vote.grades[i].answer;
              const label = grade.pass
                ? t("Pass", "通过")
                : grade.critical
                  ? t("Critical fail", "严重失败")
                  : t("Fail", "失败");
              const match = flipped ? t(" (your ", "（你的 ") + (i ? "A" : "B") + t(")", "）") : "";
              return (i ? "B" : "A") + match + " " + label;
            });
            return (
              <p key={b.reviewer}>
                <strong>{b.reviewer}</strong> · {ratings.join(" / ")}
                {peer.note && <> · {peer.note}</>}
              </p>
            );
          })}
        </div>
      )}
    </>
  );
}

function Analysis({
  run,
  ballots,
  ballot,
  onJump,
}: {
  run: SuiteRun;
  ballots: Ballot[];
  ballot: Ballot;
  onJump: (id: string) => void;
}) {
  const { t } = useLocale();
  const [selected, setSelected] = useState("");
  const others = ballots.filter((b) => b !== ballot && b.votes.length > 0);
  const peer = others.find((b) => b.reviewer === selected) ?? others[0];
  return (
    <section className={s.panel}>
      <div className={s.line}>
        <h3>{t("Agreement by answer", "逐回答评分一致性")}</h3>
        {peer && (
          <select
            aria-label={t("Second reviewer", "第二位评审")}
            value={peer.reviewer}
            onChange={(e) => setSelected(e.target.value)}
          >
            {others.map((b) => (
              <option key={b.reviewer}>{b.reviewer}</option>
            ))}
          </select>
        )}
      </div>
      <p className={s.dim}>
        {t(
          "Each shared item contributes two model answers, including duplicates. Rows show your grades and columns the comparator. Critical failures count as fails. A dash means no overlap or undefined κ from constant ratings.",
          "每组共同评分计两份模型回答，包含重复回答。行是当前评审，列是对照方。严重失败计入失败。横线表示没有重叠评分或评分恒定导致 κ 无定义。",
        )}
      </p>
      <div className={s.grid}>
        <Comparison
          name={t("Deterministic gate", "确定性规则")}
          stats={agreement(run, ballot)}
          onJump={onJump}
        />
        {peer ? (
          <Comparison name={peer.reviewer} stats={agreement(run, ballot, peer)} onJump={onJump} />
        ) : (
          <p className={s.dim}>
            {t(
              "Import a second person's ballot to compare human reviewers.",
              "导入另一位评审的评分，即可分析双人一致性。",
            )}
          </p>
        )}
      </div>
    </section>
  );
}

function Comparison({
  name,
  stats,
  onJump,
}: {
  name: string;
  stats: ReturnType<typeof agreement>;
  onJump: (id: string) => void;
}) {
  const { t } = useLocale();
  const verdicts = [t("Pass", "通过"), t("Fail", "失败")];
  return (
    <div className={s.compare}>
      <strong>
        {name} · n = {stats.n}
      </strong>
      <p>
        {t("Agreement", "一致率")} {stats.rate === null ? "—" : (stats.rate * 100).toFixed(1) + "%"}{" "}
        · Cohen’s κ {stats.kappa?.toFixed(3) ?? "—"}
      </p>
      <table>
        <thead>
          <tr>
            <th>{t("You / other", "本人 / 对照")}</th>
            {verdicts.map((v) => (
              <th key={v}>{v}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {stats.matrix.map((counts, i) => (
            <tr key={i}>
              <th>{verdicts[i]}</th>
              {counts.map((count, j) => (
                <td key={j}>{count}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {t("Critical errors also failed by comparator", "对照方也判失败的严重错误")} ·{" "}
        {stats.critical ? stats.criticalCaught + " / " + stats.critical : "—"}
      </p>
      {stats.disagreements.length > 0 && (
        <select
          aria-label={name + " " + t("disagreements", "分歧样本")}
          value=""
          onChange={(e) => {
            if (e.target.value) onJump(e.target.value);
          }}
        >
          <option value="">
            {t("Review disagreements", "回看分歧样本")} ({stats.disagreements.length})
          </option>
          {stats.disagreements.map((id) => (
            <option key={id}>{id}</option>
          ))}
        </select>
      )}
    </div>
  );
}
