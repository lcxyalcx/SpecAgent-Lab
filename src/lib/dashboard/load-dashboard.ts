import { runBenchmark } from "@/lib/benchmark/runner";
import { getBenchmarkTasks } from "@/lib/benchmark/tasks";
import { buildDashboardPayload, normalizeDbRun } from "@/lib/dashboard/build-payload";
import type { Locale } from "@/lib/locale";
import type { BatchQuery, DashboardPayload, NormalizedRun } from "@/lib/dashboard/types";
import { listFileRuns, toDashboardRunRow } from "@/lib/persistence/file-store";
import { formatDatabaseError, getDatabaseState, getPrisma, withDatabaseTimeout } from "@/lib/db";

const RECENT_RUN_LIMIT = 250;

// An empty workspace previews the same ten-turn tasks and scoring code as a saved batch.
async function sampleRows(locale: Locale) {
  const batch = await runBenchmark({
    locale, taskIds: ["travel-japan-family-rail", "travel-pet-friendly-weekend", "prd-self-service-returns"],
    modes: ["baseline", "draft_verifier"], providerConfig: { provider: "lab_sim" }, persistRuns: false,
  });
  return batch.results.map((r, i) => {
    const task = getBenchmarkTasks(locale).find(t => t.id === r.taskId)!;
    return normalizeDbRun({
      id: "sample-" + i, name: r.taskTitle, createdAt: new Date(), startedAt: null, finishedAt: null,
      status: r.status === "succeeded" ? "SUCCEEDED" : "FAILED",
      agentConfig: { mode: r.mode === "baseline" ? "BASELINE" : "DRAFT_VERIFIER" },
      input: {
        locale, taskId: r.taskId, provider: batch.provider, benchmarkId: "sample",
        modelProfile: batch.modelProfile, conversation: [task.initialPrompt, ...task.followUpTurns],
      },
      benchmarkTask: { category: r.category, difficulty: task.difficulty === "hard" ? 5 : task.difficulty === "medium" ? 3 : 2 },
      summary: { expectedRunCount: batch.results.length, plannedTaskIds: batch.plannedTaskIds },
      metrics: {
        ...r.metrics, turnCount: r.turnCount, toolCallCount: r.toolCallCount, toolErrorCount: r.toolErrorCount,
        totalTokens: r.turnTraces.reduce((sum, turn) => sum + turn.totalTokens, 0),
      },
      output: { turnTraces: r.turnTraces, outputText: r.outputText },
    })!;
  });
}

export async function loadDashboardPayload(locale: Locale = "en", query: BatchQuery = {}): Promise<DashboardPayload> {
  const [fileRows, database] = await Promise.all([listFileRuns(RECENT_RUN_LIMIT), getDatabaseState(locale)]);
  const byId = new Map<string, NormalizedRun>();
  for (const file of fileRows) {
    const row = normalizeDbRun(toDashboardRunRow(file));
    if (row) byId.set(row.id, row);
  }

  let databaseMessage = database.configured && !database.available ? database.message : null;
  if (database.available) {
    try {
      const rows = await withDatabaseTimeout(getPrisma().run.findMany({
        orderBy: { createdAt: "desc" },
        take: RECENT_RUN_LIMIT,
        select: {
          id: true, name: true, status: true, input: true, output: true, summary: true,
          metrics: true, createdAt: true, startedAt: true, finishedAt: true,
          agentConfig: { select: { mode: true } },
          benchmarkTask: { select: { category: true, difficulty: true, slug: true } },
        },
      }));
      for (const data of rows) {
        const row = normalizeDbRun({ ...data, storage: "database" });
        if (row) byId.set(row.id, row);
      }
    } catch (error) {
      databaseMessage = formatDatabaseError(error, locale);
    }
  }
  const history = [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, RECENT_RUN_LIMIT);
  const demo = !history.length && !Object.values(query).some(v => v !== undefined);
  const source = demo ? (databaseMessage ? "unavailable" : "demo") : (database.available ? "database" : "file");
  return {
    ...buildDashboardPayload(demo ? await sampleRows(locale) : history, source, locale, query),
    databaseMessage,
  };
}
