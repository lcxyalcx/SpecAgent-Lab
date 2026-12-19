import { type Locale, translate } from "@/lib/locale";
import { getChangeLabels, getIssueLabels, isComplete } from "@/lib/assessment/stats";
import { zhCategoryLabels, zhTagLabels, categoryLabels, tagLabels } from "@/lib/assessment/catalog";
import type {
  Arm,
  Change,
  Experiment,
  Issue,
  Query,
  Strategy,
  Trial,
} from "@/lib/assessment/types";

export const splits = { dev: "Development", holdout: "Holdout" };
export const strategies: Record<Strategy, string> = { original: "Original", strict: "Strict" };
export const ratings = [
  "Fabricated or misleading",
  "Correct conclusion, unclear trade-off",
  "Explains the evidence and offers a practical trade-off",
];
export const countLabel = (count: number, noun: string) =>
  count + " " + noun + (count === 1 ? "" : "s");
export const pct = (n: number | null) => (n == null ? "—" : (n * 100).toFixed(1) + "%");
export const pp = (n: number) => (n > 0 ? "+" : "") + (100 * n).toFixed(1) + " pp";
export const usd = (n: number | null) => (n == null ? "—" : "$" + Number(n.toPrecision(4)));
export const time = (n: number) =>
  !n ? "—" : n < 1000 ? Math.round(n) + " ms" : (n / 1000).toFixed(2) + " s";
export function modelName(name: string, locale: Locale = "en") {
  if (name === "specagent/lab-sim-fast")
    return locale === "zh" ? "Lab Sim · 快速版" : "Lab Sim · Fast";
  if (name === "specagent/lab-sim-balanced")
    return locale === "zh" ? "Lab Sim · 均衡版" : "Lab Sim · Balanced";
  return name;
}

export function isSearchIssue(issue: string) {
  return issue === "wrong_query" || issue === "missed_update";
}

export function firstIssueTurn(trial: Trial, issue: string) {
  return trial.turns.find((turn) => turn.grade.issues.some((key) => key === issue));
}

export function primaryIssue(trial: Trial): Issue | undefined {
  // Search diagnostics alone do not fail an answer, even when reported first.
  const failed = trial.turns.find((t) => !t.grade.pass);
  return failed?.grade.issues.find((key) => !isSearchIssue(key)) ??
    (!isComplete(trial) ? "runtime" : undefined);
}

export function pairFor(exp: Experiment, candidate: Arm) {
  const others = exp.arms.filter((a) => a.id !== candidate.id);
  return { base: others.find((a) => a.model === candidate.model) ?? others[0], candidate };
}

export function defaultPair(exp: Experiment) {
  return pairFor(exp, exp.arms.find((a) => a.strategy === "strict") ?? exp.arms[0]);
}

export type Pair = { base?: Arm; candidate: Arm };
export type CaseFilter = {
  change?: Change;
  armId?: string;
  issue?: Issue;
  firstFailure?: Issue;
  caseId?: string;
  status?: "all" | "failed" | "passed" | "errors";
  turn?: number;
};
export type ViewData = {
  exp: Experiment;
  pair: Pair;
  setPair: (pair: Pair) => void;
  inspect: (filter: CaseFilter) => void;
};

export const getSplits = (locale: Locale) =>
  locale === "zh" ? { dev: "开发集", holdout: "留出集" } : splits;
export const getStrategies = (locale: Locale) =>
  locale === "zh" ? { original: "原始检索", strict: "严格检索" } : strategies;

const units: Record<string, string> = {
  review: " 次评审",
  result: " 条结果",
  task: " 道题",
  run: " 次运行",
  group: " 组",
  pair: " 对",
  experiment: " 个实验",
  regression: " 道退化题",
  error: " 次错误",
  "paired task": " 道配对题",
  "complete conversation": " 段完整对话",
};
export function studioLabels(locale: Locale) {
  const zh = locale === "zh";
  const category = zh ? zhCategoryLabels : categoryLabels;
  const tags = zh ? zhTagLabels : tagLabels;
  const tag = (key: string) => tags[key] ?? key;
  const tools = getStrategies(locale);
  return {
    tr: translate(locale),
    categoryLabels: category,
    tagName: tag,
    changeLabels: getChangeLabels(locale),
    issueLabels: getIssueLabels(locale),
    splits: getSplits(locale),
    strategies: tools,
    modelName: (name: string) => modelName(name, locale),
    armName: (arm: Arm) => modelName(arm.model, locale) + " / " + tools[arm.strategy],
    date: (value: string) =>
      new Date(value).toLocaleString(zh ? "zh-CN" : "en-US", { hour12: false }),
    countLabel: (n: number, noun: string) => (zh ? n + (units[noun] ?? noun) : countLabel(n, noun)),
    pp: (n: number) => (zh ? pp(n).replace(" pp", " 个百分点") : pp(n)),
    ratings: zh
      ? ["编造事实或误导用户", "结论基本正确，没说清取舍", "说明依据，给出可执行的取舍建议"]
      : ratings,
    queryLabel: (q: Query) =>
      [category[q.category] ?? q.category, "≤ ¥" + q.maxPrice, ...q.tags.map(tag)].join(" · "),
    turnLabel: (n: number) => (zh ? "第 " + n + " 轮" : "Turn " + n),
  };
}
