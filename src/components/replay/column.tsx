import Link from "next/link";
import { ArrowUpRight, Check, ChevronDown, CornerDownRight, MoveRight, X } from "lucide-react";
import { ModelMarks } from "@/components/leaderboard/model-marks";
import { translate, type Locale } from "@/lib/locale";
import { recordingHref } from "@/lib/replay/links";
import { price } from "@/lib/replay/metrics";
import type { Replay, ReplayTurn, ReplayCall } from "@/lib/replay/types";
import { elapsed } from "@/lib/runs/turn-path";
import { Select } from "./select";
import s from "./replay.module.css";

function Meter({
  label,
  value,
  n,
  max,
  extra,
}: {
  label: string;
  value: string;
  n: number | null;
  max: number;
  extra?: number | null;
}) {
  const width = max > 0 && n ? Math.min((n / max) * 100, 100) : 0;
  const fraction = n && extra ? Math.min((extra / n) * 100, 100) : 0;
  return (
    <div className={s.meter}>
      <span>{label}</span>
      <strong>{value}</strong>
      <div aria-hidden>
        <i style={{ width: width + "%" }}>
          <b style={{ width: fraction + "%" }} />
        </i>
      </div>
    </div>
  );
}

function Call({ call: c, unit }: { call: ReplayCall; unit: Replay["unit"] }) {
  return (
    <li data-retry={c.fallback}>
      <span>{c.role}</span>
      <div>
        <b>{c.model}</b>
        <div className={s.small}>
          {[
            elapsed(c.ms),
            c.tokens != null ? c.tokens.toLocaleString("en-US") + " tokens" : "",
            c.cost != null ? price(c.cost, unit) : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
        {c.answer && <p dir="auto">{c.answer}</p>}
      </div>
    </li>
  );
}

type Props = {
  data: Replay;
  turn: ReplayTurn;
  side: "single" | "team";
  locale: Locale;
  change: (id: string) => void;
  full: boolean;
  detail: boolean;
};

export function Column({ data, turn, side, locale, change, full, detail }: Props) {
  const t = translate(locale);
  const single = side === "single";
  const kind = single ? t("Single model", "单模型") : t("Model team", "模型组合");
  const models = single ? data.singles : data.teams;
  const label = models.find((m) => m.id === data.query[side])!.label;
  const row = turn[side],
    other = detail ? null : single ? turn.team : turn.single;
  const score = data.scores?.[side];
  const href = single ? data.singleHref : data.teamHref;
  const link = href ? href + "#turn-" + turn.turn : recordingHref(data.query, side, turn.turn);
  const unit = data.unit;
  const cost = (n?: number | null) => price(n, unit);
  const calls = row?.calls ?? [];
  const context = row?.fallback && calls[0]?.answer;
  const first = calls[0]?.pass;
  const outcome =
    first == null || row?.pass == null
      ? t("First answer", "首答")
      : first
        ? row.pass
          ? t("Both calls correct", "两次都答对")
          : t("Correct before fallback", "首答正确，重答错误")
        : row.pass
          ? t("Corrected by fallback", "首答错误，重答正确")
          : t("Both calls incorrect", "两次都答错");
  const verdict = row?.failed
    ? t("Failed", "调用失败")
    : row?.pass === true
      ? t("Correct", "答对")
      : row?.pass === false
        ? t("Incorrect", "答错")
        : null;
  return (
    <article className={s.column} data-side={side} aria-label={kind}>
      <header className={s.heading}>
        <div className={s.split}>
          <span>{kind}</span>
          {!detail && (
            <Link
              href={link}
              prefetch={false}
              aria-label={kind + " · " + t("Run details", "运行详情")}
            >
              {t("Details", "详情")} <ArrowUpRight size={14} />
            </Link>
          )}
        </div>
        <div className={s.model}>
          <ModelMarks name={label} />
          <Select value={data.query[side]} choices={models} label={kind} change={change} model />
        </div>
      </header>
      {!row ? (
        <p className={s.small}>{t("No record at this turn", "本轮无记录")}</p>
      ) : (
        <>
          <div key={"reply" + turn.turn} className={s.reply}>
            <div className={s.split}>
              {verdict ? (
                <span className={s.badge} data-ok={!!row.pass}>
                  {row.pass ? <Check size={14} /> : <X size={14} />}
                  {verdict}
                </span>
              ) : score != null ? (
                <span className={s.score}>
                  {data.scores?.label} <b>{Number((score * 100).toFixed(1))}%</b>
                </span>
              ) : (
                <span>{t("No turn grade", "无逐轮评分")}</span>
              )}
              {row.warnings?.length ? (
                <span className={s.warning}>{row.warnings.join(" · ")}</span>
              ) : null}
            </div>
            <p
              className={s.answer}
              lang={data.query.lang}
              data-compact={row.pass != null}
              data-fold={!full}
              dir="auto"
            >
              {row.answer ||
                (turn.prompt == null ? t("Withheld", "回答未公开") : t("No answer", "无回答"))}
            </p>
          </div>
          <div className={s.route}>
            <div className={s.chain} data-retry={row.fallback}>
              <strong>{row.route}</strong>
              {calls.map((c, i) => (
                <span key={i} data-retry={c.fallback}>
                  {i > 0 && <MoveRight size={15} />} {c.model}
                </span>
              ))}
            </div>
            {row.reason && <p>{row.reason}</p>}
            {context && (
              <p className={s.candidate} data-fold={!full}>
                {first != null && (
                  <>
                    <b data-correct={row.pass}>{outcome}</b> ·{" "}
                  </>
                )}
                {t("First answer", "首答")} {context}
              </p>
            )}
          </div>

          <div className={s.costs}>
            <div className={s.metrics}>
              <Meter
                label={t("Time", "耗时")}
                value={elapsed(row.ms)}
                n={row.ms}
                max={Math.max(row.ms ?? 0, other?.ms ?? 0)}
                extra={row.fallbackMs}
              />
              {unit !== "none" && (
                <Meter
                  label={unit === "usd" ? t("Est. cost", "估算费用") : t("Cost units", "成本单位")}
                  value={cost(row.cost)}
                  n={row.cost}
                  max={Math.max(row.cost ?? 0, other?.cost ?? 0)}
                  extra={row.fallbackCost}
                />
              )}
              <Meter
                label="Tokens"
                value={row.tokens?.toLocaleString("en-US") ?? "—"}
                n={row.tokens ?? null}
                max={Math.max(row.tokens ?? 0, other?.tokens ?? 0)}
              />
            </div>
            <div className={s.extras}>
              <span data-retry={row.fallback}>
                <CornerDownRight size={14} />
                {row.fallback === null
                  ? t("Fallback unknown", "兜底情况未知")
                  : row.fallback
                    ? [
                        t("Incl. fallback", "含兜底"),
                        elapsed(row.fallbackMs ?? null),
                        unit !== "none" ? cost(row.fallbackCost) : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : t("No fallback", "未触发兜底")}
              </span>
              {row.checkMs != null && row.checkMs > 0 && (
                <span>
                  {t("Check", "检查耗时")} {elapsed(row.checkMs)}
                </span>
              )}
            </div>
          </div>
          <div className={s.bottom}>
            {calls.length > 0 && (
              <details open={detail || undefined}>
                <summary>
                  {t("Calls", "调用明细")} · {calls.length}
                  <ChevronDown size={14} />
                </summary>
                <ol>
                  {calls.map((c, i) => (
                    <Call key={i} call={c} unit={unit} />
                  ))}
                </ol>
              </details>
            )}
          </div>
        </>
      )}
    </article>
  );
}
