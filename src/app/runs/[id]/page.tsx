import { loadRun } from "@/lib/replay/load-run";
import { pairedHref } from "@/lib/replay/history";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "@/lib/locale-server";
import { translate } from "@/lib/locale";
import { isDatabaseConfigured } from "@/lib/env";
import { buildStorageInfo } from "@/lib/persistence/state";
import { RunReport, MissingRun } from "@/components/runs/run-report";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sample?: string | string[] }>;
};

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
      compareHref={await pairedHref(data.vm, data.source, locale)}
      locale={locale}
      source={data.source}
      warning={data.error ?? (file?.ephemeral ? (file.message ?? undefined) : undefined)}
    />
  );
}
