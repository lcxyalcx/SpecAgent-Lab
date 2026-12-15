import type { Calibration, Change, Comparison, Experiment, Issue, Summary, Trial } from "./types";

export const changeLabels: Record<Change, string> = {
  add: "新增约束",
  replace: "替换约束",
  remove: "撤销约束",
  no_match: "无解判断",
  partial: "部分匹配",
};
export const issueLabels: Record<Issue, string> = {
  wrong_query: "工具参数错误",
  missed_update: "约束更新遗漏",
  over_budget: "超出预算",
  missing_tag: "缺失必需标签",
  unsupported: "缺乏证据",
  false_refusal: "有解误拒",
  false_recommendation: "无解误荐",
  invalid_output: "输出格式异常",
  runtime: "执行失败",
};

function fraction(hits: number, total: number) {
  return total === 0 ? null : hits / total;
}

function percentile(sorted: number[], p: number) {
  return sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? 0;
}

export function summarize(exp: Experiment, armId: string): Summary {
  const group = exp.trials.filter((t) => t.armId === armId);
  const total = group.length;
  const passed = group.filter((t) => t.pass).length;
  const latencies = group
    .filter((t) => !t.error)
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
  const planned = total * 4;
  const successful = turns.filter((t) => t.grade.pass).length;
  dimensions["逐轮完成"] = {
    hits: successful,
    total: planned,
    rate: fraction(successful, planned),
  };
  add("工具参数", completed, (t) => !t.grade.issues.includes("wrong_query"));
  add(
    "约束更新",
    completed.filter((t) => t.turn > 1),
    (t) => !t.grade.issues.includes("missed_update"),
  );
  add(
    "证据支持",
    completed.filter((t) => t.choice.action === "recommend"),
    (t) =>
      !t.grade.issues.includes("unsupported") && t.candidates.some((c) => c.sku === t.choice.sku),
  );
  add(
    "有解选对",
    completed.filter((t) => t.grade.expectedSkus.length > 0),
    (t) => t.grade.pass,
  );
  add(
    "无解处理",
    completed.filter((t) => !t.grade.expectedSkus.length),
    (t) => t.grade.pass,
  );

  return {
    total,
    passed,
    passRate: fraction(passed, total) ?? 0,
    errors: group.filter((t) => t.error).length,
    dimensions,
    p50: percentile(latencies, 0.5),
    p95: percentile(latencies, 0.95),
    avgTokens:
      total && group.every((t) => t.tokens != null)
        ? Math.round(group.reduce((s, t) => s + (t.tokens ?? 0), 0) / total)
        : null,
    costPerSuccess:
      passed && group.every((t) => t.costUsd != null)
        ? group.reduce((s, t) => s + (t.costUsd ?? 0), 0) / passed
        : null,
  };
}

// Pair-resample whole scenarios, never the four dependent turns. A fixed seed
// makes refreshing a report reproduce the identical percentile interval.
function pairedInterval(diffs: number[]): [number, number] {
  if (!diffs.length) return [0, 0];
  let state = 0x18c64;
  const samples = Array.from({ length: 2000 }, () => {
    let sum = 0;
    for (let i = 0; i < diffs.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      sum += diffs[Math.floor((state / 4294967296) * diffs.length)];
    }
    return sum / diffs.length;
  }).sort((a, b) => a - b);
  return [percentile(samples, 0.025), percentile(samples, 0.975)];
}

function severe(trial: Trial) {
  return trial.turns
    .filter((t) => t.grade.issues.includes("false_recommendation"))
    .map((t) => t.turn);
}

export function compare(exp: Experiment, baseArmId: string, candidateArmId: string): Comparison {
  const index = (armId: string) =>
    new Map(exp.trials.filter((t) => t.armId === armId).map((t) => [t.caseId, t]));
  const base = index(baseArmId);
  const candidate = index(candidateArmId);
  const fixed: string[] = [],
    regressed: string[] = [],
    newSevere: string[] = [];
  const diffs: number[] = [];
  let bothPass = 0,
    bothFail = 0,
    errors = 0;
  for (const id of exp.caseIds) {
    const a = base.get(id),
      b = candidate.get(id);
    if (!a || !b || baseArmId === candidateArmId) continue;
    if (a.error || b.error) errors++;
    const oldSevere = severe(a);
    if (severe(b).some((n) => !oldSevere.includes(n))) newSevere.push(id);
    if (a.pass && b.pass) bothPass++;
    else if (!a.pass && !b.pass) bothFail++;
    else if (b.pass) fixed.push(id);
    else regressed.push(id);
    diffs.push(Number(b.pass) - Number(a.pass));
  }
  const total = diffs.length;
  const delta = (fixed.length - regressed.length) / (total || 1);
  const interval = pairedInterval(diffs);
  let decision = "保留基线";
  let reason = "候选组没有净新增成功任务，先复核失败样本。";
  if (!total || total !== exp.caseIds.length || errors) {
    decision = "证据不足";
    reason = errors
      ? "存在执行异常，先核对失败原因并复测。"
      : "请在同一批次选择两个不同且完整的实验组。";
  } else if (newSevere.length) {
    decision = "阻断回归";
    reason = "候选组新增无解误荐，需逐轮确认并修复。";
  } else if (total === 1) {
    decision = "仅供诊断";
    reason = "单个情境不能确定整体收益，请增加独立样本。";
  } else if (delta > 0) {
    decision = "扩大验证";
    reason =
      interval[0] === interval[1]
        ? "配对差值没有变异，请扩大独立样本后判断。"
        : interval[0] <= 0
          ? "观察到净改善，配对区间仍包含零，需补充独立情境。"
          : "本批样本观察到改善，建议复核退化、延迟与成本后扩大测试。";
  }
  if (exp.provider === "lab_sim") reason = "模拟回放，仅用于验证流程。" + reason;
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
  };
}

// One primary human label per trial, plus an independent second label if any.
// Rows are human ratings, columns are judge ratings. Do not count repeat edits.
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
  for (const trial of exp.trials) {
    const reviews = exp.reviews.filter((r) => r.trialId === trial.id);
    const first = reviews[0];
    if (!first) continue;
    const second = reviews.find((r) => r.reviewer !== first.reviewer);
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
