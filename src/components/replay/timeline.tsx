import { Check, ChevronLeft, ChevronRight, Minus, Pause, Play, RotateCcw, X } from "lucide-react";
import { translate, type Locale } from "@/lib/locale";
import type { ReplaySide, ReplayTurn } from "@/lib/replay/types";
import s from "./replay.module.css";

type Props = {
  locale: Locale;
  turns: ReplayTurn[];
  index: number;
  go: (i: number) => void;
  playing: boolean;
  toggle: () => void;
  side?: "single" | "team";
};

export function Timeline({ locale, turns, index, go, playing, toggle, side }: Props) {
  const t = translate(locale);
  const last = index === turns.length - 1;
  const PlayIcon = playing ? Pause : last ? RotateCcw : Play;
  const action = playing
    ? t("Pause", "暂停")
    : last
      ? t("Replay from start", "从头播放")
      : t("Play", "播放");
  const label = (row: ReplaySide | null) =>
    !row
      ? "—"
      : row.pass === true
        ? t("correct", "答对")
        : row.pass === false
          ? t("incorrect", "答错")
          : row.route;
  const kinds = side ? [side] : (["single", "team"] as const);
  const scored = turns.some((r) => kinds.some((k) => r[k]?.pass != null));
  const retried = turns.some((r) => kinds.some((k) => r[k]?.fallback));
  return (
    <div className={s.timeline}>
      <div className={s.controls}>
        <button
          disabled={!index}
          aria-label={t("Previous turn", "上一轮")}
          onClick={() => go(index - 1)}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          className={s.play}
          title={action}
          aria-label={action}
          onClick={toggle}
          data-play={playing}
        >
          <PlayIcon size={15} />
        </button>
        <button disabled={last} aria-label={t("Next turn", "下一轮")} onClick={() => go(index + 1)}>
          <ChevronRight size={17} />
        </button>
        <div className={s.key}>
          {scored && !side && <span>{t("Single / team", "单 / 组")}</span>}
          {retried && (
            <span>
              <i />
              {t("Fallback", "兜底")}
            </span>
          )}
        </div>
      </div>
      <div className={s.steps} role="group" aria-label={t("Turns", "对话轮次")}>
        {turns.map((r, i) => {
          const retry = kinds.some((k) => r[k]?.fallback);
          const title = [
            t("Turn ", "第 ") + r.turn + t("", " 轮"),
            ...kinds.map((k) => label(r[k])),
            ...(retry ? [t("Fallback", "兜底")] : []),
          ].join(" · ");
          return (
            <button
              key={r.turn}
              aria-label={title}
              title={title}
              data-step={r.turn}
              aria-current={i === index ? "step" : undefined}
              onClick={() => go(i)}
            >
              <b>{String(r.turn).padStart(2, "0")}</b>
              {scored && (
                <span>
                  {kinds.map((k) => {
                    const ok = r[k]?.pass;
                    const Icon = ok == null ? Minus : ok ? Check : X;
                    return <Icon key={k} size={12} strokeWidth={2.6} data-pass={ok} />;
                  })}
                </span>
              )}
              {retry && <i />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
