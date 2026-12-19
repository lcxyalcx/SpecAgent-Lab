"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "@/components/locale";
import type { LeaderRow } from "@/lib/suite/leaderboard";
import type { Pair } from "@/lib/suite/types";
import { labelFor, prices } from "@/lib/suite/current";
import { readCurrent, type CurrentFile } from "@/lib/suite/current-record";
import css from "./evidence.module.css";

type Trace = { pair: Pair; reading: CurrentFile["runs"][number]["rows"][number] };
type View = "all" | "failure" | "handoff" | "kept" | "contrast";

function TraceViewer({ traces, team }: { traces: Trace[]; team: boolean }) {
  const { t } = useLocale();
  const [filter, setFilter] = useState<View>(team ? "handoff" : "all");
  const [cursor, setCursor] = useState(0);
  const groups = {
    all: traces,
    failure: traces.filter((x) => !x.pair.large.pass),
    handoff: traces.filter((x) => x.reading.calls.length === 2),
    kept: traces.filter((x) => x.reading.calls.length === 1),
    contrast: traces.filter((x) => x.pair.probe.variant === "contrast"),
  };
  const visible = groups[filter];
  const trace = visible[cursor];
  if (!trace)
    return (
      <button
        type="button"
        onClick={() => {
          setFilter("all");
          setCursor(0);
        }}
      >
        {t("Show all", "显示全部")}
      </button>
    );
  const {
    pair: { probe, large },
    reading,
  } = trace;
  const labels: Record<View, string> = {
    all: t("All", "全部"),
    failure: t("Failed", "答错"),
    handoff: t("Escalated", "已接手"),
    kept: t("Luna only", "仅 Luna"),
    contrast: t("Contrast", "最小对照"),
  };
  const two = reading.calls.length === 2;
  const amount = reading.calls.reduce(
    (sum, c) =>
      sum + (prices[c.model].input * c.inputTokens + prices[c.model].output * c.outputTokens) / 1e6,
    0,
  );
  return (
    <div className={css.viewer}>
      <small>
        {t(
          "Filters include 300 main turns and 30 contrasts. The escalation rate uses main turns only.",
          "筛选范围含 300 轮主测和 30 道对照题。榜单升级率仅统计主测。",
        )}
      </small>
      <div className={css.bar}>
        <select
          aria-label={t("Filter decisions", "筛选决策")}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as View);
            setCursor(0);
          }}
        >
          {(Object.keys(groups) as View[])
            .filter((k) => team || !(k === "kept" || k === "handoff"))
            .map((k) => (
              <option key={k} value={k} disabled={!groups[k].length}>
                {labels[k]} · {groups[k].length}
              </option>
            ))}
        </select>
        <button
          disabled={!cursor}
          aria-label={t("Previous decision", "上一条决策")}
          onClick={() => setCursor(cursor - 1)}
        >
          <ChevronLeft size={15} />
        </button>
        <select
          aria-label={t("Probe", "题目与回合")}
          value={cursor}
          onChange={(e) => setCursor(Number(e.target.value))}
        >
          {visible.map(({ pair: { probe: p } }, i) => (
            <option value={i} key={p.id}>
              {p.id}
            </option>
          ))}
        </select>
        <button
          disabled={cursor === visible.length - 1}
          aria-label={t("Next decision", "下一条决策")}
          onClick={() => setCursor(cursor + 1)}
        >
          <ChevronRight size={15} />
        </button>
      </div>
      <div aria-live="polite">
        <div className={css.heading}>
          <b>{probe.title}</b>
          <span data-good={large.pass}>{large.pass ? t("Pass", "通过") : t("Fail", "未通过")}</span>
        </div>
        {probe.history.length > 0 && (
          <details key={probe.id} className={css.history}>
            <summary>
              {t("Earlier requests", "历史需求")} · {probe.history.length}
            </summary>
            <ol>
              {probe.history.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>
          </details>
        )}
        <p>{probe.prompt}</p>
        {team && (
          <p className={css.reason}>
            {!two
              ? t(
                  "A catalog ID was returned in the first five turns. Luna’s answer was kept.",
                  "前五轮返回了目录内编号，沿用 Luna 的回答。",
                )
              : probe.history.length >= 5
                ? t(
                    "Sixth or later request. The second model answered independently.",
                    "已到第六次或更晚的请求，由第二款模型独立重答。",
                  )
                : reading.calls[0].answer.trim() === "NONE"
                  ? t(
                      "Luna abstained. The second model checked independently.",
                      "Luna 返回 NONE，由第二款模型独立重答。",
                    )
                  : t(
                      "No exact catalog ID. The second model answered independently.",
                      "未返回有效目录编号，由第二款模型独立重答。",
                    )}
          </p>
        )}
        {reading.calls.map((call, i) => (
          <div key={call.model} className={css.call}>
            <span>
              {i + 1} · {labelFor(call.model)}
            </span>
            <code>{call.answer || t("(empty)", "（空回答）")}</code>
            <small>
              {call.ms.toFixed(0)} ms · {call.inputTokens} {t("in", "输入")} / {call.outputTokens}{" "}
              {t("out", "输出")} {call.finish === "length" ? t("· truncated", "· 截断") : ""}
            </small>
          </div>
        ))}
        <p>
          {t("Accepted answers", "可接受答案")} ·{" "}
          <code>{probe.validSkus.join(" / ") || "NONE"}</code>
        </p>
        <small>
          {t("End to end", "端到端")} {reading.ms.toFixed(0)} ms · {t("Estimated", "估算")} $
          {amount.toFixed(7)}
        </small>
      </div>
    </div>
  );
}

export function CallEvidence({ row }: { row: LeaderRow }) {
  const { t } = useLocale();
  const [traces, setTraces] = useState<Trace[]>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function load() {
    if (!row.live || busy || traces) return;
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/benchmark/" + row.file);
      if (!res.ok) throw new Error();
      const raw: CurrentFile = await res.json();
      const verified = await readCurrent(raw, row.file === "current-en.json" ? "en" : "zh");
      const run = verified.find((r) => r.live.id === row.live?.id);
      if (!run || run.createdAt !== row.createdAt) throw new Error();
      const records = new Map(
        raw.runs.find((r) => r.id === run.live.id)!.rows.map((r) => [r.id, r]),
      );
      setTraces(run.pairs.map((pair) => ({ pair, reading: records.get(pair.probe.id)! })));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (!row.live) return null;
  return (
    <details
      className={css.trace}
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>{t("Inspect individual calls", "查看逐轮调用记录")}</summary>
      {traces ? (
        <TraceViewer traces={traces} team={row.live.kind === "team"} />
      ) : error ? (
        <button type="button" onClick={() => void load()}>
          {t("Could not verify records. Retry", "记录校验失败，点击重试")}
        </button>
      ) : (
        <p role="status">{t("Verifying records…", "正在校验记录…")}</p>
      )}
    </details>
  );
}
