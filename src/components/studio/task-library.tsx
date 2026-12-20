import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import { useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Search,
  X,
  MessageSquareQuote,
  Eye,
  TrainFront,
  Headset,
  ClipboardList,
  ChartLine,
  ShoppingBag,
  ListPlus,
  Replace,
  ListMinus,
  CircleSlash,
  CircleDashed,
  type LucideIcon,
} from "lucide-react";

import type { Change, EvalCase } from "@/lib/assessment/types";
import { getBenchmarkTasks, type BenchmarkTaskDefinition } from "@/lib/benchmark/tasks";
import {
  getBenchmarkCategories,
  formatCategory,
  MAX_BENCHMARK_TASKS,
} from "@/lib/benchmark/task-categories";

import { Action, Panel, Popup } from "./ui";
import type { RunScope } from "./run";
import "./library.css";

import type { Locale, translate } from "@/lib/locale";
type Task = EvalCase | BenchmarkTaskDefinition;
const categoryIcons: Record<string, LucideIcon> = {
  "travel-planning": TrainFront,
  "customer-support": Headset,
  "product-requirement-clarification": ClipboardList,
  "data-analysis": ChartLine,
  "product-recommendation": ShoppingBag,
  add: ListPlus,
  replace: Replace,
  remove: ListMinus,
  no_match: CircleSlash,
  partial: CircleDashed,
};
function getExamples(tr: ReturnType<typeof translate>) {
  const abilities: Record<Change, string> = {
    add: tr("The laptop also needs all-day battery life.", "笔记本要轻，电池还得撑一整天。"),
    replace: tr(
      "Any headphones will do if the mic is clear.",
      "耳机不一定要头戴式，开会收音清楚就行。",
    ),
    remove: tr("I bought an adapter. We can skip HDMI.", "买了转接头，投影仪不用带 HDMI 了。"),
    no_match: tr("Can I get a projector for ¥370?", "只剩 370 元，买得到投影仪吗？"),
    partial: tr("It has two inputs. Does it support 4K?", "有两个输入口，也支持 4K 吗？"),
  };
  const scenarios: Record<string, string> = {
    "travel-planning": tr(
      "Can we take the train during our child’s nap?",
      "想让孩子在车上午睡，该买几点的票？",
    ),
    "customer-support": tr(
      "My gift card expired. How do I get a refund?",
      "礼品卡过期了，退货时钱退到哪儿？",
    ),
    "product-requirement-clarification": tr(
      "Which returns need a human review?",
      "哪些退货申请需要人工审核？",
    ),
    "data-analysis": tr(
      "Did the new channel hurt conversion?",
      "转化率降了 18%，是新渠道的原因吗？",
    ),
    "product-recommendation": tr(
      "Which air purifier works best with two cats?",
      "家里有宝宝和两只猫，怎么选空气净化器？",
    ),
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
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="ev-search ev-find" role="search">
      <Search size={16} aria-hidden />
      <input
        type="search"
        ref={input}
        value={value}
        aria-label={tr("Search tasks", "搜索任务")}
        placeholder={
          home
            ? tr("Search tasks or IDs", "搜索题目或编号")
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
          onClick={() => {
            onSearch("");
            input.current?.focus();
          }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

function CategoryLink({
  category,
  href,
  title,
  count,
  example,
}: {
  category: string;
  href: string;
  title: string;
  count: number;
  example: string;
}) {
  const { locale } = useLocale();
  const { countLabel } = studioLabels(locale);
  const Icon = categoryIcons[category] ?? ClipboardList;

  return (
    <a href={href} className="ev-category">
      <Icon size={19} aria-hidden />
      <strong>{title}</strong>
      <span className="ev-category-count">{countLabel(count, "task")}</span>
      <ArrowRight size={15} aria-hidden />
      <span className="ev-description">
        <span>{example}</span>
      </span>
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
            <button
              className="ev-task-name"
              onClick={() => choose(t)}
              aria-haspopup="dialog"
              title={tr("Preview ", "预览 ") + t.title}
            >
              <strong>
                <span className="sr-only">{tr("Preview ", "预览 ")}</span>
                {t.title}
                <Eye className="ev-preview" size={15} aria-hidden />
              </strong>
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

  const { abilities, scenarios, changes } = getExamples(tr);
  const benchmarkTaskLibrary = getBenchmarkTasks(locale);
  const benchmarkCategories = getBenchmarkCategories(locale);
  const [task, preview] = useState<Task>();
  const [examples, setExamples] = useState(false);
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
  const scenarioTitle = tr("Workflow evaluation", "工作流评测");
  const shopTitle = tr("Shopping assistant", "购物助手");
  const title = shop ? shopTitle : scenarioTitle;
  const range = change ? changeLabels[change] : tr("All types", "全部类型");
  const listProps = { choose: preview, create };
  const minTurns = Math.min(
    ...cases.map((c) => c.turns.length),
    ...benchmarkTaskLibrary.map((task) => task.followUpTurns.length + 1),
  );
  if (home && !query)
    return (
      <div className="ev-library" data-examples={examples}>
        <section className="ev-intro">
          <div className="ev-intro-copy">
            <h1>
              {tr("Task ", "")}
              <em>
                {tr("library", "任务库")}
                <svg viewBox="0 0 180 14" preserveAspectRatio="none" aria-hidden>
                  <path
                    d="M2 11Q80 -2 178 7 Q101 4 31 11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    pathLength="1"
                  />
                </svg>
              </em>
            </h1>
            <p>
              {countLabel(cases.length + benchmarkTaskLibrary.length, "task")}
              {tr(` · ${minTurns}+ turns each`, ` · 每题至少 ${minTurns} 轮`)}
            </p>
            <div className="ev-library-tools">
              <button type="button" aria-pressed={examples} onClick={() => setExamples(!examples)}>
                <MessageSquareQuote size={15} aria-hidden />
                {examples ? tr("Hide examples", "收起例句") : tr("Show examples", "显示例句")}
              </button>
              <Link className="ev-link" href="/suite" prefetch={false}>
                {tr("Skills", "能力覆盖")}
                <ArrowUpRight size={15} aria-hidden />
              </Link>
            </div>
          </div>
          <button
            className="ev-scout"
            onClick={demo}
            aria-label={tr("Scout · Open sample shopping report", "小谱 · 查看购物示例报告")}
          >
            <span>
              {tr("Sample report", "示例报告")}
              <ArrowUpRight size={15} />
            </span>
            <i aria-hidden="true" />
          </button>
        </section>
        <section aria-label={scenarioTitle} className="ev-catalog">
          <div className="ev-shelf">
            <h2>{scenarioTitle}</h2>
            <a href={scenarioUrl("all")}>
              {tr("All", "全部")} {countLabel(benchmarkTaskLibrary.length, "task")}
              <ArrowRight size={15} aria-hidden />
            </a>
          </div>
          <div className="ev-directory">
            {benchmarkCategories.map(({ id, label, tasks }) => (
              <CategoryLink
                key={id}
                category={id}
                title={label}
                example={scenarios[id] ?? tasks[0].title}
                count={tasks.length}
                href={scenarioUrl(id)}
              />
            ))}
          </div>
        </section>
        <section aria-label={shopTitle} className="ev-catalog">
          <div className="ev-shelf">
            <h2>{shopTitle}</h2>
            <a href={shopUrl("all")}>
              {tr("All", "全部")} {countLabel(cases.length, "task")}
              <ArrowRight size={15} aria-hidden />
            </a>
          </div>
          <div className="ev-directory">
            {changes.map((key) => (
              <CategoryLink
                key={key}
                category={key}
                title={changeLabels[key]}
                example={abilities[key]}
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
                    "Use these tasks for tuning. Every turn must pass.",
                    "开发集用于调试，每轮都答对才算通过。",
                  )
                : tr(
                    "Reserve these public tasks for a final check. If used for tuning, test on fresh tasks.",
                    "留出集用于复测。若已用这批题调试，请另选新题。",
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
                      : shopTitle,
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
              "Compare direct answers with reviewed drafts. Saved runs appear in Results.",
              "比较直接回答和复核后的回答。保存后可在「评测结果」查看。",
            )}
          </p>
          {others.length > 0 && others.length <= MAX_BENCHMARK_TASKS && (
            <Link
              href={
                group && !query
                  ? "/benchmark?category=" + group.id
                  : "/benchmark?tasks=" + others.map((t) => t.id).join(",")
              }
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
      <Tasks items={selected} title={home ? shopTitle : range} {...listProps} />
      <Tasks
        items={others}
        title={home ? scenarioTitle : (group?.label ?? tr("All domains", "全部领域"))}
        {...listProps}
      />
      {task && <Preview task={task} create={create} close={() => preview(undefined)} />}
    </>
  );
}
