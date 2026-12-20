"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { ArrowLeft, Check, ChevronDown, Columns2, Link2 } from "lucide-react";
import { EvaluationHeader } from "@/components/app/evaluation-header";
import { translate, type Locale } from "@/lib/locale";
import { rankingHref, recordingHref, replayHref, sources, sourceNames } from "@/lib/replay/links";
import { differences } from "@/lib/replay/metrics";
import type { Replay, ReplayQuery, ReplaySource } from "@/lib/replay/types";
import { Select } from "./select";
import { Timeline } from "./timeline";
import { Column } from "./column";
import s from "./replay.module.css";

function usePlayback(data: Replay) {
  const { turns, focus } = data;
  const first = Math.max(
    0,
    turns.findIndex((r) => r.turn === focus),
  );
  const [index, select] = useState(first);
  const [playing, play] = useState(false);
  const [unavailable, missing] = useState(false);
  useEffect(() => {
    function restore() {
      const hash = location.hash;
      const i = hash ? turns.findIndex((r) => hash === "#turn-" + r.turn) : first;
      missing(i < 0);
      select(i < 0 ? first : i);
      play(false);
    }
    restore();
    window.addEventListener("hashchange", restore);
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("hashchange", restore);
      window.removeEventListener("popstate", restore);
    };
  }, [first, turns]);
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => {
      const next = index + 1;
      if (next >= turns.length) return play(false);
      select(next);
      window.history.replaceState(null, "", "#turn-" + turns[next].turn);
      if (next === turns.length - 1) play(false);
    }, 3200);
    return () => clearTimeout(id);
  }, [playing, index, turns]);
  function go(i: number) {
    if (!turns[i]) return;
    select(i);
    play(false);
    missing(false);
    const hash = "#turn-" + turns[i].turn;
    if (location.hash !== hash) window.history.pushState(null, "", hash);
  }
  function toggle() {
    if (!playing && index === turns.length - 1) go(0);
    play(!playing);
  }
  return { index, playing, play, go, toggle, unavailable };
}

export function PairedReplay({
  data,
  locale,
  side,
}: {
  data: Replay;
  locale: Locale;
  side?: "single" | "team";
}) {
  const { query: q, turns } = data;
  const t = translate(locale);
  const { index, playing, play, go, toggle, unavailable } = usePlayback(data);
  const turn = turns[index];
  const n = turn.turn;
  const [full, expand] = useState(false);
  const [copied, copy] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const link = (query: ReplayQuery, turn?: number) =>
    side ? recordingHref(query, side, turn) : replayHref(query, turn);
  const current = link(q, n);
  const board = !data.singleHref;
  const graded = ["hybrid", "adaptive", "graded"].includes(q.run);
  const delta = side ? [] : differences(turn, data.unit, locale);
  const sides = side ? [side] : (["single", "team"] as const);
  const long = sides.some((k) =>
    [turn[k]?.answer, turn[k]?.calls?.[0]?.answer].some(
      (a) => a && (a.length > 100 || a.split("\n").length > 3),
    ),
  );
  function navigate(query: ReplayQuery, same = false) {
    play(false);
    start(() => router.push(link(query, same ? n : undefined), { scroll: false }));
  }
  function source(id: string) {
    const run = id as ReplaySource;
    if (run !== q.run)
      navigate({ run, lang: run === "qwen" || run === "demo" ? undefined : q.lang });
  }
  const datasets = sources.filter(
    (id) =>
      (id !== "saved" || q.run === "saved") && (!side || !["qwen", "demo", "saved"].includes(id)),
  );
  const taskLanguages = data.languages?.map((id) => ({
    id,
    label: id === "zh" ? t("Chinese", "中文题") : t("English", "英文题"),
  }));
  const back = board ? "/dashboard" : (data.backHref ?? "/dashboard");
  const retry = turn.team?.fallback;
  return (
    <div
      className={s.page}
      data-replay={q.run}
      data-turn={n}
      aria-busy={pending}
      onKeyDown={(e) => {
        if (
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.shiftKey ||
          (e.target as HTMLElement).closest("select,input,textarea,summary") ||
          turns.length < 2
        )
          return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          go(index + (e.key === "ArrowLeft" ? -1 : 1));
        }
      }}
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest("summary,select,a")) play(false);
      }}
    >
      <EvaluationHeader
        kind={side ? "run" : "compare"}
        title={side ? t("Run details", "运行详情") : t("Side by side", "同题回放")}
        description={
          side ? (
            <Link className={s.back} href={replayHref(q, n)} prefetch={false}>
              <Columns2 size={15} />
              {t("Compare this turn", "本轮并排对比")}
            </Link>
          ) : (
            <Link className={s.back} href={back} prefetch={false}>
              <ArrowLeft size={15} />
              {t("Results", "评测结果")}
            </Link>
          )
        }
        actions={
          <>
            {board && (
              <>
                <Link className={s.link} href={rankingHref(q, false)} prefetch={false}>
                  {t("Single models", "单模型榜")}
                </Link>
                <Link className={s.link} href={rankingHref(q, true)} prefetch={false}>
                  {t("Model teams", "模型组合榜")}
                </Link>
              </>
            )}
            {!board && (
              <Link className={s.link} href="/leaderboard" prefetch={false}>
                {t("Leaderboard", "模型榜单")}
              </Link>
            )}
            <button
              className={s.link}
              onClick={async () => {
                play(false);
                try {
                  await navigator.clipboard.writeText(new URL(current, location.origin).href);
                  copy(current);
                } catch {
                  copy("error");
                }
              }}
            >
              {copied === current ? <Check size={15} /> : <Link2 size={15} />}
              {copied === current ? t("Copied", "已复制") : t("Copy link", "复制链接")}
            </button>
          </>
        }
      />
      {copied === "error" && (
        <input
          className={s.url}
          readOnly
          onFocus={(e) => e.target.select()}
          aria-label={t("Turn link", "本轮链接")}
          value={new URL(current, location.origin).href}
        />
      )}
      <fieldset className={s.body} disabled={pending}>
        <div className={s.toolbar}>
          <Select
            label={t("Dataset", "题集")}
            choices={datasets.map((id) => ({
              id,
              label:
                id === "qwen"
                  ? t("Qwen archive", "Qwen 实录")
                  : id === "saved"
                    ? t("Saved batch", "已存批次")
                    : sourceNames[id],
            }))}
            value={q.run}
            change={source}
          />
          <div className={s.task}>
            <Select
              label={t("Task", "题目")}
              choices={data.tasks}
              value={q.task}
              change={(task) => navigate({ ...q, task })}
            />
          </div>
          {taskLanguages && (
            <Select
              label={t("Task language", "题目语言")}
              choices={taskLanguages}
              value={q.lang!}
              change={(lang) => navigate({ ...q, lang: lang as Locale, task: undefined })}
            />
          )}
          {graded && (
            <Select
              label={t("Difficulty", "难度")}
              choices={["", "L1", "L2", "L3"].map((id) => ({
                id,
                label: id || t("All levels", "全部难度"),
              }))}
              value={q.level ?? ""}
              change={(id) =>
                navigate({
                  ...q,
                  level: (id || undefined) as ReplayQuery["level"],
                  task: undefined,
                })
              }
            />
          )}
          {data.repeats && (
            <Select
              label={t("Trial", "作答序号")}
              choices={data.repeats.map((i) => ({
                id: String(i),
                label: t(
                  `Trial ${i} / ${data.repeats!.length}`,
                  `第 ${i} 次作答，共 ${data.repeats!.length} 次`,
                ),
              }))}
              value={String(q.repeat)}
              change={(i) => navigate({ ...q, repeat: +i }, true)}
            />
          )}
        </div>
        {turns.length > 1 && (
          <Timeline
            locale={locale}
            turns={turns}
            index={index}
            go={go}
            playing={playing}
            toggle={toggle}
            side={side}
          />
        )}
        {unavailable && (
          <p role="status">
            {t(
              "Requested turn unavailable. Showing a recorded turn.",
              "没有找到这一轮的记录，已切换到有记录的轮次。",
            )}
          </p>
        )}
        <section className={s.question}>
          <div className={s.questionLine} aria-live="polite" aria-atomic>
            <b>
              {t("Turn ", "第 ") + n + t("", " 轮")}
              {turn.label && " · " + turn.label}
            </b>
            <p key={n} lang={q.lang}>
              {turn.prompt ?? t("Private task", "隐藏题目")}
            </p>
            {turn.gold && (
              <span>
                {t("Expected", "参考答案")} <strong>{turn.gold}</strong>
              </span>
            )}
          </div>
          {turn.history?.length ? (
            <details key={n} className={s.history}>
              <summary>
                {t("Earlier context", "前文")} <ChevronDown size={14} />
              </summary>
              <div lang={q.lang}>
                {turn.history.map((h, i) => (
                  <p key={i}>{h}</p>
                ))}
              </div>
            </details>
          ) : null}
        </section>
        {!side && (
          <div className={s.diff}>
            {delta.length > 0 && (
              <>
                <span>{t("Team vs. single", "组合相对单模型")}</span>
                {delta.map((d, i) => (
                  <b key={i}>{d}</b>
                ))}
              </>
            )}
            {long && (
              <button
                aria-pressed={full}
                onClick={() => {
                  play(false);
                  expand(!full);
                }}
              >
                {full ? t("Collapse", "收起回答") : t("Read both", "展开回答")}
                <ChevronDown size={14} />
              </button>
            )}
          </div>
        )}
        <div className={s.columns} data-detail={!!side}>
          {sides.map((k) => (
            <Column
              data={data}
              key={k}
              side={k}
              turn={turn}
              locale={locale}
              change={(id) => navigate({ ...q, [k]: id }, true)}
              full={!!side || full || !long}
              detail={!!side}
            />
          ))}
        </div>
      </fieldset>
      <footer className={s.note}>
        {retry && side !== "single" && (
          <span>
            <i />
            {t("Fallback is included in totals.", "橙色表示兜底开销，已计入总数。")}
          </span>
        )}
        <span>{data.note}</span>
        {data.unit === "none" && (
          <span>
            {t("No price on record. Token counts only.", "缺少单价记录，仅显示 token 用量。")}
          </span>
        )}
      </footer>
    </div>
  );
}
