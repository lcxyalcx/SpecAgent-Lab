import { useLocale } from "@/components/locale";
import { translate, type Locale } from "@/lib/locale";
import {
  frontierWeights,
  weights,
  type LeaderRow,
  type ScoreWeights,
  type WeightPreset,
} from "@/lib/suite/leaderboard";
import { display } from "./labels";
import styles from "./weighting.module.css";

export type Scoring = {
  preset: WeightPreset | "frontier" | "custom";
  values: ScoreWeights;
  decisions: number;
  frontier: boolean;
};

const components = ["overall", "advanced", "paired"] as const;
const presets = ["standard", "challenge", "core", "custom"] as const;
const color = { overall: "#5e7b9b", advanced: "#bb5b38", paired: "#46816d" };

export function scoringFor(param: string | null, frontier: boolean): Scoring {
  let preset: Scoring["preset"] = frontier
    ? "frontier"
    : param === "core" || param === "challenge"
      ? param
      : "standard";
  let values = preset === "frontier" ? frontierWeights : weights[preset];
  if (param && /^\d{1,3},\d{1,3},\d{1,3}$/.test(param)) {
    const [core, advanced, paired] = param.split(",").map(Number);
    if (core + advanced + paired === 100) {
      preset = "custom";
      values = { overall: core / 100, advanced: advanced / 100, paired: paired / 100 };
    }
  }
  return {
    preset,
    values,
    frontier,
    decisions: frontier ? 128 : values.overall === 1 ? 300 : values.overall === 0 ? 150 : 450,
  };
}

function names(locale: Locale, frontier: boolean) {
  const t = translate(locale);
  return {
    standard: t("Standard", "标准"),
    frontier: t("Standard", "标准"),
    challenge: t("Advanced first", "进阶优先"),
    core: t("Core only", "仅基础题"),
    custom: t("Custom", "自定义"),
    overall: frontier ? t("Turn 4", "第 4 轮") : t("Core", "基础题"),
    advanced: frontier ? t("Turn 7", "第 7 轮") : t("Advanced", "进阶"),
    paired: frontier ? t("Joint pass", "两题均对") : t("Joint pass", "进阶题配对通过率"),
  };
}

export function Weighting({
  scoring,
  choose,
}: {
  scoring: Scoring;
  choose: (value: string) => void;
}) {
  const { locale, t } = useLocale();
  const labels = names(locale, scoring.frontier);
  const modes = scoring.frontier ? (["frontier", "custom"] as const) : presets;
  const percentages = components.map((key) => Math.round(scoring.values[key] * 100));
  const custom = scoring.preset === "custom";
  function adjust(index: number, percent: number) {
    // Absorb changes into the paired weight first. Keep integer percentages summing to 100.
    const preserved = index === 0 ? 1 : 0;
    const next = [...percentages];
    next[index] = percent;
    next[preserved] = Math.min(percentages[preserved], 100 - percent);
    next[3 - index - preserved] = 100 - next[index] - next[preserved];
    choose(next.join(","));
  }
  return (
    <div className={styles.weighting}>
      <div className={styles.options} role="group" aria-label={t("Score weights", "能力分权重")}>
        {modes.map((preset) => (
          <button
            key={preset}
            aria-pressed={preset === scoring.preset}
            onClick={() => choose(preset === "custom" ? percentages.join(",") : preset)}
          >
            {labels[preset]}
          </button>
        ))}
      </div>
      <div className={styles.distribution}>
        <div className={styles.legend}>
          {components.map((key, i) => (
            <div key={key}>
              <span>
                <i style={{ backgroundColor: color[key] }} />
                {labels[key]} <b>{percentages[i]}%</b>
              </span>
              {custom && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  aria-label={labels[key] + t(" weight", "权重")}
                  aria-valuetext={percentages[i] + "%"}
                  value={percentages[i]}
                  style={{ accentColor: color[key] }}
                  onChange={(event) => adjust(i, event.target.valueAsNumber)}
                />
              )}
            </div>
          ))}
        </div>
        {!custom && (
          <div className={styles.bar} aria-hidden>
            {components.map((key, i) => (
              <i key={key} style={{ backgroundColor: color[key], width: percentages[i] + "%" }} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Breakdown({ row, scoring }: { row: LeaderRow; scoring: Scoring }) {
  const { locale, t } = useLocale();
  const labels = names(locale, scoring.frontier);
  const counts = scoring.frontier
    ? { overall: 32, advanced: 32, paired: 32 }
    : { overall: 300, advanced: 90, paired: 30 };
  const rates = row.frontier
    ? { overall: row.frontier.t4, advanced: row.frontier.t7, paired: row.frontier.paired }
    : row.weighted && {
        overall: row.overall,
        advanced: row.weighted.advanced,
        paired: row.weighted.paired,
      };
  if (!rates) return null;
  return (
    <section className={styles.breakdown}>
      <h3>
        <span>
          {t("Ability score", "能力分")} · {labels[scoring.preset]}
        </span>
        <b>{(row.score ?? row.overall * 100).toFixed(2)} / 100</b>
      </h3>
      {components.map((key) => (
        <div key={key}>
          <span>
            <i style={{ backgroundColor: color[key] }} />
            {labels[key]}
          </span>
          <small>
            {Math.round(rates[key] * counts[key])}/{counts[key]}
          </small>
          <span>
            {display(rates[key], key)} × {Math.round(scoring.values[key] * 100)}%
          </span>
          <b>{(100 * rates[key] * scoring.values[key]).toFixed(2)}</b>
        </div>
      ))}
    </section>
  );
}
