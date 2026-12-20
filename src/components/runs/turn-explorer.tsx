"use client";

import { useState, useRef, useEffect, type MouseEvent } from "react";
import Link from "next/link";
import {
  Columns2,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  TriangleAlert,
  Network,
  ShieldCheck,
  CornerDownRight,
  PenLine,
  Undo2,
  MessageCircle,
  HelpCircle,
  Bot,
  Pause,
  Play,
  ListFilter,
} from "lucide-react";
import { useLocale } from "@/components/locale";
import type { Locale } from "@/lib/locale";
import type { TurnTraceView, DraftVerifierView, ToolCallView } from "@/lib/runs/run-detail";
import { elapsed, amount, costUnits, type describeTurn, type Stage } from "@/lib/runs/turn-path";
import { weightedUnits } from "@/lib/runs/weighted-units";
import s from "./run.module.css";

type Row = {
  trace: TurnTraceView;
  path: ReturnType<typeof describeTurn>;
  cost: number | null;
  tools: Pick<ToolCallView, "sequence" | "status" | "toolName" | "rejectedCandidate">[];
  fallbackNotes: string[];
  reasons: string[];
  finalReasons?: string[];
};
type Props = {
  compareHref?: string | null;
  rows: Row[];
  relative: boolean;
  total: number;
  draft: DraftVerifierView | null;
  lang?: Locale;
  models: string;
};
const digits = (n: number | null) => (n == null ? "—" : n.toLocaleString("en-US"));
const signal = {
  small: Bot,
  large: Network,
  review: ShieldCheck,
  rewrite: PenLine,
  fallback: Undo2,
  draft: PenLine,
  answer: Check,
  unknown: HelpCircle,
  check: ShieldCheck,
  failure: TriangleAlert,
};

function Flow({ stages }: { stages: Stage[] }) {
  const { t } = useLocale();
  return (
    <ol className={s.flow} aria-label={t("Routing decision", "路由过程")}>
      {stages.map(({ kind, label, ms, warning }, i) => {
        const Icon = warning ? TriangleAlert : signal[kind];
        return (
          <li
            key={i}
            data-stage={kind}
            data-tone={warning ? "failure" : kind}
            style={{ animationDelay: i * 65 + "ms" }}
          >
            <span>
              <Icon size={17} aria-hidden />
            </span>
            <b>{label}</b>
            {ms != null && <small>{elapsed(ms)}</small>}
          </li>
        );
      })}
    </ol>
  );
}

function Measure({ value, peak, label }: { value: number | null; peak: number; label: string }) {
  return (
    <span className={s.measure}>
      <i aria-hidden>
        {value !== null && <b style={{ width: peak > 0 ? (100 * value) / peak + "%" : 0 }} />}
      </i>
      <span>{label}</span>
    </span>
  );
}

function Conversation({
  row,
  relative,
  lang,
  draft,
  models,
}: {
  row: Row;
  relative: boolean;
  lang?: Locale;
  draft: DraftVerifierView | null;
  models: string;
}) {
  const { t } = useLocale();
  const [fullAnswer, expand] = useState(false);
  const { trace, path } = row;
  const answer = useRef<HTMLParagraphElement>(null);
  const [long, markLong] = useState(false);
  useEffect(() => {
    const node = answer.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      const limit = parseFloat(getComputedStyle(node).lineHeight) * 6;
      markLong(node.scrollHeight > limit + 1);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const gate = trace.qualityCheck ?? trace.archivedCheck;
  const calls = trace.modelCalls ?? [];
  const retries = calls.filter((call) => call.role === "large_fallback");
  const ctx = trace.context;
  const roles = {
    baseline: t("Answer", "回答"),
    small_direct: t("Small model", "小模型直答"),
    large_direct: t("Large model", "大模型直答"),
    large_fallback: t("Large retry", "大模型兜底"),
    draft: t("Draft", "起草"),
    verifier: t("Review", "复核"),
    rewrite: t("Rewrite", "改写"),
    judge: t("Judge", "评分"),
  };
  const late = trace.qualityCheck;
  const stages = path.stages.map((stage) =>
    stage.ms != null || !draft
      ? stage
      : stage.kind === "draft"
        ? { ...stage, ms: draft.draftLatencyMs }
        : stage.kind === "review"
          ? { ...stage, ms: draft.verifierLatencyMs }
          : stage,
  );
  const fallbackCost = relative ? costUnits(retries) : null;
  const max = Math.max(1, ...calls.map((c) => c.latencyMs));
  const issues =
    trace.status === "failed" || row.finalReasons?.length || calls.some((c) => c.truncated);
  return (
    <div className={s.turn} data-turn={trace.turnNumber}>
      <p className={s.question} lang={lang}>
        {trace.userPrompt || t("Question unavailable.", "未保存问题。")}
      </p>
      <Flow stages={stages} />
      {trace.routing?.reason && (
        <p className={s.why}>
          <CornerDownRight size={14} />
          {trace.routing.reason}
        </p>
      )}
      {path.rescued && (
        <div className={s.rescue}>
          <strong>{row.reasons.join(" · ") || t("Large-model retry", "大模型兜底")}</strong>
          <span>
            {fallbackCost !== null &&
              t(
                amount(fallbackCost, true) + " retry units",
                "兜底 " + amount(fallbackCost, true) + " 单位",
              )}
          </span>
          {gate && (
            <details>
              <summary>
                {t("Replaced answer", "被替换的回答")} <ChevronDown size={14} />
              </summary>
              <p lang={lang}>{gate.candidate || t("(empty)", "（空）")}</p>
            </details>
          )}
        </div>
      )}
      {row.fallbackNotes.length > 0 && <p className={s.warn}>{row.fallbackNotes.join(" · ")}</p>}
      {issues ? (
        <p className={s.warn}>
          {trace.status === "failed"
            ? t("Turn failed", "本轮失败")
            : row.finalReasons?.length
              ? t("Recheck flagged · ", "复检仍有风险 · ") + row.finalReasons.join(" · ")
              : t("Truncated output", "输出被截断")}
        </p>
      ) : row.finalReasons && path.rescued ? (
        <p className={s.why}>{t("Retry passed recheck", "重答通过复检")}</p>
      ) : null}
      <div className={s.answerLabel}>
        <MessageCircle size={15} />
        {path.rescued ? t("Final answer", "最终回答") : t("Answer", "回答")}
      </div>
      <p ref={answer} lang={lang} className={s.answer} id="turn-answer" data-fold={!fullAnswer}>
        {trace.assistantResponse || t("No answer recorded.", "未记录回答。")}
      </p>
      {long && (
        <button
          className={s.expand}
          aria-expanded={fullAnswer}
          aria-controls="turn-answer"
          onClick={() => expand(!fullAnswer)}
        >
          {fullAnswer ? t("Show less", "收起回答") : t("Read full answer", "展开全文")}{" "}
          <ChevronDown size={14} />
        </button>
      )}
      {draft?.draftAnswer && (
        <details className={s.notes}>
          <summary>
            {t("Draft and review", "草稿与复核")} <ChevronDown size={14} />
          </summary>
          <p lang={lang}>{draft.draftAnswer}</p>
          <p>{draft.verifierReason}</p>
        </details>
      )}
      <div className={s.anchors}>
        {row.tools.map((tool) => (
          <a
            href={"#tool-" + tool.sequence}
            key={tool.sequence}
            data-error={tool.status === "FAILED"}
          >
            {tool.toolName} {tool.rejectedCandidate && t("· first attempt", "· 首答")}
            {tool.status === "FAILED" && t("· failed", "· 失败")}
            <ArrowUpRight size={13} />
          </a>
        ))}
        {((trace.toolCallCount ?? 0) > row.tools.length || !!trace.toolErrorCount) && (
          <a href="#tools">
            {trace.toolErrorCount
              ? t("Tool errors", "工具错误") + " · " + trace.toolErrorCount
              : t("Tool calls", "工具调用") + " · " + trace.toolCallCount}
            <ArrowUpRight size={13} />
          </a>
        )}
        {calls.some((c) => c.usageMissing) && <span>{t("Usage incomplete", "用量记录不全")}</span>}
      </div>
      <details className={s.notes}>
        <summary>
          {t("Calls and usage", "调用明细")}
          <span>
            {calls.length > 0 && t(calls.length + " calls · ", calls.length + " 次 · ")}
            {digits(trace.totalTokens)} Tokens
          </span>
          <ChevronDown size={14} />
        </summary>
        <p>
          {t("Input", "输入")} {digits(trace.inputTokens)} · {t("Output", "输出")}{" "}
          {digits(trace.outputTokens)}
          {trace.confidenceScore != null &&
            " · " + t("Confidence", "置信度") + " " + Math.round(trace.confidenceScore * 100) + "%"}
        </p>
        {!calls.length && <p>{models}</p>}
        {calls.map((c, i) => (
          <div
            key={i}
            data-call={c.role}
            className={s.call}
            data-tone={
              c.role === "large_fallback"
                ? "fallback"
                : c.role === "draft" || c.role === "small_direct"
                  ? "small"
                  : "large"
            }
          >
            <b>
              {roles[c.role]}
              {!c.success && t(" · Failed", " · 失败")}
              {c.truncated && t(" · Truncated", " · 已截断")}
            </b>
            <Measure label={elapsed(c.latencyMs)} value={c.latencyMs} peak={max} />
            <span>{c.responseModel ?? c.requestedModel}</span>
            <span>
              {t("In", "输入")} {digits(c.inputTokens)} · {t("Out", "输出")}{" "}
              {digits(c.outputTokens)}
              {relative && " · " + amount(weightedUnits(c), true) + t(" units", " 单位")}
              {c.usageMissing && t(" · Incomplete", " · 不完整")}
            </span>
          </div>
        ))}
        {late && (
          <p>
            {t("Initial answer", "首次作答")} {elapsed(late.candidateMs)} ·{" "}
            {late.escalated && late.finalReasons
              ? t("Checks combined", "首检与复检")
              : t("Check", "质检")}{" "}
            {elapsed(late.checkedMs)}
            {late.escalated &&
              " · " + t("Large retry", "大模型重答") + " " + elapsed(late.rescueMs)}
          </p>
        )}
        {trace.archivedCheck && (
          <p>{t("Check duration was not recorded separately.", "未单独记录质检耗时。")}</p>
        )}
        {path.rescued && (
          <p>
            {t("Totals include the first attempt and the retry.", "本轮合计已含首次作答和兜底。")}
          </p>
        )}
        {trace.verifierDecision && (
          <p>
            {t("Draft decision", "草稿处理")} ·{" "}
            {(
              {
                accept: t("Accepted", "采纳"),
                revise: t("Revise", "改写"),
                reject: t("Rejected", "拒绝"),
              } as Record<string, string>
            )[trace.verifierDecision] ?? trace.verifierDecision}
          </p>
        )}
      </details>
      {(ctx.strategy || ctx.promptChars != null || ctx.workingMemory || ctx.notes.length > 0) && (
        <details className={s.notes}>
          <summary>
            {t("Context", "上下文")}
            <span>
              {ctx.compressionRatio != null &&
                t("Retained ", "长度相当于完整历史的 ") + Math.round(ctx.compressionRatio * 100) + "%"}
            </span>
            <ChevronDown size={14} />
          </summary>
          <p>
            {ctx.strategy === "working_memory"
              ? t("Working memory", "上下文长度按工作记忆和近期对话的字符数之和计算。")
              : ctx.strategy === "full_history"
                ? t("Full history", "完整历史")
                : ctx.strategy}
          </p>
          <p>
            {t("Prompt", "输入")} {digits(ctx.promptChars)} · {t("History", "完整历史")}{" "}
            {digits(ctx.fullHistoryChars)} · {t("Recent", "近期对话")}{" "}
            {digits(ctx.recentContextChars)} · {t("Memory", "记忆")}{" "}
            {digits(ctx.workingMemoryChars)} {t("chars", "字符")}
          </p>
          {ctx.workingMemory && <p>{ctx.workingMemory}</p>}
          {ctx.notes.map((note, i) => (
            <p key={i}>{note}</p>
          ))}
        </details>
      )}
    </div>
  );
}
export function TurnExplorer({ rows, relative, total, draft, models, lang, compareHref }: Props) {
  const { t } = useLocale();
  const first = relative
    ? Math.max(
        0,
        rows.findIndex((row) => row.path.rescued),
      )
    : 0;
  const [index, select] = useState(first);
  const [playing, play] = useState(false);
  const [filter, filterBy] = useState<"all" | "fallback" | "reviewed" | "issues">("all");
  const list = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLElement>(null);
  const maxTime = Math.max(1, ...rows.map((r) => r.trace.latencyMs ?? 0));
  const maxCost = Math.max(0, ...rows.map((r) => r.cost ?? 0));
  const options = [
    { id: "all", name: t("All turns", "全部轮次"), test: () => true },
    {
      id: "fallback",
      name: t("Large retries", "大模型兜底"),
      test: (row: Row) => row.path.rescued,
    },
    { id: "reviewed", name: t("Sent to review", "送审"), test: (row: Row) => row.path.reviewed },
    { id: "issues", name: t("Warnings", "异常"), test: (row: Row) => row.path.issue },
  ] as const;
  const matches = options.find((f) => f.id === filter) ?? options[0];
  const visible = rows.map((row, i) => ({ row, i })).filter(({ row }) => matches.test(row));
  const at = visible.findIndex((v) => v.i === index);
  const active = rows[index];
  const num = active?.trace.turnNumber;
  const prev = visible[at - 1]?.i;
  const next = visible[at + 1]?.i;
  const last = visible.at(-1)?.i;

  // Resolve links from results, browser navigation and the tool/score disclosures.
  useEffect(() => {
    function restore() {
      const id = location.hash.slice(1);
      const specific = id.match(/^turn-(\d+)$/);
      play(false);
      if (specific || !id) {
        const i = specific
          ? rows.findIndex((row) => row.trace.turnNumber === Number(specific[1]))
          : first;
        if (i < 0) return;
        filterBy("all");
        select(i);
        if (specific)
          requestAnimationFrame(() => detail.current?.scrollIntoView({ block: "start" }));
        return;
      }
      const anchor = document.getElementById(id);
      if (!anchor || !anchor.closest("main")) return;
      let parent: HTMLElement | null = anchor;
      while (parent) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
        parent = parent.parentElement;
      }
      requestAnimationFrame(() => anchor.scrollIntoView({ block: "start" }));
    }
    restore();
    window.addEventListener("hashchange", restore);
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("hashchange", restore);
      window.removeEventListener("popstate", restore);
    };
  }, [rows, first]);

  useEffect(() => {
    if (!playing || next === undefined) return;
    const id = setTimeout(() => {
      select(next);
      window.history.replaceState(null, "", "#turn-" + rows[next].trace.turnNumber);
      if (next === last) play(false);
    }, 3200);
    return () => clearTimeout(id);
  }, [playing, next, rows, last]);

  if (!active) return null;

  function go(i: number, show = false) {
    play(false);
    select(i);
    const hash = "#turn-" + rows[i].trace.turnNumber;
    if (location.hash !== hash) window.history.pushState(null, "", hash);
    if (
      show &&
      (window.matchMedia("(max-width: 970px)").matches ||
        (detail.current?.getBoundingClientRect().top ?? 0) < 60)
    ) {
      detail.current?.focus({ preventScroll: true });
      detail.current?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion:reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
  }
  function follow(e: MouseEvent<HTMLAnchorElement>, i: number) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    go(i, true);
  }
  const title = t("Turn " + num, "第 " + num + " 轮");
  return (
    <div className={s.layout} id="turns" data-single={rows.length === 1}>
      <section className={s.board}>
        <div className={s.sectionHead}>
          <h2>{t("By turn", "逐轮对比")}</h2>
          {rows.length > 1 && (
            <div className={s.controls}>
              <label className={s.select}>
                <ListFilter size={14} />
                <select
                  value={filter}
                  aria-label={t("Filter turns", "筛选轮次")}
                  onChange={(event) => {
                    const item = options.find((o) => o.id === event.target.value);
                    if (!item) return;
                    const firstMatch = rows.findIndex(item.test);
                    if (firstMatch < 0) return;
                    play(false);
                    filterBy(item.id);
                    if (!item.test(active)) go(firstMatch);
                  }}
                >
                  {options
                    .filter((o) => rows.some(o.test))
                    .map((o) => (
                      <option value={o.id} key={o.id}>
                        {o.name}
                      </option>
                    ))}
                </select>
                <ChevronDown size={13} />
              </label>
            </div>
          )}
        </div>
        <div className={s.gridHead}>
          <span>#</span>
          <span>{t("Route", "路由")}</span>
          <span>{t("Time", "耗时")}</span>
          <span>{relative ? t("Units", "成本单位") : t("Est. cost", "预估费用")}</span>
        </div>
        <div className={s.table} ref={list}>
          {visible.map(({ row: { trace, path, cost }, i }, j) => {
            const Icon = signal[path.tone];
            return (
              <a
                key={i}
                className={s.row}
                href={"#turn-" + trace.turnNumber}
                title={trace.userPrompt.slice(0, 110)}
                data-tone={path.tone}
                data-rescue={path.rescued}
                aria-current={index === i ? "step" : undefined}
                onClick={(e) => follow(e, i)}
                onKeyDown={(e) => {
                  const nextIndex =
                    e.key === "ArrowUp"
                      ? j - 1
                      : e.key === "ArrowDown"
                        ? j + 1
                        : e.key === "Home"
                          ? 0
                          : e.key === "End"
                            ? visible.length - 1
                            : null;
                  if (nextIndex === null) return;
                  e.preventDefault();
                  if (visible[nextIndex]) {
                    go(visible[nextIndex].i);
                    list.current?.querySelectorAll("a")[nextIndex]?.focus();
                  }
                }}
              >
                <span>{String(trace.turnNumber).padStart(2, "0")}</span>
                <span className={s.route}>
                  <Icon size={14} aria-hidden />
                  {path.label}
                  {((path.issue && path.tone !== "failure") || trace.fallbacks.length > 0) && (
                    <TriangleAlert size={12} aria-label={t("Warning", "注意")} />
                  )}
                </span>
                <Measure value={trace.latencyMs} peak={maxTime} label={elapsed(trace.latencyMs)} />
                <Measure value={cost} peak={maxCost} label={amount(cost, relative)} />
              </a>
            );
          })}
        </div>
        {filter !== "all" && (
          <button onClick={() => filterBy("all")} className={s.reset}>
            {t("Show all turns", "查看全部轮次")} ↗
          </button>
        )}
      </section>
      <section
        id={"turn-" + num}
        className={s.detail}
        ref={detail}
        tabIndex={-1}
        aria-label={t("Conversation", "对话")}
        onKeyDown={(e) => {
          if (e.key === "Escape") play(false);
        }}
      >
        <div className={s.sectionHead}>
          <h2 aria-live="polite">{title}</h2>
          <div className={s.controls}>
            {compareHref && (
              <Link className={s.paired} href={compareHref + "#turn-" + num} prefetch={false}>
                <Columns2 size={14} />
                {t("Compare", "同题对比")}
              </Link>
            )}
            <a className={s.back} href="#turns">
              <ArrowUp size={13} />
              {t("Turns", "轮次")}
            </a>
            {visible.length > 1 && (
              <>
                <button
                  onClick={() => go(prev)}
                  disabled={prev === undefined}
                  aria-label={t("Previous turn", "上一轮")}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  className={s.play}
                  onClick={() => {
                    if (!playing && next === undefined) go(visible[0].i);
                    play(!playing);
                  }}
                  aria-pressed={playing}
                  aria-label={playing ? t("Pause", "暂停") : t("Play turns", "连续回放")}
                  title={playing ? t("Pause", "暂停") : t("Play turns", "连续回放")}
                >
                  {playing ? (
                    <Pause size={13} fill="currentColor" />
                  ) : (
                    <Play size={13} fill="currentColor" />
                  )}
                </button>
                <button
                  onClick={() => go(next)}
                  disabled={next === undefined}
                  aria-label={t("Next turn", "下一轮")}
                >
                  <ChevronRight size={16} />
                </button>
              </>
            )}
          </div>
        </div>
        <div className={s.turnSummary} data-tone={active.path.tone}>
          <span>{active.path.label}</span> · {elapsed(active.trace.latencyMs)} ·{" "}
          {amount(active.cost, relative)}
          {relative && t(" units", " 单位")}
        </div>
        <div onClickCapture={() => play(false)} onFocusCapture={() => play(false)}>
          <Conversation
            key={num}
            row={active}
            relative={relative}
            models={models}
            lang={lang}
            draft={num === total ? draft : null}
          />
        </div>
      </section>
    </div>
  );
}
