import { pairedInterval, percentile } from "@/lib/paired-stats";
import { translate, type Locale } from "@/lib/locale";
import type { Calibration, Change, Comparison, Experiment, Issue, Summary, Trial } from "./types";

export const changeLabels: Record<Change, string> = {
  add: "Add a constraint",
  replace: "Replace a constraint",
  remove: "Drop a constraint",
  no_match: "No match",
  partial: "Partial match",
};
export const issueLabels: Record<Issue, string> = {
  wrong_query: "Wrong query",
  missed_update: "Missed change",
  over_budget: "Over budget",
  missing_tag: "Missing feature",
  unsupported: "Unsupported claim",
  false_refusal: "Missed valid match",
  false_recommendation: "Invalid recommendation",
  invalid_output: "Invalid response format",
  runtime: "Run failed",
};

export function getChangeLabels(locale: Locale) {
  return locale === "zh"
    ? {
        add: "新增条件",
        replace: "替换条件",
        remove: "撤回条件",
        no_match: "无合适选项",
        partial: "部分匹配",
      }
    : changeLabels;
}
export function getIssueLabels(locale: Locale): Record<Issue, string> {
  return locale === "zh"
    ? {
        wrong_query: "检索条件有误",
        missed_update: "遗漏变更",
        over_budget: "超出预算",
        missing_tag: "缺少必要功能",
        unsupported: "缺乏依据",
        false_refusal: "漏掉合适商品",
        false_recommendation: "无解时误荐",
        invalid_output: "回答格式错误",
        runtime: "运行失败",
      }
    : issueLabels;
}

function fraction(hits: number, total: number) {
  return total === 0 ? null : hits / total;
}

export function plannedTurns(trial: Trial) {
  return trial.plannedTurns ?? 4;
}

export function isComplete(trial: Trial) {
  return (
    !trial.error &&
    trial.turns.length > 0 &&
    trial.turns.length === plannedTurns(trial) &&
    trial.turns.every((turn, i) => turn.turn === i + 1)
  );
}

export function passedTrial(trial: Trial) {
  return trial.pass && isComplete(trial);
}

// An absent run and two conflicting records are both unusable in a pair.
// Never silently choose the last result, or shrink the planned denominator.
export function trialsByCase(exp: Experiment, armId: string) {
  const assigned = new Set(exp.caseIds);
  const seen = new Set<string>();
  const rows = new Map<string, Trial>();
  for (const trial of exp.trials) {
    if (trial.armId !== armId || !assigned.has(trial.caseId)) continue;
    if (seen.has(trial.caseId)) rows.delete(trial.caseId);
    else rows.set(trial.caseId, trial);
    seen.add(trial.caseId);
  }
  return rows;
}

export function uniqueTrials(exp: Experiment) {
  const valid = new Set(exp.arms.flatMap((arm) => [...trialsByCase(exp, arm.id).values()]));
  return exp.trials.filter((trial) => valid.has(trial));
}

export function summarize(
  exp: Experiment,
  armId: string,
  locale: Locale = exp.locale ?? "en",
): Summary {
  const tr = translate(locale);
  const group = [...trialsByCase(exp, armId).values()];
  const total = exp.caseIds.length;
  const missing = total - group.length;
  const passed = group.filter(passedTrial).length;
  const latencies = group
    .filter(isComplete)
    .map((t) => t.latencyMs)
    .sort((a, b) => a - b);
  const turns = group.flatMap((t) => t.turns);
  const completed = turns.filter(
    (t) => !t.grade.issues.includes("runtime") && !t.grade.issues.includes("invalid_output"),
  );
  const dimensions: Summary["dimensions"] = {};
  function add(
    label: string,
    eligible: typeof turns,
    check: (t: (typeof turns)[number]) => boolean,
  ) {
    const hits = eligible.filter(check).length;
    dimensions[label] = { hits, total: eligible.length, rate: fraction(hits, eligible.length) };
  }
  const planned = group.reduce((sum, trial) => sum + plannedTurns(trial), 0);
  const successful = turns.filter((t) => t.grade.pass).length;
  dimensions[tr("Turn pass rate", "单轮通过率")] = {
    hits: successful,
    total: planned,
    rate: missing ? null : fraction(successful, planned),
  };
  add(
    tr("Tool parameters", "工具参数正确率"),
    completed,
    (t) => !t.grade.issues.includes("wrong_query"),
  );
  add(
    tr("Constraint updates", "条件更新正确率"),
    completed.filter((t) => t.turn > 1),
    (t) => !t.grade.issues.includes("missed_update"),
  );
  add(
    tr("Evidence", "推荐有据率"),
    completed.filter((t) => t.choice.action === "recommend"),
    (t) =>
      !t.grade.issues.includes("unsupported") && t.candidates.some((c) => c.sku === t.choice.sku),
  );
  add(
    tr("Valid choices", "有解时通过率"),
    completed.filter((t) => t.grade.expectedSkus.length > 0),
    (t) => t.grade.pass,
  );
  add(
    tr("No-match handling", "无解时通过率"),
    completed.filter((t) => !t.grade.expectedSkus.length),
    (t) => t.grade.pass,
  );

  return {
    total,
    passed,
    passRate: missing ? null : fraction(passed, total),
    missing,
    errors: group.length - latencies.length,
    dimensions,
    p50: percentile(latencies, 0.5),
    p95: percentile(latencies, 0.95),
    avgTokens:
      total && !missing && group.every((t) => t.tokens != null)
        ? Math.round(group.reduce((s, t) => s + (t.tokens ?? 0), 0) / total)
        : null,
    costPerSuccess:
      passed && !missing && group.every((t) => t.costUsd != null)
        ? group.reduce((s, t) => s + (t.costUsd ?? 0), 0) / passed
        : null,
  };
}

function firstNewFalseRecommendation(base: Trial, candidate: Trial) {
  return candidate.turns.find((turn) => {
    if (!turn.grade.issues.includes("false_recommendation")) return false;
    const previous = base.turns.find((t) => t.turn === turn.turn);
    return (
      previous &&
      !previous.grade.issues.includes("false_recommendation") &&
      !(base.error && previous === base.turns.at(-1))
    );
  })?.turn;
}

export function compare(
  exp: Experiment,
  baseArmId: string,
  candidateArmId: string,
  locale: Locale = exp.locale ?? "en",
): Comparison {
  const tr = translate(locale);
  const base = trialsByCase(exp, baseArmId);
  const candidate = trialsByCase(exp, candidateArmId);
  const fixed: string[] = [];
  const regressed: string[] = [];
  const newSevereTurns: Record<string, number> = {};
  const diffs: number[] = [];
  let bothPass = 0,
    bothFail = 0,
    errors = 0;
  for (const id of exp.caseIds) {
    const a = base.get(id),
      b = candidate.get(id);
    if (!a || !b || baseArmId === candidateArmId || plannedTurns(a) !== plannedTurns(b)) continue;
    if (!isComplete(a) || !isComplete(b)) errors++;
    const severeTurn = firstNewFalseRecommendation(a, b);
    if (severeTurn) newSevereTurns[id] = severeTurn;
    const before = passedTrial(a);
    const after = passedTrial(b);
    if (before && after) bothPass++;
    else if (!before && !after) bothFail++;
    else if (after) fixed.push(id);
    else regressed.push(id);
    diffs.push(Number(after) - Number(before));
  }
  const newSevere = Object.keys(newSevereTurns);
  const total = diffs.length;
  const delta = (fixed.length - regressed.length) / (total || 1);
  const interval = pairedInterval(diffs);
  let decision = tr("Keep the baseline", "保留基线");
  let reason =
    delta === 0
      ? tr("Both groups passed the same number of tasks.", "两组通过的任务数相同。")
      : tr(
          `The candidate passed ${regressed.length - fixed.length} fewer tasks. Review the regressions first.`,
          `候选组少通过了 ${regressed.length - fixed.length} 道题，建议先复查退化案例。`,
        );
  if (!total || total !== exp.caseIds.length || errors) {
    decision = tr("Not enough data", "数据不足");
    reason = errors
      ? tr(
          "Some runs stopped early. Check the errors in Case review before running again.",
          "部分运行中途出错，请先到案例诊断查看原因。",
        )
      : tr(
          "Each task needs one run per group with the same planned turns. Check for missing or duplicate runs.",
          "同一道题需要每组各有一条记录，且计划轮数相同。请检查有无缺失或重复记录。",
        );
  } else if (newSevere.length) {
    decision = tr("Block release", "暂缓发布");
    reason = tr(
      "The candidate introduced recommendations where no product fit. Review those cases first.",
      "候选组在无解时新增了错误推荐，请优先复查这些案例。",
    );
  } else if (total === 1) {
    decision = tr("Single task", "单题结果");
    reason = tr(
      "One task can reveal a mistake, but cannot establish which version performs better.",
      "单题有助于定位错误，比较两组优劣还需要更多样本。",
    );
  } else if (delta > 0) {
    decision = tr("Test more cases", "扩大样本复测");
    reason =
      interval[0] === interval[1]
        ? tr(
            "The outcome changed in the same way on every task. Try a wider range of cases.",
            "所有任务的变化方向一致，建议补充不同类型的任务。",
          )
        : interval[0] <= 0
          ? tr(
              `The candidate passed ${fixed.length - regressed.length} more ${fixed.length - regressed.length === 1 ? "task" : "tasks"}, but the interval includes zero. Check the difference on fresh tasks.`,
              `候选组多通过了 ${fixed.length - regressed.length} 道题，但置信区间包含零。建议用新题复测。`,
            )
          : tr(
              "The candidate passed more tasks. Review regressions, latency and cost before rollout.",
              "候选组通过的任务更多。发布前请复查退化案例、延迟和费用。",
            );
  }

  return {
    total,
    bothPass,
    bothFail,
    fixed,
    regressed,
    delta,
    interval,
    decision,
    reason,
    newSevere,
    newSevereTurns,
  };
}

// The disagreement list and the matrix must use the same first two distinct reviewers.
export function reviewPairs(exp: Experiment) {
  return uniqueTrials(exp).filter(isComplete).flatMap((trial) => {
    const reviews = exp.reviews.filter((r) => r.trialId === trial.id);
    const first = reviews[0];
    if (!first) return [];
    const second = reviews.find((r) => r.reviewer !== first.reviewer);
    return [{ trial, first, second }];
  });
}

// Rows are human ratings, columns are judge ratings.
export function calibration(exp: Experiment): Calibration {
  const matrix = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  let count = 0,
    same = 0,
    humanCount = 0,
    sameHuman = 0;
  for (const { trial, first, second } of reviewPairs(exp)) {
    if (second) {
      humanCount++;
      if (second.rating === first.rating) sameHuman++;
    }
    if (!trial.judge) continue;
    matrix[first.rating][trial.judge.rating]++;
    count++;
    if (first.rating === trial.judge.rating) same++;
  }
  return {
    count,
    agreement: fraction(same, count),
    matrix,
    falseAccepts: matrix[0][2],
    humanCount,
    humanAgreement: fraction(sameHuman, humanCount),
  };
}
