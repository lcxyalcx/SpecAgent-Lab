import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CirclePlus,
  CircleMinus,
  ArrowLeftRight,
  SearchX,
  ListChecks,
  Map,
  Headset,
  ClipboardList,
  ChartNoAxesCombined,
  ShoppingBag,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";

import type { Change, EvalCase } from "@/lib/assessment/types";
import { getBenchmarkTasks, type BenchmarkTaskDefinition } from "@/lib/benchmark/tasks";
import { getBenchmarkCategories, formatCategory, MAX_BENCHMARK_TASKS } from "@/lib/benchmark/task-categories";

import { Action, Panel, Popup } from "./ui";
import type { RunScope } from "./run";
import "./library.css";

import type { Locale, translate } from "@/lib/locale";
type Task = EvalCase | BenchmarkTaskDefinition;
type Card = { icon: LucideIcon; note: string };
function getCards(tr: ReturnType<typeof translate>) {
  const abilities: Record<Change, Card> = {
    add: {
      icon: CirclePlus,
      note: tr(
        "Find a light laptop, then factor in battery life.",
        "先挑一台轻便的笔记本，再加入续航要求。",
      ),
    },
    replace: {
      icon: ArrowLeftRight,
      note: tr(
        "Switch from over-ear headphones to a headset for calls.",
        "把头戴式的要求换成通话清晰。",
      ),
    },
    remove: {
      icon: CircleMinus,
      note: tr("An adapter makes the HDMI port optional.", "已有转接头，不再要求自带 HDMI 接口。"),
    },
    no_match: {
      icon: SearchX,
      note: tr("Handle a budget below the cheapest option.", "预算低于最低价，还能推荐吗？"),
    },
    partial: {
      icon: ListChecks,
      note: tr(
        "Catch a missing feature on an otherwise good fit.",
        "核对看似合适的商品还缺哪项功能。",
      ),
    },
  };
  const scenarios: Record<string, Card> = {
    "travel-planning": {
      icon: Map,
      note: tr("Adjust a family trip after a flight change.", "航班改签后，重新安排全家行程。"),
    },
    "customer-support": {
      icon: Headset,
      note: tr("Work out a refund for a gift card purchase.", "用礼品卡付款，退款该怎么处理？"),
    },
    "product-requirement-clarification": {
      icon: ClipboardList,
      note: tr("Define when a return needs a human review.", "明确哪些退货申请需要人工审核。"),
    },
    "data-analysis": {
      icon: ChartNoAxesCombined,
      note: tr("Trace a conversion drop to its source.", "找到转化率下降的原因。"),
    },
    "product-recommendation": {
      icon: ShoppingBag,
      note: tr("Choose an air purifier for a home with pets.", "给养宠物的家庭挑一台空气净化器。"),
    },
  };
  const changes = Object.keys(abilities) as Change[];
  return { abilities, scenarios, changes };
}
function getLevels(tr: ReturnType<typeof translate>) {
  return { easy: tr("Easy", "简单"), medium: tr("Medium", "中等"), hard: tr("Hard", "困难") };
}
const shopUrl = (change: string, split = "dev") => "#dataset/shop/" + change + "/" + split;
const scenarioUrl = (key: string) => "#dataset/scenario/" + key;

export function LibrarySearch({
  value,
  onSearch,
  home,
}: {
  value: string;
  onSearch: (s: string) => void;
  home: boolean;
}) {
  const { locale } = useLocale();
  const { tr } = studioLabels(locale);

  return (
    <label className="ev-search ev-find">
      <Search size={16} aria-hidden />
      <input
        type="search"
        value={value}
        aria-label={tr("Search tasks", "搜索任务")}
        placeholder={
          home
            ? tr("Search tasks, topics or IDs", "搜索题目、类型或编号")
            : tr("Search this list", "在当前列表搜索")
        }
        onChange={(e) => onSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onSearch("");
        }}
      />
      {value && (
        <button
          type="button"
          aria-label={tr("Clear search", "清空搜索")}
          onClick={() => onSearch("")}
        >
          <X size={14} />
        </button>
      )}
    </label>
  );
}

function TaskCard({
  href,
  title,
  count,
  card,
}: {
  href: string;
  title: string;
  count: number;
  card: Card;
}) {
  const { locale } = useLocale();
  const { countLabel } = studioLabels(locale);

  const Icon = card.icon;
  return (
    <a href={href} className="ev-category">
      <span>
        <Icon size={23} strokeWidth={1.65} aria-hidden />
        <span>{countLabel(count, "task")}</span>
      </span>
      <strong>{title}</strong>
      <span className="ev-description">{card.note}</span>
    </a>
  );
}

function matches(task: Task, query: string, locale: Locale) {
  const { categoryLabels, changeLabels, splits } = studioLabels(locale);
  const fields =
    "change" in task
      ? [
          changeLabels[task.change],
          categoryLabels[task.turns[0].target.category],
          splits[task.split],
          ...task.turns.map((t) => t.prompt),
        ]
      : [
          formatCategory(task.category, locale),
          task.userGoal,
          task.initialPrompt,
          ...task.followUpTurns,
        ];
  const haystack = [task.title, task.id, ...fields].join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((term) => haystack.includes(term));
}

type Create = (selection: { task?: EvalCase; scope?: RunScope }) => void;

function Tasks({
  items,
  title,
  choose,
  create,
}: {
  items: Task[];
  title: string;
  choose: (task: Task) => void;
  create: Create;
}) {
  const { locale } = useLocale();
  const { categoryLabels, changeLabels, splits, countLabel, tr } = studioLabels(locale);

  if (!items.length) return null;
  return (
    <Panel className="ev-task-list" title={title + " · " + countLabel(items.length, "task")}>
      {items.map((t) => {
        const shop = "change" in t;
        return (
          <div key={t.id} className="ev-task-row">
            <button className="ev-task-name" onClick={() => choose(t)}>
              <strong>{t.title}</strong>
              <span>
                {shop
                  ? changeLabels[t.change] +
                    " · " +
                    categoryLabels[t.turns[0].target.category] +
                    " · " +
                    splits[t.split]
                  : formatCategory(t.category, locale) + " · " + getLevels(tr)[t.difficulty]}
              </span>
            </button>
            <button
              onClick={() => choose(t)}
              className="ev-link ev-preview"
              aria-label={tr("Preview ", "预览 ") + t.title}
            >
              {tr("Preview", "预览")}
            </button>
            {shop ? (
              <Action
                onClick={() => create({ task: t })}
                aria-label={tr("Run ", "运行 ") + t.title}
              >
                {tr("Run", "运行")}
                <ArrowRight size={14} />
              </Action>
            ) : (
              <Link
                className="ev-btn"
                prefetch={false}
                href={"/benchmark?task=" + encodeURIComponent(t.id)}
                aria-label={tr("Run ", "运行 ") + t.title}
              >
                {tr("Run", "运行")}
                <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
        );
      })}
    </Panel>
  );
}

function Preview({ task, close, create }: { task: Task; close: () => void; create: Create }) {
  const { locale } = useLocale();
  const { changeLabels, splits, queryLabel, turnLabel, tr } = studioLabels(locale);

  return (
    <Popup title={task.title} close={close}>
      {"change" in task ? (
        <>
          <p className="ev-muted">
            {task.id} · {splits[task.split]} · {changeLabels[task.change]}
          </p>
          {task.turns.map(({ prompt, target }, i) => (
            <div className="ev-box" key={i}>
              <b>{turnLabel(i + 1)}</b>
              <p>{prompt}</p>
              <p className="ev-muted">
                {tr("Requirements ·", "要求 ·")} {queryLabel(target)}
              </p>
            </div>
          ))}
          <Action
            primary
            onClick={() => {
              close();
              create({ task });
            }}
          >
            {tr("Run this task", "运行此题")}
          </Action>
        </>
      ) : (
        <>
          <p className="ev-muted">
            {formatCategory(task.category, locale)} · {getLevels(tr)[task.difficulty]} · {task.id}
          </p>
          {[task.initialPrompt, ...task.followUpTurns].map((prompt, i) => (
            <div key={i} className="ev-box">
              <b>{turnLabel(i + 1)}</b>
              <p>{prompt}</p>
            </div>
          ))}
          <p>{task.expectedOutcome}</p>
          <Link
            prefetch={false}
            className="ev-btn ev-primary"
            href={"/benchmark?task=" + encodeURIComponent(task.id)}
          >
            {tr("Set up this task", "配置此题")}
            <ArrowUpRight size={16} />
          </Link>
        </>
      )}
    </Popup>
  );
}

type LibraryProps = {
  cases: EvalCase[];
  create: Create;
  path: string;
  query: string;
  reset: () => void;
  demo: () => void;
};
export function TaskLibrary({ cases, create, path, query, reset, demo }: LibraryProps) {
  const { locale } = useLocale();
  const { changeLabels, splits, countLabel, tr } = studioLabels(locale);

  const { abilities, scenarios, changes } = getCards(tr);
  const benchmarkTaskLibrary = getBenchmarkTasks(locale);
  const benchmarkCategories = getBenchmarkCategories(locale);
  const [task, preview] = useState<Task>();
  const [, family, slug, partition] = path.split("/");
  const shop = family === "shop";
  const classic = family === "scenario";
  const home = !shop && !classic;
  const split = partition === "holdout" ? "holdout" : "dev";
  const change = changes.find((k) => k === slug);
  const group = benchmarkCategories.find((g) => g.id === slug);
  const pool = cases.filter((c) => !shop || !change || change === c.change);
  const selected = classic
    ? []
    : pool.filter((c) => (home || c.split === split) && matches(c, query, locale));
  const others = shop
    ? []
    : (group?.tasks ?? benchmarkTaskLibrary).filter((t) => matches(t, query, locale));
  const title = shop
    ? tr("Shopping assistant", "购物助手")
    : tr("Real-world scenarios", "应用场景");
  const range = change ? changeLabels[change] : tr("All types", "全部类型");
  const listProps = { choose: preview, create };
  const minTurns = Math.min(
    ...cases.map((c) => c.turns.length),
    ...benchmarkTaskLibrary.map((task) => task.followUpTurns.length + 1),
  );
  if (home && !query)
    return (
      <div className="ev-library">
        <section className="ev-intro">
          <div className="ev-intro-copy">
            <h1>{tr("Choose a task", "选择任务")}</h1>
            <p>
              {countLabel(cases.length + benchmarkTaskLibrary.length, "task")}
              {tr(
                `, ${minTurns}+ turns each. Compare agent workflows or check shopping decisions against the catalog.`,
                `，每题至少 ${minTurns} 轮。可以对比两种智能体工作流，也可以按商品目录核验选品。`,
              )}
            </p>
              <Link className="ev-link mt-3 inline-flex items-center gap-1" href="/suite" prefetch={false}>
                {tr("Explore coverage and compare models", "进入评测中心，查看能力覆盖与模型对照")}
                <ArrowUpRight size={15} aria-hidden />
              </Link>
          </div>
          <button
            className="ev-scout"
            onClick={demo}
            aria-label={tr("Scout · Open sample shopping report", "小谱 · 查看购物示例报告")}
          >
            <span>
              {tr("Shopping sample", "购物示例")}
              <ArrowUpRight size={15} />
            </span>
            <i aria-hidden="true" />
          </button>
        </section>
        <section className="ev-news" aria-labelledby="news-heading">
          <h2 id="news-heading">News</h2>
          <time dateTime="2026-12-20">2026.12.20</time>
          <span>
            {tr("Core 30 now ranks four GPT-6 models and three cascades on separate ", "Core 30 新增 GPT-6 系列实测，四款模型与三组协作方案分别进入")}
            <Link href="/leaderboard" prefetch={false}>{tr("single-model", "单模型榜")}</Link>
            {tr(" and ", "和")}
            <Link href="/leaderboard?board=teams" prefetch={false}>{tr("model team", "模型组合榜")}</Link>
            {tr(" leaderboards.", "。")}
          </span>
        </section>
        <section className="ev-scenarios" aria-label={tr("Workflow evaluation", "工作流评测")}>
          <div className="ev-shelf">
            <h2>{tr("Workflow evaluation", "工作流评测")}</h2>
            <span>{tr("Single agent vs. draft and verify", "单代理与草稿加校验")}</span>
            <a href={scenarioUrl("all")}>
              {tr("View all", "查看全部")} {countLabel(benchmarkTaskLibrary.length, "task")}{" "}
              <ArrowRight size={15} />
            </a>
          </div>
          <div className="ev-category-grid">
            {benchmarkCategories.map(({ id, label, tasks }) => (
              <TaskCard key={id} title={label}
                card={scenarios[id] ?? { icon: ClipboardList, note: tasks[0].title }}
                count={tasks.length} href={scenarioUrl(id)} />
            ))}
          </div>
        </section>
        <section aria-label={tr("Shopping assistant", "购物助手")}>
          <div className="ev-shelf">
            <h2>{tr("Shopping assistant", "购物助手")}</h2>
            <span>{tr("By capability", "按能力")}</span>
            <a href={shopUrl("all")}>
              {tr("View all", "查看全部")} {countLabel(cases.length, "task")}{" "}
              <ArrowRight size={15} />
            </a>
          </div>
          <div className="ev-category-grid">
            {changes.map((key) => (
              <TaskCard
                key={key}
                title={changeLabels[key]}
                card={abilities[key]}
                count={cases.filter((t) => t.change === key).length}
                href={shopUrl(key)}
              />
            ))}
          </div>
        </section>
      </div>
    );

  return (
    <>
      <div className="ev-library-heading">
        {home ? (
          <Action quiet onClick={reset}>
            <ArrowLeft size={15} />
            {tr("Back to library", "返回任务库")}
          </Action>
        ) : (
          <a href="#dataset" className="ev-link">
            <ArrowLeft size={15} />
            {tr("Back to library", "返回任务库")}
          </a>
        )}
        <h1>{home ? tr("Search results", "搜索结果") : title}</h1>
        {home && <span role="status">{countLabel(selected.length + others.length, "result")}</span>}
      </div>
      {!home && (
        <nav className="ev-library-types" aria-label={tr("Task categories", "任务分类")}>
          {shop
            ? [undefined, ...changes].map((k) => (
                <a
                  key={k ?? "all"}
                  aria-current={k === change ? "page" : undefined}
                  href={shopUrl(k ?? "all", split)}
                >
                  {k ? changeLabels[k] : tr("All types", "全部类型")}
                </a>
              ))
            : [undefined, ...benchmarkCategories].map((g) => (
                <a
                  key={g?.id ?? "all"}
                  aria-current={g === group ? "page" : undefined}
                  href={scenarioUrl(g?.id ?? "all")}
                >
                  {g?.label ?? tr("All domains", "全部领域")}
                </a>
              ))}
        </nav>
      )}
      {shop && (
        <div className="ev-library-range">
          <div>
            <nav aria-label={tr("Dataset split", "数据分区")}>
              {Object.entries(splits).map(([k, label]) => (
                <a
                  href={shopUrl(change ?? "all", k)}
                  key={k}
                  aria-current={k === split ? "page" : undefined}
                >
                  {label} {pool.filter((c) => c.split === k).length}
                </a>
              ))}
            </nav>
            <p className="ev-muted">
              {split === "dev"
                ? tr(
                    "Use these tasks to tune your setup. A pass requires all turns to be correct.",
                    "用开发集调试方案。每轮都正确才算通过。",
                  )
                : tr(
                    "Reserve these tasks for evaluation. If you tune on them, verify the change on new tasks.",
                    "留出集用于验证。若根据这些题调整过方案，请换新题复测。",
                  )}
            </p>
          </div>
          <Action
            primary
            disabled={!selected.length}
            onClick={() =>
              create({
                scope: {
                  label: query
                    ? range + tr(" · Search results", " · 搜索结果")
                    : change
                      ? range
                      : tr("Shopping assistant", "购物助手"),
                  caseIds: selected.map((t) => t.id),
                },
              })
            }
          >
            {selected.length
              ? tr("Run ", "运行 ") + countLabel(selected.length, "task")
              : tr("No tasks found", "没有匹配的任务")}
            <ArrowRight size={15} />
          </Action>
        </div>
      )}
      {classic && (
        <div className="ev-library-range">
          <p className="ev-muted">
            {tr(
              "Compare direct answers with drafts checked by a verifier. Open Results to review saved batches.",
              "对比直接回答与草稿校验两种流程。已保存的批次可在「评测结果」查看。",
            )}
          </p>
          {others.length > 0 && others.length <= MAX_BENCHMARK_TASKS && (
            <Link
              href={group && !query ? "/benchmark?category=" + group.id : "/benchmark?tasks=" + others.map(t => t.id).join(",")}
              prefetch={false}
              className="ev-btn ev-primary"
            >
              {tr("Run ", "运行 ")}
              {countLabel(others.length, "task")}
              <ArrowUpRight size={15} />
            </Link>
          )}
        </div>
      )}
      {!selected.length && !others.length && (
        <div className="ev-empty">
          {tr("No matching tasks.", "没有找到符合条件的任务。")}{" "}
          {query && (
            <Action quiet onClick={reset}>
              {tr("Clear search", "清空搜索")}
            </Action>
          )}
        </div>
      )}
      <Tasks
        items={selected}
        title={home ? tr("Shopping assistant", "购物助手") : range}
        {...listProps}
      />
      <Tasks
        items={others}
        title={
          home
            ? tr("Real-world scenarios", "应用场景")
            : (group?.label ?? tr("All domains", "全部领域"))
        }
        {...listProps}
      />
      {task && <Preview task={task} create={create} close={() => preview(undefined)} />}
    </>
  );
}
