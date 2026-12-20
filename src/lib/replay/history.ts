import { buildDashboardPayload, normalizeDbRun } from "@/lib/dashboard/build-payload";
import { loadDashboardPayload } from "@/lib/dashboard/load-dashboard";
import type { ReportRun, TaskPair } from "@/lib/dashboard/types";
import { translate, type Locale } from "@/lib/locale";
import { qualityReasonLabels } from "@/lib/runs/check-labels";
import { loadDemoRows } from "@/lib/runs/demo";
import {
  buildRunDetailViewModel,
  formatFallback,
  formatRunName,
  type RunDetailViewModel,
  type TurnTraceView,
} from "@/lib/runs/run-detail";
import { costUnits, describeTurn, sumKnown } from "@/lib/runs/turn-path";
import { sameExperiment } from "./match";
import { archiveHref, archivePair } from "./archive";
import { replayHref } from "./links";
import { loadRun } from "./load-run";
import type { Replay, ReplayQuery, ReplaySide } from "./types";

export type ReplayPair = Omit<Replay, "turns"> & {
  left: RunDetailViewModel;
  right: RunDetailViewModel;
};

// Reuse the report's script, version and pairing checks. Even when switching tasks,
// keep both arms inside the anchor's original batch, language and model profile.
function matchedPairs(pairs: TaskPair[], anchor: string) {
  const origin = pairs.flatMap((p) => p.runs).find((run) => run.id === anchor);
  if (!origin) return [];
  const matched = pairs.flatMap((pair) => {
    const single = pair.runs.find((r) => r.mode === "baseline");
    const team = pair.runs.find((r) => r.mode === "draft_verifier");
    if (
      !pair.matched ||
      !pair.taskId ||
      !single ||
      !team ||
      !pair.runs.every((r) => sameExperiment(r, origin))
    )
      return [];
    return [
      {
        id: pair.taskId,
        title: pair.title,
        single,
        team,
        scored: !pair.issues.includes("scoring"),
      },
    ];
  });
  return matched.some((p) => p.id === origin.taskId) ? matched : [];
}

async function savedPairs(vm: RunDetailViewModel, locale: Locale) {
  const { benchmarkId: batch, provider, taskId } = vm.benchmarkMeta;
  if (!batch || !provider || !taskId || vm.status !== "SUCCEEDED" || vm.workflowMode === "other")
    return [];
  const report = await loadDashboardPayload(locale, { batch, provider });
  return matchedPairs(report.pairs, vm.id);
}

export async function pairedHref(
  vm: RunDetailViewModel,
  source: "demo" | "archive" | "file" | "database",
  locale: Locale,
): Promise<string | null> {
  if (source === "archive") return archiveHref(vm);
  if (source === "demo") return replayHref({ run: "demo", anchor: vm.id, lang: locale });
  const query = { run: "saved", anchor: vm.id } as const;
  return (await recordedPair(query, locale, vm)) ? replayHref(query) : null;
}

function agreesWithReport(vm: RunDetailViewModel, row: ReportRun) {
  const input = vm.rawInput as Record<string, unknown> | null;
  return (
    vm.id === row.id &&
    vm.status === "SUCCEEDED" &&
    vm.workflowMode === row.mode &&
    vm.turnCount === row.turnCount &&
    vm.turnTraces.length === row.turnCount &&
    vm.benchmarkMeta.benchmarkId === row.benchmarkId &&
    vm.benchmarkMeta.taskId === row.taskId &&
    vm.benchmarkMeta.provider === row.provider &&
    vm.benchmarkMeta.locale === row.locale &&
    ["taskId", "provider", "benchmarkId", "mode", "locale"].every(
      (key) => input?.[key] === undefined || input[key] === row[key as keyof ReportRun],
    )
  );
}

function displayName(model: string) {
  if (model === "specagent/lab-sim-balanced") return "Lab Sim Balanced";
  if (model === "specagent/lab-sim-fast") return "Lab Sim Fast";
  return model;
}

async function recordedPair(
  query: ReplayQuery,
  locale: Locale,
  current?: RunDetailViewModel,
): Promise<ReplayPair | null> {
  const t = translate(locale);
  const demo = query.run === "demo";
  const anchor = query.anchor ?? (demo ? "sample-1" : undefined);
  if (
    !anchor ||
    (!demo && (anchor === "demo-run" || anchor === "routing-example")) ||
    (query.single ?? "baseline") !== "baseline" ||
    (query.team ?? "draft_verifier") !== "draft_verifier"
  )
    return null;

  let pairs: ReturnType<typeof matchedPairs>;
  let details: (id: string) => Promise<RunDetailViewModel | undefined>;
  if (demo) {
    const rows = await loadDemoRows(locale);
    const normalized = rows.map(normalizeDbRun).filter((row) => row !== null);
    pairs = matchedPairs(buildDashboardPayload(normalized, "demo", locale).pairs, anchor);
    details = async (id) => {
      const row = rows.find((r) => r.id === id);
      return row ? buildRunDetailViewModel(row, locale) : undefined;
    };
  } else {
    const vm = current ?? (await loadRun(anchor, locale)).vm;
    if (!vm) return null;
    pairs = await savedPairs(vm, locale);
    details = async (id) => {
      if (id === anchor) return vm;
      const result = await loadRun(id, locale);
      return result.source === "file" || result.source === "database" ? result.vm : undefined;
    };
  }

  const pair = pairs.find((p) =>
    query.task !== undefined ? p.id === query.task : p.single.id === anchor || p.team.id === anchor,
  );
  if (!pair || (!demo && query.lang !== undefined && pair.single.locale !== query.lang))
    return null;

  const [left, right] = await Promise.all([details(pair.single.id), details(pair.team.id)]);
  const profile = pair.single.modelProfile;
  if (
    !left ||
    !right ||
    !profile ||
    !agreesWithReport(left, pair.single) ||
    !agreesWithReport(right, pair.team) ||
    JSON.stringify(left.enabledTools) !== JSON.stringify(right.enabledTools)
  )
    return null;

  const run = demo ? "demo" : "saved";
  const single = pair.single.mode,
    team = pair.team.mode;
  const link = (id: string) =>
    demo
      ? "/runs/demo-run?" + new URLSearchParams({ sample: id })
      : "/runs/" + encodeURIComponent(id);
  const scored =
    pair.scored &&
    !left.judgeControlsFailed &&
    !right.judgeControlsFailed &&
    ![pair.single, pair.team].some(
      (r) => r.provider === "local" && r.method === "llm_judge" && !r.judgeControlsPassed,
    );
  const simulated = pair.single.provider === "lab_sim";
  const title = (name: string) => formatRunName(name, locale);
  return {
    left,
    right,
    query: { run, anchor, task: pair.id, single, team, lang: pair.single.locale },
    title: left.benchmarkMeta.taskTitle ?? title(pair.title),
    tasks: pairs.map((p) => ({ id: p.id, label: title(p.title) })),
    singles: [{ id: single, label: displayName(profile.baseline) }],
    teams: [
      {
        id: team,
        label:
          displayName(profile.draft) +
          " → " +
          displayName(profile.verifier) +
          " · " +
          right.modeLabel,
      },
    ],
    unit: [left, right].some((vm) => vm.turnTraces.some((trace) => trace.estimatedCostUsd !== null))
      ? "usd"
      : "none",
    singleHref: link(left.id),
    teamHref: link(right.id),
    backHref: demo ? "/dashboard" : left.dashboardHref,
    scores: scored
      ? {
          single: left.taskSuccessScore,
          team: right.taskSuccessScore,
          label: t("Task score", "整题得分"),
        }
      : undefined,
    note: [
      simulated ? t("Lab Sim estimates time and cost.", "Lab Sim 的耗时和费用均为估算值。") : "",
      scored
        ? t("Scores cover the whole conversation.", "评分覆盖整段对话。")
        : t("Scores withheld pending review.", "评分待复核。"),
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function side(
  vm: RunDetailViewModel,
  trace: TurnTraceView,
  relative: boolean,
  locale: Locale,
): ReplaySide {
  const t = translate(locale);
  const path = describeTurn(trace, vm.workflowMode, locale, vm.routingPolicy === "difficulty");
  const gate = trace.qualityCheck ?? trace.archivedCheck;
  const calls = (trace.modelCalls ?? []).filter((c) => c.role !== "judge");
  const retries = calls.filter((c) => c.role === "large_fallback");
  const missingCheck =
    vm.workflowMode === "draft_verifier" &&
    vm.qualityGate &&
    (vm.capabilityRouting || trace.routing?.route !== "large") &&
    !gate &&
    !calls.length;
  const labels = qualityReasonLabels(locale);
  const reason = (code: string) => labels.get(code) ?? code;
  const roles = {
    baseline: t("Direct", "单模型直答"),
    small_direct: t("Small", "小模型直答"),
    large_direct: t("Large", "大模型直答"),
    draft: t("Draft", "起草"),
    verifier: t("Review", "复核"),
    rewrite: t("Rewrite", "改写"),
    large_fallback: t("Fallback", "兜底"),
    judge: t("Judge", "裁判"),
  };
  const candidate = calls.findLast((c) => c.role !== "large_fallback" && c.role !== "verifier");
  const warnings = [
    ...trace.fallbacks.map((code) => formatFallback(code, locale)),
    ...(trace.qualityCheck?.finalReasons ?? []).map(reason),
    ...calls.flatMap((c) =>
      c.truncated
        ? [roles[c.role] + t(" truncated", "已截断")]
        : !c.success
          ? [roles[c.role] + t(" failed", "失败")]
          : [],
    ),
  ];
  const reasonText = [
    trace.routing?.reason,
    ...(gate ? (gate.escalated ? gate.reasons.map(reason) : [t("Passed checks", "质检通过")]) : []),
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    answer: trace.assistantResponse,
    pass: null,
    route: path.label,
    reason: reasonText || undefined,
    ms: trace.latencyMs,
    cost: relative ? costUnits(calls) : trace.estimatedCostUsd,
    tokens: trace.totalTokens,
    checkMs: trace.qualityCheck?.checkedMs ?? null,
    // A verifier call is not a second answer. Preserve missing prices when the
    // persisted trace only reports an all-inclusive USD estimate for this turn.
    fallback: missingCheck ? null : path.rescued,
    fallbackMs: missingCheck
      ? null
      : path.rescued
        ? (trace.qualityCheck?.rescueMs ?? sumKnown(retries.map((c) => c.latencyMs)))
        : 0,
    fallbackCost: missingCheck ? null : path.rescued ? (relative ? costUnits(retries) : null) : 0,
    calls: calls.map((c) => ({
      role: roles[c.role],
      model: relative
        ? c.role === "draft" || c.role === "small_direct"
          ? "Qwen3 0.6B"
          : "Qwen3 4B"
        : (c.responseModel ?? c.requestedModel),
      ms: c.latencyMs,
      tokens: c.usageMissing ? null : sumKnown([c.inputTokens, c.outputTokens]),
      cost: relative ? costUnits([c]) : null,
      fallback: c.role === "large_fallback",
      answer: c === candidate && gate?.escalated ? gate.candidate : null,
    })),
    warnings,
  };
}

export async function historyReplay(query: ReplayQuery, locale: Locale): Promise<Replay | null> {
  if (query.repeat !== undefined || query.level !== undefined) return null;
  const pair =
    query.run === "qwen"
      ? archivePair(query, locale)
      : query.run === "demo" || query.run === "saved"
        ? await recordedPair(query, locale)
        : null;
  if (!pair) return null;
  const { left, right, ...report } = pair;
  const a = left.benchmarkMeta,
    b = right.benchmarkMeta;
  if (
    left.status !== "SUCCEEDED" ||
    right.status !== "SUCCEEDED" ||
    left.workflowMode !== "baseline" ||
    right.workflowMode !== "draft_verifier" ||
    a.taskId !== report.query.task ||
    a.taskId !== b.taskId ||
    a.benchmarkId !== b.benchmarkId ||
    a.provider !== b.provider ||
    a.locale !== b.locale ||
    !left.turnCount ||
    left.turnCount !== right.turnCount ||
    left.turnTraces.length !== left.turnCount ||
    right.turnTraces.length !== right.turnCount
  )
    return null;

  const turns: Replay["turns"] = [];
  const relative = report.unit === "units";
  for (const [i, single] of left.turnTraces.entries()) {
    const team = right.turnTraces[i];
    if (
      single.turnNumber !== i + 1 ||
      team.turnNumber !== i + 1 ||
      single.status !== "succeeded" ||
      team.status !== "succeeded" ||
      !single.userPrompt.trim() ||
      single.userPrompt !== team.userPrompt ||
      !single.assistantResponse.trim() ||
      !team.assistantResponse.trim()
    )
      return null;
    turns.push({
      turn: single.turnNumber,
      prompt: single.userPrompt,
      single: side(left, single, relative, locale),
      team: side(right, team, relative, locale),
    });
  }
  return { ...report, turns, focus: turns.find((row) => row.team?.fallback)?.turn ?? 1 };
}
