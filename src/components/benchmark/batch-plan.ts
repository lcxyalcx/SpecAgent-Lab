import type { AiProvider } from "@/lib/ai/catalog";
import type { AgentTurnTrace } from "@/lib/agents/conversation";
import { routeByDifficulty } from "@/lib/agents/difficulty-router";
import type { Locale } from "@/lib/locale";
import type { checkJudgeControls } from "@/lib/benchmark/judge-controls";
import type { BenchmarkMode, BenchmarkRunnerResult } from "@/lib/benchmark/runner";
import { summarizeBenchmarkVerification } from "@/lib/benchmark/verification";
import { getBenchmarkCategories, MAX_BENCHMARK_TASKS } from "@/lib/benchmark/task-categories";
import { getBenchmarkTasks, type BenchmarkTaskDefinition } from "@/lib/benchmark/tasks";

export type TaskSelection = {
  category: string;
  tag: string;
  ids: string[];
  pack?: string;
  warning?: "task" | "category" | "tasks";
};

export type BatchResponse = BenchmarkRunnerResult & {
  controls?: Awaited<ReturnType<typeof checkJudgeControls>>;
};

export function linkedSelection(
  taskId?: string,
  category?: string,
  taskIds?: string,
): TaskSelection | null {
  const empty = { category: "", tag: "", ids: [] };
  const links = [taskId, category, taskIds].filter((value) => value !== undefined);
  if (!links.length) return null;
  // Never replace an invalid link with an unrelated preset or silently run a subset.
  if (links.length > 1) return { ...empty, warning: "tasks" };
  if (category !== undefined) {
    const group = getBenchmarkCategories().find((item) => item.id === category);
    return group
      ? { ...empty, category: group.id, ids: group.tasks.map((task) => task.id) }
      : { ...empty, warning: "category" };
  }
  const tasks = getBenchmarkTasks();
  if (taskId !== undefined) {
    const task = tasks.find((item) => item.id === taskId);
    return task
      ? { ...empty, category: task.category, ids: [task.id] }
      : { ...empty, warning: "task" };
  }
  const ids = (taskIds ?? "").split(",");
  const known = new Set(tasks.map((task) => task.id));
  return ids.length <= MAX_BENCHMARK_TASKS &&
    new Set(ids).size === ids.length &&
    ids.every((id) => known.has(id))
    ? { ...empty, ids }
    : { ...empty, warning: "tasks" };
}

export function planWorkload(
  tasks: (Pick<BenchmarkTaskDefinition, "followUpTurns"> & { initialPrompt?: string })[],
  modes: BenchmarkMode[],
  provider: AiProvider,
  useLlmJudge: boolean,
  routingPolicy?: "difficulty",
  locale: Locale = "en",
  capabilityRouting = false,
) {
  const runs = tasks.length * modes.length;
  const turns = tasks.reduce((total, task) => total + 1 + task.followUpTurns.length, 0) * modes.length;
  const routed = routingPolicy === "difficulty";
  // A capability decision depends on earlier checks. Only the number of
  // opportunities for a retry is known before inference.
  const routes = routed && !capabilityRouting && modes.includes("draft_verifier") && tasks.every(task => task.initialPrompt)
    ? { small: 0, large: 0, review: 0 } : undefined;
  if (routes) {
    for (const task of tasks) {
      const prior: string[] = [];
      for (const turn of [task.initialPrompt!, ...task.followUpTurns]) {
        routes[routeByDifficulty(turn, prior, locale).route]++;
        prior.push(turn);
      }
    }
  }
  const reviews = routed ? routes?.review ?? 0 : modes.includes("draft_verifier") ? tasks.length : 0;
  const useJudge = provider !== "lab_sim" && useLlmJudge;
  const judgments = useJudge && runs ? runs + (routed ? 2 : 0) : 0;
  // Routed turns can start with a direct answer. The ordinary draft workflow
  // always invokes a second model on its first turn.
  const baseCalls = provider === "lab_sim" ? 0 : turns + reviews + judgments;
  return { runs, turns, judgments, useJudge, baseCalls, ...(routes && { routes }),
    ...(routed && capabilityRouting && modes.includes("draft_verifier") && { maxRetries: turns / modes.length }) };
}

export function routeBreakdown(turns: Pick<AgentTurnTrace, "routing" | "status" | "modelCalls">[]) {
  const counts = { small: 0, large: 0, review: 0 };
  let largeTurns = 0;
  let complete = turns.length > 0;
  for (const turn of turns) {
    if (turn.routing) counts[turn.routing.route]++;
    if (!turn.routing || turn.status !== "succeeded" || !turn.modelCalls?.length) complete = false;
    if (turn.modelCalls?.some(c => c.role === "large_direct" || c.role === "large_fallback" ||
        c.role === "verifier" || c.role === "rewrite")) {
      largeTurns++;
    }
  }
  return { ...counts, largeRate: complete ? largeTurns / turns.length : null };
}

// Export the evidence without infrastructure diagnostics or raw provider errors.
export function buildTraceReport(result: BatchResponse) {
  const { benchmarkId, plannedTaskIds, locale, provider, modelProfile, aggregates, results } = result;
  return {
    format: "specagent-workflow-traces-v1",
    benchmarkId,
    plannedTaskIds,
    locale,
    provider,
    modelProfile,
    ...(result.routingPolicy && { routingPolicy: result.routingPolicy, routerVersion: result.routerVersion }),
    ...(result.qualityGate && { qualityGate: true }),
    ...(result.capabilityRouting && { capabilityRouting: true }),
    ...(result.controls && { controls: result.controls }),
    verification: aggregates.length === 2 ? summarizeBenchmarkVerification(result) : null,
    aggregates,
    results: results.map((row) => ({
      runId: row.runId,
      mode: row.mode,
      taskId: row.taskId,
      taskTitle: row.taskTitle,
      category: row.category,
      difficulty: row.difficulty,
      status: row.status,
      metrics: row.metrics,
      turnTraces: row.turnTraces,
      toolCalls: row.toolCalls.map(({ turnNumber, toolName, success, input, output, latencyMs, rejectedCandidate }) => ({
        turnNumber, toolName, success, input, output, latencyMs, ...(rejectedCandidate && { rejectedCandidate }),
      })),
    })),
  };
}
