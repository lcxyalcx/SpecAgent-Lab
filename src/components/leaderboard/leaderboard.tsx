"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  ArrowDown,
  ArrowUp,
  BookOpenText,
  ChevronRight,
  Download,
  Info,
  Medal,
  Trophy,
} from "lucide-react";
import { useLocale } from "@/components/locale";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { categoryLabels, zhCategoryLabels } from "@/lib/assessment/catalog";
import type { Locale } from "@/lib/locale";
import { rankRows, valueFor, type LeaderRow, type RankMetric } from "@/lib/suite/leaderboard";
import { cloud, csv, series, display, isTime } from "./labels";
import { Trajectory } from "./trajectory";
import styles from "./leaderboard.module.css";

type Column = { id: RankMetric; title: string; note: string };
type Scope = "all" | "local" | "api";

function Rules({ language }: { language: Locale }) {
  const { locale, t } = useLocale();
  return (
    <Dialog>
      <DialogTrigger className={styles.action}>
        <BookOpenText size={16} />
        {t("How we rank", "排名规则")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]">
        <DialogTitle>{t("How we rank", "排名规则")}</DialogTitle>
        <DialogDescription>
          {t(
            "Core 30 · Public catalog regression · sku-replay-v1",
            "Core 30 · 公开商品回归集 · sku-replay-v1",
          )}
        </DialogDescription>
        <div className={styles.notes}>
          <p>
            {t(
              "Every model sees the same user history and full category catalog. Only a valid SKU or NONE for an empty result passes. Each language is ranked separately.",
              "每款模型看到相同的用户历史和完整品类目录。仅接受符合全部要求的商品编号，或无解时的 NONE。中英文题独立排名。",
            )}
          </p>
          <p>
            {t(
              "Overall counts 300 main turns. Each contrast edits one requirement after turn ten. Both answers must be correct for the pair to pass. Contrasts are scored separately.",
              "总通过率基于 300 个主测回合。每题第十轮后只改一个条件，前后都答对才算双过。30 道对照题单独统计。",
            )}
          </p>
          <p>
            {t(
              "Higher rates and lower times rank first. Exact ties share a place and skip the next rank. Ranks reflect point estimates. Small differences may be sampling noise.",
              "通过率越高、耗时越短，排名越靠前。用未舍入值排序，同分并列，后续名次顺延。名次基于点估计，小差异可能源于抽样波动。",
            )}
          </p>
          <p>
            {t(
              "Only complete measured runs qualify. The 4B control is counted once from its original run. The local models ran on an RTX 5060. OpenAI times include network and service latency, with up to four requests in flight. Filter by environment for timing comparisons.",
              "仅收录完整的实测记录。4B 复测对照只取原始批次一次。本地模型运行于 RTX 5060，OpenAI 计时包含网络和服务端耗时，最多四个请求并发。对比速度时请筛选相同运行环境。",
            )}
          </p>
          <div className={styles.links}>
            <a download href={"/benchmark/README" + (locale === "zh" ? ".zh-CN" : "") + ".md"}>
              {t("Protocol", "评测协议")} <Download size={14} />
            </a>
            <a download href={"/benchmark/inputs-" + language + ".jsonl"}>
              {t("Inputs", "模型输入")} <Download size={14} />
            </a>
            <a download href={"/benchmark/gold-" + language + ".jsonl"}>
              {t("Answer keys", "验收金标")} <Download size={14} />
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Model({ row, labels }: { row: LeaderRow; labels: Record<string, string> }) {
  const { t } = useLocale();
  const entry = series[row.size];
  return (
    <Dialog>
      <DialogTrigger className={styles.model} aria-label={t("Inspect ", "查看 ") + entry.name}>
        <span>
          <b>{entry.name}</b>
          <ChevronRight size={14} />
        </span>
        <small>
          {cloud(row) ? "OpenAI API" : t("Local", "本地")} · {entry.detail}
        </small>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]">
        <DialogTitle>{entry.name}</DialogTitle>
        <DialogDescription>
          {row.model} · {row.createdAt.slice(0, 10)}
        </DialogDescription>
        <section className={styles.modelDetail}>
          <h3>{t("Pass rate by category", "各品类通过率")}</h3>
          {Object.entries(row.categories)
            .sort((a, b) => b[1] - a[1])
            .map(([code, rate]) => (
              <div key={code}>
                <span>{labels[code]}</span>
                <span aria-hidden className={styles.track}>
                  <i style={{ width: rate * 100 + "%", backgroundColor: entry.color }} />
                </span>
                <strong>{display(rate, "overall")}</strong>
              </div>
            ))}
        </section>
        <p>
          {t("Correct main turns", "主测答对")} {Math.round(row.overall * 300)}/300 ·{" "}
          {t("Jointly correct pairs", "对照双过")} {Math.round(row.joint * 30)}/30
        </p>
        <p className="text-xs text-stone-600">
          {t("This model is the ", "该模型在原始配对文件中对应 ")}
          <code>{row.size === "4B" || row.size === "mini" ? "large" : "small"}</code>
          {t(" entry in the paired file.", " 字段。")}
        </p>
        <div className={styles.links}>
          <a href={"/benchmark/" + row.file} download>
            <Download size={15} />
            {t("Download raw run", "下载实测记录")}
          </a>
          <Link href="/suite">
            {t("Explore tasks", "查看题目")} <ArrowUpRight size={15} />
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Leaderboard({
  data,
  counts,
}: {
  data: Record<Locale, LeaderRow[]>;
  counts: Record<string, number>;
}) {
  const { locale, t } = useLocale();
  const [chosen, setLanguage] = useState<Locale>();
  const language = chosen ?? locale;
  const [scope, setScope] = useState<Scope>("all");
  const [metric, sort] = useState<RankMetric>("overall");
  const categories = metric.startsWith("category:");
  const models = data[language].filter((r) => scope === "all" || cloud(r) === (scope === "api"));
  const ranked = rankRows(models, metric);
  const labels = locale === "zh" ? zhCategoryLabels : categoryLabels;
  const date = models
    .map((row) => row.createdAt.slice(0, 10))
    .sort()
    .at(-1);
  const summary: Column[] = [
    {
      id: "overall",
      title: t("Overall", "主测通过率"),
      note: t("All 300 main turns", "全部 300 个主测回合"),
    },
    {
      id: "early",
      title: t("T1–5", "前五轮"),
      note: t("First five turns · 150 decisions", "每题第 1–5 轮，共 150 次决策"),
    },
    {
      id: "late",
      title: t("T6–10", "后五轮"),
      note: t("Final five turns · 150 decisions", "每题第 6–10 轮，共 150 次决策"),
    },
    {
      id: "joint",
      title: t("Joint pass", "对照双过"),
      note: t("Both turn ten and the edit correct · 30 pairs", "第十轮与改题都答对，共 30 对"),
    },
    {
      id: "solvable",
      title: t("Match", "有解选对"),
      note: t("Correct product when a match exists · 281 turns", "有解时选对商品，共 281 轮"),
    },
    {
      id: "abstain",
      title: t("No match", "无解拒荐"),
      note: t("Correct abstention when no item qualifies · 19 turns", "无解时正确拒荐，共 19 轮"),
    },
    {
      id: "latency",
      title: t("Mean", "平均耗时"),
      note: t("Mean request time across 300 turns", "300 个主测回合的平均请求耗时"),
    },
    {
      id: "p95",
      title: t("P95", "P95 耗时"),
      note: t("95th percentile of 300 request times", "300 个主测回合耗时的第 95 百分位数"),
    },
  ];
  const byCategory: Column[] = Object.entries(counts).map(([key, n]) => ({
    id: `category:${key}`,
    title: labels[key],
    note: t("Pass rate · " + n + " main turns", "该品类通过率，共 " + n + " 轮主测"),
  }));
  const columns = categories ? byCategory : summary;
  const current = columns.find((c) => c.id === metric)!;
  const timed = isTime(metric);
  const scale = timed ? Math.max(...models.map((r) => valueFor(r, metric))) : 1;
  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <div className={styles.kicker}>
            <Trophy size={15} /> Core 30 <span>/</span> SpecAgent Lab
          </div>
          <h1>{t("Model leaderboard", "模型榜单")}</h1>
          <p>
            {t(
              "One catalog, the same user history, and one final change of mind.",
              "同一份商品目录，同一段用户历史，最后只改一个条件。",
            )}
          </p>
        </div>
        <div className={styles.actions}>
          <Rules language={language} />
          <button className={styles.action} onClick={() => csv(ranked, metric, language)}>
            <Download size={16} />
            {t("Export CSV", "导出 CSV")}
          </button>
        </div>
      </header>

      <section className={styles.panel} aria-label={t("Rankings", "排名")}>
        <div className={styles.controls}>
          <div className={styles.switch} role="group" aria-label={t("Breakdown", "榜单维度")}>
            <button aria-pressed={!categories} onClick={() => sort("overall")}>
              {t("Overall", "综合榜")}
            </button>
            <button aria-pressed={categories} onClick={() => sort(byCategory[0].id)}>
              {t("By category", "品类榜")}
            </button>
          </div>
          <div className={styles.filters}>
            <label>
              {t("Tasks", "题目语言")}
              <select value={language} onChange={(e) => setLanguage(e.target.value as Locale)}>
                <option value="zh">{t("Chinese", "中文")}</option>
                <option value="en">{t("English", "英文")}</option>
              </select>
            </label>
            <label>
              {t("Runtime", "运行环境")}
              <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
                <option value="all">{t("All", "全部")}</option>
                <option value="local">{t("Local", "本地")}</option>
                <option value="api">{t("Cloud API", "云端 API")}</option>
              </select>
            </label>
          </div>
        </div>
        <div className={styles.caption}>
          <label>
            {t("Rank by", "排名依据")}
            <select value={metric} onChange={(e) => sort(e.target.value as RankMetric)}>
              {columns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <p aria-live="polite">
            {current.note} ·{" "}
            {timed ? t("Lower is better", "越低越好") : t("Higher is better", "越高越好")}
          </p>
          <span>
            {models.length} {t("models", "款模型")} · {t("Updated", "更新于")} {date}
          </span>
        </div>
        <table className={styles.table} data-category={categories}>
          <thead>
            <tr>
              <th scope="col">{t("Rank", "排名")}</th>
              <th scope="col">{t("Model", "模型")}</th>
              {columns.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={metric === c.id ? (timed ? "ascending" : "descending") : undefined}
                >
                  <button onClick={() => sort(c.id)} title={c.note}>
                    {c.title}
                    {metric === c.id && (timed ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ranked.map((row) => (
              <tr key={row.model}>
                <td className={styles.rank}>
                  <span data-place={row.rank}>
                    {row.rank <= 3 && <Medal size={18} aria-hidden />}
                    {row.rank}
                  </span>
                </td>
                <th scope="row">
                  <Model row={row} labels={labels} />
                </th>
                {columns.map((c) => {
                  const score = valueFor(row, c.id);
                  const active = metric === c.id;
                  return (
                    <td key={c.id} data-active={active}>
                      <span className={styles.cellLabel}>{c.title}</span>
                      <strong
                        style={
                          categories && !active
                            ? { backgroundColor: "rgba(93, 132, 109, " + score * 0.2 + ")" }
                            : undefined
                        }
                      >
                        {display(score, c.id)}
                      </strong>
                      {active && (
                        <span aria-hidden className={styles.track}>
                          <i style={{ width: (score / scale) * 100 + "%" }} />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className={styles.foot}>
          <Info size={15} />
          <span>
            {t(
              "Select a model for its records. API timing includes network latency. Filter by runtime when comparing speed.",
              "点击模型名可查看分项与原始记录。云端耗时含网络延迟，比较速度时建议选择同一运行环境。",
            )}
          </span>
        </div>
      </section>
      <Trajectory key={scope + language} rows={models} />
    </div>
  );
}
