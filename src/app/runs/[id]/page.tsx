import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "@/lib/locale-server";
import { translate, type Locale } from "@/lib/locale";
import { formatDatabaseError, getPrisma, withDatabaseTimeout } from "@/lib/db";
import { isDatabaseConfigured } from "@/lib/env";
import { getFileRunById, toRunDetailRow } from "@/lib/persistence/file-store";
import { buildStorageInfo } from "@/lib/persistence/state";
import { buildRunDetailViewModel } from "@/lib/runs/run-detail";
import { RunReport, MissingRun } from "@/components/runs/run-report";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sample?: string | string[] }>;
};

// The page and metadata use the same request-scoped snapshot, never a cross-user cache.
const loadRun = cache(async (id: string, locale: Locale, sample?: string) => {
  if (id === "routing-example") {
    const { routingExample } = await import("@/lib/runs/routing-example");
    return { vm: routingExample(locale), source: "archive" as const };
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

async function resolveRun({ params, searchParams }: PageProps) {
  const [{ id }, { sample }, locale] = await Promise.all([params, searchParams, getLocale()]);
  const data = await loadRun(id, locale, typeof sample === "string" ? sample : undefined);
  return { id, data, locale };
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { data, locale } = await resolveRun(props);
  const t = translate(locale);
  const title = data.vm?.benchmarkMeta.taskTitle || data.vm?.name || t("Run details", "运行详情");
  return { title: title + " · SpecAgent Lab", robots: { index: false, follow: false } };
}

export default async function RunDetailPage(props: PageProps) {
  const { id, data, locale } = await resolveRun(props);
  if (!data.vm) {
    if (!data.error && isDatabaseConfigured()) notFound();
    return <MissingRun id={id} locale={locale} error={data.error} />;
  }
  const file = data.source === "file" ? buildStorageInfo("file", undefined, locale) : null;
  return (
    <RunReport
      key={data.vm.id}
      vm={data.vm}
      locale={locale}
      source={data.source}
      warning={data.error ?? (file?.ephemeral ? (file.message ?? undefined) : undefined)}
    />
  );
}
