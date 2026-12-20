import answers from "../../../docs/zh/quality-routing-answers.json";
import measurements from "../../../docs/zh/quality-routing-measurements.json";
import type { ModelCallTrace } from "@/lib/agents/conversation";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import { finalRoute, routeCounts } from "@/lib/dashboard/routing";
import type { Locale } from "@/lib/locale";
import {
  buildProductInterpretation,
  buildRunDetailViewModel,
  type RunDetailViewModel,
} from "./run-detail";

export const defaultArchiveTask = "travel-pet-friendly-weekend";
type ArchiveTask = keyof typeof answers;
type ArchiveMode = "baseline" | "difficulty" | "quality";

export function archiveSample(sample?: string) {
  const [mode, taskId, context, ...rest] = (sample ?? "quality:" + defaultArchiveTask).split(":");
  if (
    (mode !== "quality" && mode !== "difficulty" && mode !== "baseline") ||
    !Object.hasOwn(answers, taskId) ||
    (context !== undefined && (mode !== "baseline" || context !== "difficulty")) ||
    rest.length
  )
    return null;
  const team = mode === "difficulty" || context === "difficulty" ? "difficulty" : "quality";
  return { mode: mode as ArchiveMode, taskId: taskId as ArchiveTask, team } as const;
}

// The tuple order is defined in the public measurements file. The archive
// records the configured models but no response IDs or cache counters.
function readCall([role, stepCount, inputTokens, outputTokens, latencyMs]: (string | number)[]) {
  if (
    (role !== "baseline" &&
      role !== "small_direct" &&
      role !== "large_direct" &&
      role !== "draft" &&
      role !== "verifier" &&
      role !== "large_fallback") ||
    typeof stepCount !== "number" ||
    typeof inputTokens !== "number" ||
    typeof outputTokens !== "number" ||
    typeof latencyMs !== "number"
  )
    throw new Error("Unexpected archived model call");

  const models = measurements.models;
  const requestedModel =
    role === "small_direct" || role === "draft"
      ? models.draft
      : role === "verifier"
        ? models.verifier
        : models.baseline;
  return {
    role,
    requestedModel,
    responseModel: null,
    inputTokens,
    outputTokens,
    cachedInputTokens: null,
    latencyMs,
    stepCount,
    usageMissing: false,
    success: measurements.execution.clean,
  } satisfies ModelCallTrace;
}

/** Read only the published Chinese replay. No inference or persistence. */
export function routingExample(locale: Locale, sample?: string): RunDetailViewModel {
  const selection = archiveSample(sample);
  if (!selection) throw new Error("Unknown routing example");
  const { mode, taskId, team } = selection;
  const baseline = mode === "baseline";
  const record = answers[taskId];
  const result = record[mode];
  const run = measurements.series.find((row) => row.id === taskId)?.[mode];
  const window = measurements.windows.find((row) => row.taskId === taskId && row.mode === mode);
  if (
    !run ||
    !window ||
    !measurements.execution.clean ||
    run.turns.length !== record.user.length ||
    run.turns.length !== result.answers.length ||
    run.turns.length !== record.route.length
  ) {
    throw new Error("Incomplete routing example");
  }

  const task = getBenchmarkTasks("zh").find((item) => item.id === taskId);
  const toolCalls = result.tools.map(([turnNumber, toolName, input, output], i) => {
    if (
      typeof turnNumber !== "number" ||
      typeof toolName !== "string" ||
      !output ||
      typeof output !== "object" ||
      !("ok" in output) ||
      !output.ok
    ) {
      throw new Error("Unexpected archived tool call");
    }
    return {
      id: "routing-example-tool-" + (i + 1),
      sequence: i + 1,
      turnNumber,
      toolName,
      status: "SUCCEEDED" as const,
      input,
      output,
      error: null,
      latencyMs:
        "latencyMs" in output && typeof output.latencyMs === "number" ? output.latencyMs : null,
    };
  });
  const turnTraces = run.turns.map(({ ms, calls }, i) => {
    const turnNumber = i + 1;
    const modelCalls = calls.map(readCall);
    const inputTokens = modelCalls.reduce((n, call) => n + call.inputTokens, 0);
    const outputTokens = modelCalls.reduce((n, call) => n + call.outputTokens, 0);
    const routing = baseline ? undefined : record.route[i];
    // In this trial all reviewed drafts passed review. The later rule
    // check could still reject the candidate and request a new answer.
    const reviewed = routing?.route === "review";
    return {
      turnNumber,
      status: "succeeded",
      userPrompt: record.user[i],
      assistantResponse: result.answers[i],
      routing,
      modelCalls,
      latencyMs: ms,
      estimatedCostUsd: null,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      toolCallCount: toolCalls.filter((call) => call.turnNumber === turnNumber).length,
      toolErrorCount: 0,
      draftAccepted: reviewed ? true : null,
      verifierDecision: reviewed ? "accept" : null,
      verifierEscalated: baseline
        ? null
        : modelCalls.some((call) => call.role !== "small_direct" && call.role !== "draft"),
    };
  });
  const vm = buildRunDetailViewModel(
    {
      id: sample ? "routing-example:" + sample : "routing-example",
      name: record.title,
      status: "SUCCEEDED",
      createdAt: new Date(window.start),
      startedAt: new Date(window.start),
      finishedAt: new Date(window.end),
      agentConfig: {
        name: baseline ? measurements.models.baseline : measurements.versions[team],
        mode: baseline ? "BASELINE" : "DRAFT_VERIFIER",
        model: baseline ? measurements.models.baseline : measurements.models.verifier,
      },
      benchmarkTask: null,
      toolCalls,
      input: {
        locale: "zh",
        provider: measurements.provider,
        benchmarkId: measurements.batch,
        taskId,
        taskTitle: record.title,
        category: task?.category,
        difficulty: task?.difficulty,
        routerVersion: measurements.versions[team],
        routingPolicy: "difficulty",
        qualityGate: mode === "quality",
        modelProfile: measurements.models,
        userPrompt: record.user[0],
        conversation: record.user,
      },
      output: {
        turnTraces,
        outputText: result.answers.at(-1),
        toolCallTurns: toolCalls.map((call) => call.turnNumber),
      },
      metrics: {
        latencyMs: run.ms,
        estimatedCostUsd: null,
        judgeControlsPassed: measurements.controls.passed,
        evaluationMethod: "llm_judge",
      },
      summary: { turnCount: run.turns.length },
    },
    locale,
  );

  // The public trial did not record a separate duration for rule checks.
  vm.dashboardHref = "/dashboard";
  if (mode !== "quality") return vm;
  for (const { turn, escalated, reasons, candidate } of record.checks) {
    vm.turnTraces[turn - 1].archivedCheck = { escalated, reasons, candidate };
  }
  vm.routingSummary = routeCounts([
    {
      mode: "draft_verifier",
      turnCount: vm.turnCount,
      routes: vm.turnTraces.map((trace) =>
        finalRoute(trace.routing?.route, trace.archivedCheck?.escalated),
      ),
    },
  ]);
  vm.verifierEscalationRate = vm.routingSummary.largeRate;
  vm.productInterpretation = buildProductInterpretation(vm, locale);
  return vm;
}
