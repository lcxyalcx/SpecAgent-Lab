"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "@/components/locale";
import type { Locale } from "@/lib/locale";
import type { LeaderRow } from "@/lib/suite/leaderboard";
import type { Pair } from "@/lib/suite/types";
import { labelFor, prices } from "@/lib/suite/current";
import {
  readChallenge,
  readCurrent,
  readFrontier,
  type CurrentFile,
  type ChallengeFile,
  type FrontierFile,
} from "@/lib/suite/current-record";
import { messagesFor } from "@/lib/suite/protocol";
import css from "./evidence.module.css";

type Trace = { pair: Pair; reading: CurrentFile["runs"][number]["rows"][number] };
type View =
  "all" | "failure" | "handoff" | "kept" | "contrast" | "advanced" | "paired" | "t4" | "t7";
type Dataset = "core" | "challenge" | "frontier";

function TraceViewer({
  traces,
  team,
  language,
  dataset,
}: {
  traces: Trace[];
  team: boolean;
  language: Locale;
  dataset: Dataset;
}) {
  const { t } = useLocale();
  const frontier = dataset === "frontier";
  const [filter, setFilter] = useState<View>(dataset === "core" && team ? "handoff" : "all");
  const [cursor, setCursor] = useState(0);
  const groups = {
    all: traces,
    failure: traces.filter((x) => !x.pair.large.pass),
    t4: traces.filter((x) => x.pair.probe.turn === 4),
    t7: traces.filter((x) => x.pair.probe.turn === 7),
    advanced: traces.filter((x) => x.pair.probe.turn !== 10),
    paired: traces.filter((x) => x.pair.probe.turn === 10),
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
    t4: t("Turn 4", "第 4 轮"),
    t7: t("Turn 7", "第 7 轮"),
    advanced: t("Advanced · T3/5/8", "进阶 · 3/5/8 轮"),
    paired: t("T10 + edit", "第 10 轮与对照题"),
    handoff: t("Escalated", "已接手"),
    kept: t("Luna only", "仅 Luna"),
    contrast: t("Contrast", "最小对照"),
  };
  const pairPassed =
    probe.turn === 10 &&
    groups.paired
      .filter((x) => x.pair.probe.taskId === probe.taskId)
      .every((x) => x.pair.large.pass);
  const [rules, input] = messagesFor(probe, language);
  const two = reading.calls.length === 2;
  const amount = reading.calls.reduce(
    (sum, c) =>
      sum + (prices[c.model].input * c.inputTokens + prices[c.model].output * c.outputTokens) / 1e6,
    0,
  );
  return (
    <div className={css.viewer}>
      <small>
        {frontier
          ? t(
              "32 tasks with four decisions each. Joint pass requires both turn 10 and the edit to pass.",
              "共 32 题，每题记录 4 次作答。第 10 轮和修改一个条件后的对照题都答对，该组才算通过。",
            )
          : dataset === "challenge"
            ? t(
                "90 advanced turns and 30 pairs (60 decisions). Both answers in each pair must pass.",
                "进阶题共 90 轮，另有 30 组对照题。每组两题都答对才算通过。",
              )
            : t(
                "300 Core turns and 30 edits. Core edits are diagnostic only.",
                "基础题共 300 轮，另有 30 道对照题。对照题仅用于分析错误。",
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
            .filter((k) => {
              if (k === "t4" || k === "t7") return frontier;
              if (k === "advanced") return dataset === "challenge";
              if (k === "paired") return dataset !== "core";
              return true;
            })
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
        <details className={css.history}>
          <summary>{t("Catalog and rules", "商品目录与规则")}</summary>
          <p>{rules.content}</p>
          <pre>{input.content.split("\n\n")[0]}</pre>
        </details>
        {team && (
          <p className={css.reason}>
            {frontier && !two
              ? t(
                  "Luna gave a catalog bundle code at turn 4. The router kept it without checking feasibility.",
                  "第 4 轮 Luna 返回了目录内组合码。路由只检查组合码格式，直接保留这次回答。",
                )
              : !two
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
                    : frontier
                      ? t(
                          "The bundle code was invalid. The second model answered independently.",
                          "组合码无效，由第二款模型独立重答。",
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
        {dataset !== "core" && (
          <div className={css.checks}>
            {probe.checks.map((check) => (
              <p key={check}>{check}</p>
            ))}
            {probe.turn === 10 && (
              <b>
                {pairPassed ? t("Joint pass", "两题均对") : t("Joint pass failed", "至少一题答错")}
              </b>
            )}
          </div>
        )}
        <small>
          {t("End to end", "端到端")} {reading.ms.toFixed(0)} ms · {t("Estimated", "估算")} $
          {amount.toFixed(7)}
        </small>
      </div>
    </div>
  );
}

function Recording({
  row,
  language,
  dataset,
}: {
  row: LeaderRow;
  language: Locale;
  dataset: Dataset;
}) {
  const { t } = useLocale();
  const [traces, setTraces] = useState<Trace[]>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const source = dataset === "challenge" ? row.weighted : row;
  const read = { core: readCurrent, challenge: readChallenge, frontier: readFrontier }[dataset];
  async function load() {
    if (!row.live || !source || busy || traces) return;
    setBusy(true);
    setError(false);
    try {
      const res = await fetch("/benchmark/" + source.file);
      if (!res.ok) throw new Error();
      const raw: CurrentFile | ChallengeFile | FrontierFile = await res.json();
      const verified = await read(raw, language);
      const run = verified.find((r) => r.live.id === row.live?.id);
      if (!run || run.createdAt !== source.createdAt) throw new Error();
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
  if (!row.live || !source) return null;
  return (
    <details
      className={css.trace}
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>
        {dataset === "frontier"
          ? t("Inspect Frontier calls", "查看跨店采购逐轮记录")
          : dataset === "challenge"
            ? t("Inspect Challenge calls", "查看进阶逐轮调用记录")
            : t("Inspect Core calls", "查看基础题逐轮调用记录")}
      </summary>
      {traces ? (
        <TraceViewer
          traces={traces}
          team={row.live.kind === "team"}
          language={language}
          dataset={dataset}
        />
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

export function CallEvidence({ row, language }: { row: LeaderRow; language: Locale }) {
  return (
    <section className="min-w-0">
      {row.weighted && <Recording row={row} language={language} dataset="challenge" />}
      <Recording row={row} language={language} dataset={row.frontier ? "frontier" : "core"} />
    </section>
  );
}
