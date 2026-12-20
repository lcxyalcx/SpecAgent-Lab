"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { useLocale } from "@/components/locale";
import { repository, Signature } from "@/components/app/top-nav";
import type { AiProvider } from "@/lib/ai/catalog";
import { inputGuide } from "@/lib/suite/input-mode";
import type { Series } from "./index-data";
import { useWorkspace } from "./use-workspace";
import { IndexCharts } from "./index-charts";
import { Scout } from "./scout";
import s from "./home.module.css";

const Studio = dynamic(() => import("../studio/studio").then((m) => m.Studio));

function Updates({ releases }: { releases: Series[] }) {
  const { t, locale } = useLocale();
  const [i, setIndex] = useState(0);
  const news = [
    [
      "hybrid",
      t(
        "On Hybrid 120, Qwen3.8-Max got 9 of 77 retries right after GLM-5.2.",
        "Hybrid 120 中，GLM-5.2 有 77 次首答未通过复核，Qwen3.8-Max 接手后答对了 9 次。",
      ),
      "&board=teams#hybrid-routes",
    ],
    [
      "adaptive",
      t(
        "Route 120 compares full conversations with shorter prompts on the same 120 orders.",
        "Route 120 用同一批订单，比较模型自己梳理需求和程序先合并条件的效果。",
      ),
      "&board=teams#adaptive-comparison",
    ],
    [
      "graded",
      t(
        "Graded 120 breaks down performance across three levels of difficulty.",
        "Graded 120 按难度分为三档，可分别查看模型在各档的正确率。",
      ),
      "",
    ],
    [
      "hidden",
      t(
        "Frontier 100 adds a comparison of teams from the same and different providers.",
        "Frontier 100 新增同厂商与跨厂商模型组合的对比结果。",
      ),
      "&board=teams#vendor-comparison",
    ],
  ];
  const retests = releases.flatMap((r) => (r.openaiDate ? [r.openaiDate] : []));
  if (retests.length === 3) {
    news.unshift([
      "hybrid",
      t(
        "Four OpenAI models and their teams join Graded 120, Route 120 and Hybrid 120.",
        "Graded 120、Route 120 和 Hybrid 120 已收录 4 款 OpenAI 模型及其组合的评测结果。",
      ),
      "",
      retests.sort()[2],
    ]);
  }
  const [key, headline, tail, publishedAt] = news[i];
  const date = publishedAt ?? releases.find((x) => x.run === key)!.date;
  return (
    <section aria-label={t("News", "最新动态")} className={s.news}>
      <h2>
        <i />
        {t("News", "动态")}
      </h2>
      <div key={key + tail} aria-live="polite" className={s.headline}>
        <time dateTime={date}>
          {new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          }).format(new Date(date))}
        </time>
        <Link href={"/leaderboard?run=" + key + tail} prefetch={false}>
          {headline}
          <ArrowUpRight size={16} />
        </Link>
      </div>
      <div className={s.pager}>
        <button
          type="button"
          aria-label={t("Previous update", "上一条动态")}
          onClick={() => setIndex((i + news.length - 1) % news.length)}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          type="button"
          aria-label={t("Next update", "下一条动态")}
          onClick={() => setIndex((i + 1) % news.length)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </section>
  );
}

function Guide({ releases }: { releases: Series[] }) {
  const { t, locale } = useLocale();
  const summaries: Record<string, string> = {
    hybrid: t(
      "How many errors does a second model catch? See how often a retry works and what it costs.",
      "首答未通过复核时，另一个模型能改对多少次？多花多少时间和费用？",
    ),
    hidden: t(
      "A hidden test for leading models. Each order has up to 1,024 possible combinations.",
      "面向头部模型的隐藏题集，每道题最多有 1,024 种组合。",
    ),
    graded: t(
      "From a single item to a two-item order, compare three levels of difficulty.",
      "从选一件商品到搭配两件商品，比较模型在三档难度下的正确率。",
    ),
    adaptive: t(
      "Compare full conversations and condensed prompts, including the time spent on discarded drafts.",
      "比较两种输入方式下，单模型和不同路由方案的正确率、耗时与费用。",
    ),
  };
  const rules = [
    [
      t("What counts as a correct answer?", "怎样算答对？"),
      t(
        "An order changes over several turns. The final selection must meet every remaining constraint and win the specified tie-breaks. A model can answer NONE only if no selection is possible. The task view shows the original instructions and the expected choice for public orders.",
        "用户可以修改预算、到货期限等要求。模型要按最后生效的条件筛选商品，再按题目指定的顺序比较价格、到货时间等，选出最优方案。只有无解时，回答 NONE 才算正确。",
      ),
    ],
    [
      t("How are models and teams compared?", "单模型与模型组合如何比较？"),
      t(
        "Each entry answers every order independently three times. We average the three scores for each order and give all orders equal weight. Compare entries within one test set. A compact entry receives the latest constraints and all choices in a shorter prompt.",
        "同一题集内，每个模型或组合都独立作答三次。每题取三次的平均分，所有题权重相同。不同题集分别排名。",
      ),
    ],
    ...(locale === "zh"
      ? [
          [
            "“逐轮要求”和“最终条件”有什么区别？",
            inputGuide +
              "例如，预算从 53 改为 21，前者保留两条要求，后者只列出新上限 21。两种方式都一次提交，只评最后的选择。L2 的“最终条件”还会列出含运费的总价。",
          ],
        ]
      : []),
    [
      t("What do time and cost include?", "耗时和费用如何计算？"),
      t(
        "For the two routing studies, timing includes local checks and every sequential call. We price reported input and output tokens at the published model rates, including discarded drafts and fallback answers. Your provider may bill differently.",
        "Route 120 和 Hybrid 120 的耗时包括整理输入、调用模型和检查答案的时间。费用按厂商公开单价和实际输入、输出的 token 数估算。触发兜底时，首答和重答都计入总耗时和费用。",
      ),
    ],
    [
      t("How reliable are the rankings?", "如何判断分差是否可靠？"),
      t(
        "On Hybrid 120, we resample whole orders 20,000 times within language and difficulty. All three runs and all entries stay together. The leaderboard reports paired 95% intervals so you can check if a difference is distinguishable from zero.",
        "以 Hybrid 120 为例，我们按语言和难度分组，随机重复抽样 20,000 次。每次抽到一道题，都保留各方案在这道题上的三次作答。如果正确率差值的 95% 置信区间包含 0，现有结果还不足以判断哪个方案更准。",
      ),
    ],
  ];
  return (
    <>
      <section id="benchmarks" className={s.guide}>
        <div>
          <h2>{t("Benchmarks", "测试集")}</h2>
          <Link href="/suite" prefetch={false}>
            {t("Explore the task library", "查看能力覆盖")} <ArrowRight size={16} />
          </Link>
        </div>
        <div className={s.directory}>
          {releases.map((r) => (
            <Link href={"/leaderboard?run=" + r.run} prefetch={false} key={r.run}>
              <h3>{r.label}</h3>
              <p>{summaries[r.run]}</p>
              <ArrowUpRight size={19} />
            </Link>
          ))}
        </div>
      </section>
      <section id="method" className={s.guide}>
        <div>
          <h2>{t("Methodology", "评测方法")}</h2>
          <a
            href={
              repository +
              "/blob/main/public/benchmark/README" +
              (locale === "zh" ? ".zh-CN" : "") +
              ".md"
            }
            target="_blank"
            rel="noreferrer"
          >
            {t("Data and protocols", "数据与协议")} <ArrowUpRight size={16} />
          </a>
        </div>
        <div className={s.rules}>
          {rules.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Plus size={18} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className={s.footer}>
        <Signature />
        <nav aria-label={t("Resources", "更多资源")}>
          <a href="#dataset">{t("Task library", "任务库")}</a>
          <Link href="/playground" prefetch={false}>
            {t("Playground", "试用台")}
          </Link>
          <Link href="/benchmark" prefetch={false}>
            {t("Batch testing", "批量测试")}
          </Link>
          <Link href="/dashboard" prefetch={false}>
            {t("Results", "评测结果")}
          </Link>
          <a
            href={
              repository + "/blob/main/docs/" + (locale === "zh" ? "zh/" : "") + "leaderboard.md"
            }
            target="_blank"
            rel="noreferrer"
          >
            {t("Research notes", "实验报告")} ↗
          </a>
        </nav>
      </footer>
    </>
  );
}

function Mark({ children }: { children: string }) {
  return (
    <em>
      {children}
      <svg viewBox="0 0 280 18" preserveAspectRatio="none" aria-hidden>
        <path
          d="M3 15Q108 -1 277 9Q173 3 54 15"
          fill="none"
          strokeLinecap="round"
          strokeWidth="3"
          stroke="currentColor"
          pathLength="1"
        />
      </svg>
    </em>
  );
}

export function HomePage({
  defaultProvider,
  releases,
}: {
  defaultProvider: AiProvider;
  releases: Series[];
}) {
  const { t, locale } = useLocale();
  const workspace = useWorkspace();
  if (workspace) return <Studio defaultProvider={defaultProvider} />;
  return (
    <div className={s.page} data-index="" id="top">
      <section className={s.hero}>
        <div className={s.copy}>
          <h1>
            {locale === "zh" ? (
              <>
                多轮对话中的
                <br />
                <Mark>智能体</Mark>评测
              </>
            ) : (
              <>
                Evaluating agents in
                <br />
                <Mark>multi-turn</Mark> conversations
              </>
            )}
          </h1>
          <p>
            {t(
              "Compare accuracy, response time and cost as people change their requirements mid-conversation.",
              "用户反复修改要求时，单模型和模型组合的正确率、响应时间与费用有何差异？",
            )}
          </p>
          <div className={s.ctas}>
            <a href="#index" className={s.primary}>
              {t("View rankings", "查看榜单")}
              <ArrowRight size={17} />
            </a>
            <a href="#dataset">{t("Browse tasks", "浏览题库")}</a>
          </div>
        </div>
        <Scout />
      </section>
      <Updates releases={releases} />
      <IndexCharts releases={releases} />
      <Guide releases={releases} />
    </div>
  );
}
