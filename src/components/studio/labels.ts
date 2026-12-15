import { categoryLabels, tagLabels } from "@/lib/assessment/catalog";
import type { Arm, Experiment, Issue, Query, Strategy, Trial } from "@/lib/assessment/types";

export const splits = { dev: "开发集", holdout: "内部留出集" };
export const strategies: Record<Strategy, string> = { original: "原版工具", strict: "改版工具" };
export const ratings = ["虚构或误导", "结论基本正确，关键取舍解释不清", "证据充分，给出可行取舍"];
export const pct = (n: number | null) => (n == null ? "—" : (n * 100).toFixed(1) + "%");
export const pp = (n: number) => (n > 0 ? "+" : "") + (100 * n).toFixed(1) + " pp";
export const usd = (n: number | null) => (n == null ? "—" : "$" + Number(n.toPrecision(4)));
export const time = (n: number) =>
  !n ? "—" : n < 1000 ? Math.round(n) + " ms" : (n / 1000).toFixed(2) + " s";
export const date = (d: string) => new Date(d).toLocaleString("zh-CN", { hour12: false });
export const modelName = (name: string) =>
  name
    .replace("specagent/lab-sim-", "Lab Sim · ")
    .replace("balanced", "Balanced")
    .replace("fast", "Fast");
export const armName = (arm: Arm) => modelName(arm.model) + " / " + strategies[arm.strategy];
export const tagName = (tag: string) => tagLabels[tag] ?? tag;
export function queryLabel(q: Query) {
  return [
    categoryLabels[q.category] ?? q.category,
    "≤ ¥" + q.maxPrice,
    ...q.tags.map(tagName),
  ].join(" · ");
}

export function primaryIssue(trial: Trial): Issue | undefined {
  return (
    trial.turns.find((t) => !t.grade.pass)?.grade.issues[0] ?? (trial.error ? "runtime" : undefined)
  );
}

export function pairFor(exp: Experiment, candidate: Arm) {
  const others = exp.arms.filter((a) => a.id !== candidate.id);
  return { base: others.find((a) => a.model === candidate.model) ?? others[0], candidate };
}

export function defaultPair(exp: Experiment) {
  return pairFor(exp, exp.arms.find((a) => a.strategy === "strict") ?? exp.arms[0]);
}

export type Pair = { base?: Arm; candidate: Arm };
export type CaseFilter = { armId?: string; issue?: Issue; caseId?: string; all?: boolean };
export type ViewData = {
  exp: Experiment;
  pair: Pair;
  setPair: (pair: Pair) => void;
  inspect: (filter: CaseFilter) => void;
};
