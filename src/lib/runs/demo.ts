import { runBenchmark, type BenchmarkMode } from "@/lib/benchmark/runner";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import type { Locale } from "@/lib/locale";
import { buildRunDetailViewModel, type RunDetailViewModel } from "./run-detail";

const taskIds = [
  "travel-japan-family-rail",
  "travel-pet-friendly-weekend",
  "prd-self-service-returns",
];
const modes: BenchmarkMode[] = ["baseline", "draft_verifier"];
// Bind links to the task and workflow, independently of the order returned by the runner.
const samples = taskIds
  .flatMap((taskId) => modes.map((mode) => ({ taskId, mode })))
  .map((sample, index) => ({ ...sample, id: "sample-" + index }));
const defaultSample = samples[1]; // Japan rail, draft and verify.

// Rebuild just the requested conversation for direct links. The query never selects
// a provider, model, prompt or task outside this local demo.
export async function loadDemoRows(locale: Locale, sample?: string) {
  const selected =
    sample === undefined ? undefined : (samples.find((s) => s.id === sample) ?? defaultSample);
  const batch = await runBenchmark({
    locale,
    taskIds: selected ? [selected.taskId] : taskIds,
    modes: selected ? [selected.mode] : modes,
    providerConfig: { provider: "lab_sim" },
    persistRuns: false,
  });
  const createdAt = new Date();
  const tasks = getBenchmarkTasks(locale);
  const { modelProfile } = batch;
  return batch.results.map((run): Parameters<typeof buildRunDetailViewModel>[0] => {
    const { id } = samples.find((s) => s.taskId === run.taskId && s.mode === run.mode)!;
    const task = tasks.find((t) => t.id === run.taskId)!;
    const single = run.mode === "baseline";
    const lastTurn = run.turnTraces.at(-1);
    return {
      id,
      name: task.title,
      createdAt,
      startedAt: null,
      finishedAt: null,
      status: run.status === "succeeded" ? "SUCCEEDED" : "FAILED",
      agentConfig: {
        mode: single ? "BASELINE" : "DRAFT_VERIFIER",
        model: single ? modelProfile.baseline : modelProfile.draft + " -> " + modelProfile.verifier,
        name: "Lab Sim",
      },
      input: {
        locale,
        mode: run.mode,
        taskId: task.id,
        provider: batch.provider,
        benchmarkId: "sample",
        modelProfile,
        userPrompt: task.initialPrompt,
        conversation: [task.initialPrompt, ...task.followUpTurns],
        difficulty: task.difficulty,
        enabledTools: task.suggestedTools,
      },
      benchmarkTask: {
        title: task.title,
        category: task.category,
        difficulty: { easy: 2, medium: 3, hard: 5 }[task.difficulty],
      },
      summary: {
        expectedRunCount: samples.length,
        plannedTaskIds: taskIds,
        plannedModes: modes,
        draftAccepted: run.draftAccepted,
        verifierReason: run.verifierReason,
        verifierDecision: lastTurn?.verifierDecision,
        confidenceScore: lastTurn?.confidenceScore,
      },
      metrics: {
        ...run.metrics,
        turnCount: run.turnCount,
        toolCallCount: run.toolCallCount,
        toolErrorCount: run.toolErrorCount,
        totalTokens: run.turnTraces.reduce((sum, turn) => sum + turn.totalTokens, 0),
      },
      output: {
        turnTraces: run.turnTraces,
        outputText: run.outputText,
        error: run.error,
        toolCallTurns: run.toolCalls.map((call) => call.turnNumber),
      },
      toolCalls: run.toolCalls.map((call, i) => ({
        id: id + "-tool-" + (i + 1),
        sequence: i + 1,
        toolName: call.toolName,
        status: call.success ? "SUCCEEDED" : "FAILED",
        latencyMs: call.latencyMs,
        input: call.input,
        output: call.output,
        error: call.error,
      })),
    };
  });
}

export async function loadDemoRun(
  locale: Locale,
  sample = defaultSample.id,
): Promise<RunDetailViewModel> {
  const [row] = await loadDemoRows(locale, sample);
  return { ...buildRunDetailViewModel(row, locale), dashboardHref: "/dashboard" };
}
