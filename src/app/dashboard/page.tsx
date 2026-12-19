import { getLocale } from "@/lib/locale-server";
import { AnalyticsDashboard } from "@/components/dashboard/analytics-dashboard";
import { loadDashboardPayload } from "@/lib/dashboard/load-dashboard";
import type { BatchQuery } from "@/lib/dashboard/types";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Partial<Record<keyof BatchQuery, string | string[]>>>;
}) {
  const { batch, provider, run } = await searchParams;
  const payload = await loadDashboardPayload(await getLocale(), {
    batch: Array.isArray(batch) ? "" : batch,
    provider: Array.isArray(provider) ? "" : provider,
    run: Array.isArray(run) ? "" : run,
  });

  return <AnalyticsDashboard key={payload.selected?.href} payload={payload} />;
}
