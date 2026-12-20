import { cache } from "react";
import type { Locale } from "@/lib/locale";
import { formatDatabaseError, getPrisma, withDatabaseTimeout } from "@/lib/db";
import { isDatabaseConfigured } from "@/lib/env";
import { getFileRunById, toRunDetailRow } from "@/lib/persistence/file-store";
import { buildRunDetailViewModel } from "@/lib/runs/run-detail";

// The page and metadata use the same request-scoped snapshot, never a cross-user cache.
export const loadRun = cache(async (id: string, locale: Locale, sample?: string) => {
  if (id === "routing-example") {
    const { archiveSample, routingExample } = await import("@/lib/runs/routing-example");
    if (!archiveSample(sample)) return { error: undefined };
    return { vm: routingExample(locale, sample), source: "archive" as const };
  }
  if (id === "demo-run") {
    const { loadDemoRun } = await import("@/lib/runs/demo");
    return { vm: await loadDemoRun(locale, sample), source: "demo" as const };
  }
  let error: string | undefined;
  if (isDatabaseConfigured()) {
    try {
      const run = await withDatabaseTimeout(
        getPrisma().run.findUnique({
          where: { id },
          include: {
            agentConfig: true,
            benchmarkTask: true,
            toolCalls: { orderBy: { sequence: "asc" } },
          },
        }),
      );
      if (run) return { vm: buildRunDetailViewModel(run, locale), source: "database" as const };
    } catch (e) {
      error = formatDatabaseError(e, locale);
    }
  }
  const file = await getFileRunById(id);
  if (file)
    return {
      vm: buildRunDetailViewModel(toRunDetailRow(file), locale),
      source: "file" as const,
      error,
    };
  return { error };
});
