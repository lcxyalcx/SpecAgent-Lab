import { useState } from "react";
import { useLocale } from "@/components/locale";
import { Panel } from "@/components/studio/ui";
import { workflowNames } from "@/lib/dashboard/routing";
import type { DashboardPayload, TurnRoute } from "@/lib/dashboard/types";
import s from "./report.module.css";

const pct = (v: number) => (100 * v).toFixed(1) + "%";
const time = (v: number) => (v < 1000 ? Math.round(v) + " ms" : (v / 1000).toFixed(2) + " s");
const price = (v: number) => "$" + v.toFixed(6);
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(1);

export function ModeComparison({ data }: { data: DashboardPayload }) {
  const { t } = useLocale();
  const { selected, comparison, pairs, singleMode, verification } = data;
  const names = workflowNames(
    t,
    selected?.routingPolicy,
    selected?.qualityGate,
    selected?.capabilityRouting,
  );
  const blocked = pairs.some((p) => p.issues.includes("scoring"));
  const metrics = [
    {
      key: "avgTaskSuccessScore",
      field: "taskSuccessScore",
      label: t("Score", "得分"),
      format: pct,
    },
    { key: "avgLatencyMs", field: "latencyMs", label: t("Latency", "耗时"), format: time },
    { key: "avgCostUsd", field: "costUsd", label: t("Est. cost", "预估费用"), format: price },
    {
      key: "avgTokens",
      field: "totalTokens",
      label: "Tokens",
      format: (n: number) => Math.round(n).toLocaleString("en-US"),
    },
  ] as const;
  const [metricIndex, choose] = useState(blocked ? 1 : 0);
  const [hover, highlight] = useState<number | null>(null);
  const [locked, lock] = useState<number | null>(null);
  const target = hover ?? locked;
  const current = target != null && pairs[target] ? target : null;
  const metric = metrics[metricIndex];
  const score = metricIndex === 0;
  const available = !(score && blocked);
  const modes = (["baseline", "draft_verifier"] as const).filter(
    (mode) => !singleMode || comparison[mode],
  );
  const values = pairs.map((pair) =>
    modes.map((mode) => {
      const runs = pair.runs.filter((r) => r.mode === mode);
      return !available || runs.length !== 1 || runs[0].failed
        ? null
        : (runs[0][metric.field] ?? null);
    }),
  );
  const peak = Math.max(0, ...values.flatMap((row) => row.map((n) => n ?? 0)));
  // Round the upper tick up so every bar fits and the midpoint stays readable.
  const step = peak ? 2 * 10 ** (Math.floor(Math.log10(peak)) - 1) : 1;
  const max = score ? 1 : peak ? Math.ceil(peak / step) * step : 1;
  const tick = (value: number) => {
    if (!value) return "0";
    if (!score && !peak) return "";
    switch (metric.field) {
      case "taskSuccessScore":
        return value * 100 + "%";
      case "latencyMs":
        return max >= 1000 ? +(value / 1000).toPrecision(3) + " s" : +value.toPrecision(3) + " ms";
      case "costUsd":
        return "$" + value.toLocaleString("en-US", { maximumSignificantDigits: 3 });
      case "totalTokens":
        return value.toLocaleString("en-US", { notation: "compact", maximumSignificantDigits: 3 });
    }
  };
  const readings =
    current === null
      ? modes.map((mode) => (available ? (comparison[mode]?.[metric.key] ?? null) : null))
      : values[current];
  const [a, b] = readings;
  const paired = score ? data.comparable : verification.status !== "FAIL";
  const comparable = paired && (current === null || pairs[current].matched);
  const delta =
    !comparable || a == null || b == null
      ? null
      : score
        ? signed(100 * (b - a)) + t(" pp", " 个百分点")
        : a > 0
          ? signed((100 * (b - a)) / a) + "%"
          : null;
  const label = (n: number | null) => (n == null ? "—" : metric.format(n));
  const hasValues = values.some((row) => row.some((n) => n !== null));
  const bottom =
    verification.status === "FAIL" && !singleMode
      ? t(
          "Each group is shown separately. No batch differences calculated.",
          "各组分别汇总，未计算批次差值。",
        )
      : metricIndex === 2
        ? t("Costs exclude judging.", "费用不含裁判调用。")
        : score && blocked
          ? t(
              "Check judge controls and truncated answers before comparing scores.",
              "评分待复核，请检查对照题和被截断的回答。",
            )
          : !hasValues
            ? t("No data for this metric.", "本批次无此项数据。")
            : locked != null
              ? t("Select the same task again to unpin it.", "再次点选该题可取消固定。")
              : t("Select a task to pin its values.", "点击柱形可固定该题数据。");
  return (
    <Panel
      className={s.compare}
      title={t("By task", "逐题表现")}
      actions={
        <div className={s.metrics} role="group" aria-label={t("Metric", "指标")}>
          {metrics.map((m, i) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={metricIndex === i}
              onClick={() => {
                choose(i);
                highlight(null);
              }}
            >
              {m.label}
            </button>
          ))}
        </div>
      }
    >
      <div className={s.inset}>
        <div className={s.readout}>
          <p title={current === null ? undefined : pairs[current].title}>
            {current === null ? t("Mean per task", "每题均值") : pairs[current].title}
          </p>
          {delta && a != null && b != null && (
            <strong data-good={a === b ? undefined : score ? b > a : b < a}>
              {t("vs. ", "较")}
              {names.baseline} {delta}
            </strong>
          )}
        </div>
        <div className={s.legend}>
          {modes.map((mode, i) => (
            <span data-mode={mode} key={mode}>
              <i aria-hidden />
              {names[mode]}
              {current === null && " (" + (comparison[mode]?.runCount ?? 0) + ")"}
              <b>{label(readings[i])}</b>
            </span>
          ))}
        </div>
        {hasValues ? (
          <div className={s.chart}>
            <div className={s.axis} aria-hidden>
              {[max, max / 2, 0].map((value) => (
                <span key={value}>{tick(value)}</span>
              ))}
            </div>
            <div
              className={s.plot}
              onPointerLeave={(e) => {
                if (e.pointerType !== "touch") highlight(null);
              }}
            >
              {pairs.map((pair, index) => {
                const title =
                  pair.title +
                  " · " +
                  modes.map((mode, i) => names[mode] + " " + label(values[index][i])).join(" · ");
                return (
                  <button
                    key={index}
                    className={s.bin}
                    type="button"
                    data-active={current === index}
                    aria-pressed={locked === index}
                    aria-label={title}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== "touch") highlight(index);
                    }}
                    onFocus={(e) => {
                      if (e.currentTarget.matches(":focus-visible")) highlight(index);
                    }}
                    onBlur={() => highlight(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        lock(null);
                        highlight(null);
                      }
                      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                        e.preventDefault();
                        const node =
                          e.key === "ArrowRight"
                            ? e.currentTarget.nextElementSibling
                            : e.currentTarget.previousElementSibling;
                        if (node instanceof HTMLButtonElement) node.focus();
                      }
                    }}
                    onClick={() => {
                      lock(locked === index ? null : index);
                      highlight(null);
                    }}
                  >
                    <span className={s.bars}>
                      {modes.map((mode, i) => {
                        const n = values[index][i];
                        return n == null ? (
                          <span key={mode}>—</span>
                        ) : (
                          <i
                            key={mode}
                            data-mode={mode}
                            style={{
                              height: (n / max) * 100 + "%",
                              animationDelay: Math.min(6, index) * 45 + "ms",
                            }}
                          />
                        );
                      })}
                    </span>
                    <small>{index + 1}</small>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className={s.unavailable}>
            {score && blocked
              ? t("Scores pending review", "评分待复核")
              : t("No values recorded for this metric.", "此批次未记录该项数据。")}
          </p>
        )}
        <div className={s.chartFoot}>{bottom}</div>
      </div>
    </Panel>
  );
}

type Routes = Record<TurnRoute, number>;
export function Distribution({
  keys,
  counts,
  total,
  labels,
  active,
  choose,
  hover,
  lock,
}: {
  keys: TurnRoute[];
  counts: Routes;
  total: number;
  labels: Record<TurnRoute, string>;
  active: TurnRoute | null;
  choose: TurnRoute | null;
  hover: (key: TurnRoute | null) => void;
  lock: (key: TurnRoute | null) => void;
}) {
  const { t } = useLocale();
  return (
    <div
      className={s.distribution}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch") hover(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          lock(null);
          hover(null);
        }
      }}
    >
      <div className={s.ring}>
        <svg viewBox="0 0 120 120" aria-hidden>
          {keys.map((k, i) => {
            const share = (100 * counts[k]) / total,
              offset = (100 * keys.slice(0, i).reduce((n, key) => n + counts[key], 0)) / total;
            if (!share) return null;
            const gap = share === 100 ? 0 : Math.min(0.55, share * 0.15);
            return (
              <circle
                key={k}
                cx="60"
                cy="60"
                r="51"
                fill="none"
                pathLength="100"
                transform="rotate(-90 60 60)"
                strokeDasharray={share - gap + " " + (100 - share + gap)}
                strokeDashoffset={-offset}
                data-route={k}
                data-dim={active !== null && active !== k}
                data-active={active === k}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "touch") hover(k);
                }}
                onPointerLeave={() => hover(null)}
                onClick={() => lock(choose === k ? null : k)}
              />
            );
          })}
        </svg>
        <span>
          <b>{active ? counts[active] : total}</b>
          {active ? pct(counts[active] / total) : t("Turns", "总轮数")}
        </span>
      </div>
      <div>
        {keys.map((k) => (
          <button
            key={k}
            className={s.route}
            type="button"
            data-active={active === k}
            aria-pressed={choose === k}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) hover(k);
            }}
            onBlur={() => hover(null)}
            onPointerEnter={(e) => {
              if (e.pointerType !== "touch") hover(k);
            }}
            onClick={() => {
              lock(choose === k ? null : k);
              hover(null);
            }}
          >
            <i data-route={k} />
            {labels[k]}
            <strong>{counts[k]}</strong>
            <span>{pct(counts[k] / total)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
