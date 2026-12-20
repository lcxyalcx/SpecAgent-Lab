import { loadDemoRows } from "@/lib/runs/demo";
import { buildDashboardPayload, normalizeDbRun } from "@/lib/dashboard/build-payload";
import type { Locale } from "@/lib/locale";
import type { BatchQuery, DashboardPayload, NormalizedRun } from "@/lib/dashboard/types";
import { listFileRuns, toDashboardRunRow } from "@/lib/persistence/file-store";
import { formatDatabaseError, getDatabaseState, getPrisma, withDatabaseTimeout } from "@/lib/db";

const RECENT_RUN_LIMIT = 250;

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
  const rows = demo ? (await loadDemoRows(locale)).map(normalizeDbRun).filter(row => row !== null) : history;
  return {
    ...buildDashboardPayload(rows, source, locale, query),
    databaseMessage,
  };
}
