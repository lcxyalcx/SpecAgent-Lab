import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { useLocale } from "@/components/locale";
import { ModelMarks } from "@/components/leaderboard/model-marks";
import { inputLabel } from "@/lib/suite/input-mode";
import type { Series } from "./index-data";
import s from "./charts.module.css";

type Entry = Series["rows"][number];
type Metric = "score" | "mean" | Series["third"];
type Tr = ReturnType<typeof useLocale>["t"];
function caption(row: Entry, t: Tr, zh: boolean) {
  const compact = row.compact ?? false;
  const mode = t(compact ? "Compact" : "Full", inputLabel(compact));
  const id = row.id.replace(/-compact$/, "");
  const short = (m: string) =>
    m
      .replace(/^GPT-6[.\d]* /, "")
      .replace(/^GLM-4.5-/, "")
      .replace(/^Qwen3\.8-/, "")
      .replace(/^DeepSeek-V4.1-Flash-1017$/, "DS Flash");
  if (row.team) {
    const pair = row.name.split(" → ").map(short);
    if (zh && row.compact !== undefined) {
      if (id === "luna-hybrid") return ["Luna", "→ Sol", "混合路由"];
      if (id === "hybrid" || id === "mixed")
        return ["跨厂组合", "混合路由", id === "hybrid" ? "L3 复核" : "不复核"];
      if (pair.length === 2) return [pair[0], "→ " + pair[1], "约束检查"];
      return [
        id.startsWith("gpt-") ? "GPT" : "跨厂组合",
        id.endsWith("adaptive") ? "自适应" : "按难度",
        mode,
      ];
    }
    if (id === "luna-hybrid") return ["Luna", "Hybrid"];
    if (id === "hybrid") return ["Hybrid", "Checked"];
    if (id === "mixed") return ["Mixed", "Input"];
    if (id === "gpt-adaptive" || id === "gpt-direct")
      return [id === "gpt-adaptive" ? "Adaptive" : "By level", compact ? "GPT short" : "GPT full"];
    if (id === "adaptive") return ["Adaptive", mode];
    if (id === "direct") return ["By level", mode];
    return pair;
  }
  if (row.name.startsWith("GPT-")) {
    const [family, model] = row.name.split(" ");
    if (zh && row.compact !== undefined) return [model, mode];
    return compact ? [model, mode] : [family, model];
  }
  if (row.name.startsWith("DeepSeek")) return ["DS V4.1", "Flash"];
  if (row.name.includes("AirX"))
    return zh && row.compact === undefined ? ["GLM-4.5", "AirX"] : ["GLM AirX", mode];
  if (row.name.includes("Flash")) return ["Qwen3.8", "Flash"];
  if (row.name.startsWith("Qwen3.7")) return ["Qwen3.7", "Max"];
  if (row.name.endsWith("27B")) return ["Qwen3.8", "27B"];
  if (row.name.startsWith("Qwen3.8-Max"))
    return zh && row.compact === undefined ? ["Qwen3.8", "Max"] : ["Qwen Max", mode];
  if (zh && row.compact === undefined) return row.name.split("-");
  return [short(row.name.split(" · ")[0]), mode];
}
function value(row: Entry, key: Metric) {
  return key === "score" ? row.score : key === "mean" ? row.mean / 1000 : row.value;
}
function show(v: number, k: Metric, precise = false) {
  switch (k) {
    case "score":
    case "stable":
      return +v.toFixed(precise ? 2 : 1) + "%";
    case "cost":
      return "$" + v.toFixed(precise ? 4 : 2);
    case "tokens":
      return v.toFixed(precise ? 1 : 0);
    case "mean":
      return v.toFixed(precise ? 3 : 2) + "s";
  }
}
function fullLabel(r: Entry, t: Tr, zh: boolean) {
  if (r.compact !== undefined && zh) {
    if (!r.team) return r.name.replace(/ · Compact$/, "") + " · " + inputLabel(r.compact);
    if (r.id === "luna-hybrid") return r.name.replace(" · Hybrid", " · 混合路由 · L3 复核");
    if (r.name.includes("→")) return r.name + " · 约束检查";
    return caption(r, t, zh).join(" · ") + " · " + r.marks.replaceAll(" → ", " / ");
  }
  if (r.team && !r.id.startsWith("gpt-") && !r.name.includes("→"))
    return caption(r, t, zh).join(" · ");
  return r.name;
}
function MetricChart({
  rows,
  metric,
  url,
  active,
  choose,
  locked,
  pin,
  title,
  note,
}: {
  rows: Entry[];
  metric: Metric;
  url: string;
  active: string;
  choose: (id: string) => void;
  locked: string;
  pin: (id: string) => void;
  title: string;
  note: string;
}) {
  const { t, locale } = useLocale();
  const zh = locale === "zh";
  const ranked = rows
    .slice()
    .sort(
      (a, b) =>
        (metric === "score" || metric === "stable" ? -1 : 1) *
        (value(a, metric) - value(b, metric)),
    )
    .slice(0, 6);
  const high = Math.max(...ranked.map((r) => value(r, metric)));
  const selected = ranked.find((r) => r.id === active);
  const link = url + "&metric=" + metric;
  return (
    <article className={s.chart} data-metric={metric}>
      <Link prefetch={false} href={link} className={s.chartHead}>
        <h3>{title}</h3>
        <span>
          <ArrowUpRight size={17} />
        </span>
      </Link>
      <p className={s.note}>{note}</p>
      <div
        className={s.plot}
        data-active={Boolean(selected)}
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") choose("");
        }}
      >
        {ranked.map((r, i) => {
          const v = value(r, metric),
            label = fullLabel(r, t, zh);
          return (
            <button
              type="button"
              className={s.column}
              data-chosen={r.id === active}
              key={r.id}
              aria-label={label + " · " + title + " " + show(v, metric, true)}
              aria-pressed={r.id === locked}
              onFocus={(e) => {
                if (e.currentTarget.matches(":focus-visible")) choose(r.id);
              }}
              onBlur={() => choose("")}
              onPointerEnter={(e) => {
                if (e.pointerType !== "touch") choose(r.id);
              }}
              onClick={() => {
                const next = locked === r.id ? "" : r.id;
                pin(next);
                choose(next);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  pin("");
                  choose("");
                }
              }}
              style={
                {
                  "--ratio": (high ? (v / high) * 100 : 0) + "%",
                  "--delay": 70 * i + "ms",
                } as CSSProperties
              }
            >
              <span className={s.stack}>
                <span className={s.number}>{show(v, metric)}</span>
                <span className={s.bar} />
              </span>
              <span className={s.logo}>
                <ModelMarks name={r.marks} />
              </span>
              <span className={s.label}>
                {caption(r, t, zh).map((word, k) => (
                  <span key={k}>{word}</span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {selected && (
        <div className={s.hint} role="status">
          <strong>{fullLabel(selected, t, zh)}</strong>
          <span>
            {show(value(selected, metric), metric, true)}
            {metric === "score"
              ? " · 95% " + t("CI ", "置信区间 ") + selected.ci.join("–") + "%"
              : ""}
          </span>
        </div>
      )}
    </article>
  );
}

export function IndexCharts({ releases }: { releases: Series[] }) {
  const { t } = useLocale();
  const [key, setKey] = useState(releases[0].run),
    [teams, setTeams] = useState(false),
    [active, choose] = useState(""),
    [locked, pin] = useState("");
  const release = releases.find((x) => x.run === key)!;
  const rows = release.rows.filter((r) => r.team === teams);
  const url = "/leaderboard?run=" + key + (teams ? "&board=teams" : "");
  const charts: Record<Metric, [string, string]> = {
    score: [
      t("Accuracy", "正确率"),
      t("Share of correct final answers", "最终答案与参考答案一致的比例"),
    ],
    mean: [
      t("Response time", "响应时间"),
      release.openaiDate
        ? t("Mean seconds · API endpoints vary", "平均耗时（秒），含网络延迟")
        : t("Average seconds per answer", "每次作答的平均耗时"),
    ],
    cost: [t("Cost", "费用"), t("Estimated USD per 1,000 answers", "每千次作答的估算费用（美元）")],
    stable: [
      t("Consistency", "稳定正确率"),
      t("Tasks answered correctly on all three runs", "三次都答对的题目比例"),
    ],
    tokens: [
      t("Token usage", "Token 用量"),
      t("Average tokens per answer", "每次作答的平均输入和输出 token 总数"),
    ],
  };
  return (
    <section
      id="index"
      className={s.index}
      aria-label={t("Performance index", "模型表现")}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          choose("");
          pin("");
        }
      }}
    >
      <div className={s.head}>
        <h2>{t("Model index", "模型表现")}</h2>
        <div className={s.types}>
          {[false, true].map((team) => (
            <button
              type="button"
              key={String(team)}
              onClick={() => {
                setTeams(team);
                choose("");
                pin("");
              }}
              aria-pressed={team === teams}
            >
              {team ? t("Model teams", "模型组合") : t("Single models", "单模型")}
            </button>
          ))}
        </div>
        <label className={s.picker}>
          <select
            aria-label={t("Benchmark", "评测题集")}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              choose("");
              pin("");
            }}
          >
            {releases.map((r) => (
              <option key={r.run} value={r.run}>
                {r.label}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div key={url} className={s.grid}>
        {(["score", "mean", release.third] as const).map((k) => (
          <MetricChart
            key={k}
            metric={k}
            title={charts[k][0]}
            note={charts[k][1]}
            rows={rows}
            url={url}
            active={active || locked}
            choose={choose}
            locked={locked}
            pin={pin}
          />
        ))}
      </div>
      <div className={s.meta}>
        <span>
          {t(
            `${release.n} tasks · ${release.repeats} runs each`,
            `${release.n} 题 · 每题作答 ${release.repeats} 次`,
          )}
          {rows.length > 6 ? t(" · Top 6 per metric", " · 各项前 6 名") : ""}
        </span>
        <Link href={url} prefetch={false}>
          {t("Full leaderboard", "完整榜单")} <ArrowUpRight size={15} />
        </Link>
      </div>
    </section>
  );
}
