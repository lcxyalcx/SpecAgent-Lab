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
        "I need a light laptop that lasts the whole train ride.",
        "笔记本要轻。火车上没插座，续航也得长。",
      ),
    },
    replace: {
      icon: ArrowLeftRight,
      note: tr(
        "I’ll use the headphones for meetings. Any style is fine.",
        "耳机要能开会用，不一定得是头戴式。",
      ),
    },
    remove: {
      icon: CircleMinus,
      note: tr("I have an adapter now. Drop the HDMI requirement.", "有转接头了，投影仪不用带 HDMI 接口。"),
    },
    no_match: {
      icon: SearchX,
      note: tr("Can I still get a projector for ¥370?", "买完幕布只剩 370 元，还能买到投影仪吗？"),
    },
    partial: {
      icon: ListChecks,
      note: tr(
        "That monitor has two inputs. Does it also support 4K?",
        "这台显示器有两个输入口，也支持 4K 吗？",
      ),
    },
  };
  const scenarios: Record<string, Card> = {
    "travel-planning": {
      icon: Map,
      note: tr("Can we take the train during our child’s nap?", "想让孩子在新干线上午睡，该买几点的票？"),
    },
    "customer-support": {
      icon: Headset,
      note: tr("Where does the refund go if the gift card expired?", "礼品卡过期了，退货时钱退到哪儿？"),
    },
    "product-requirement-clarification": {
      icon: ClipboardList,
      note: tr("Which returns need a human review?", "哪些退货申请需要人工审核？"),
    },
    "data-analysis": {
      icon: ChartNoAxesCombined,
      note: tr("Conversion fell 18%. Is the new channel to blame?", "转化率降了 18%，是新渠道的原因吗？"),
    },
    "product-recommendation": {
      icon: ShoppingBag,
      note: tr("We have a baby and two cats. Which air purifier should we buy?", "家里有宝宝和两只猫，怎么选空气净化器？"),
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
                ` with at least ${minTurns} turns each. Preview the conversation, then choose a model to test.`,
                `，每题至少 ${minTurns} 轮。可以先预览对话，再选模型测试。`,
              )}
            </p>
              <Link className="ev-link mt-3 inline-flex items-center gap-1" href="/suite" prefetch={false}>
                {tr("Skills covered by each task", "查看各题考查的能力")}
                <ArrowUpRight size={15} aria-hidden />
              </Link>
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
        <section className="ev-news" aria-labelledby="news-heading">
          <h2 id="news-heading">News</h2>
          <time dateTime="2026-12-20">2026.12.20</time>
          <span>
            <Link href="/leaderboard?run=graded" prefetch={false}>Graded 120</Link>
            {tr(" compares single models and ", " 上线，按三档难度对比单模型和")}
            <Link href="/leaderboard?run=graded&board=teams" prefetch={false}>{tr("teams", "模型组合")}</Link>
            {tr(" across three levels, with ", "，头部模型继续使用 ")}
            <Link href="/leaderboard" prefetch={false}>Frontier 100</Link>
            {tr(" reserved for top models.", " 独立排名。")}
          </span>
        </section>
        <section className="ev-scenarios" aria-label={tr("Workflow evaluation", "工作流评测")}>
          <div className="ev-shelf">
            <h2>{tr("Workflow evaluation", "工作流评测")}</h2>
            <span>{tr("Direct answers vs. reviewed drafts", "比较直接回答和草稿校验两种流程")}</span>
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
            <span>{tr("Changing requirements", "看模型能否跟上需求变化")}</span>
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
                    "Save these public tasks for a final check. If you used them for tuning, test on new tasks.",
                    "这组题公开可见，建议留到最后验证。若已用来调试，请换新题复测。",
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
              "Test both workflows on the same tasks. Saved batches appear in Results.",
              "用同一批题比较两种回答方式。保存后可在「评测结果」查看。",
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
