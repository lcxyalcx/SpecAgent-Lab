import { getLocale } from "@/lib/locale-server";
import { AnalyticsDashboard } from "@/components/dashboard/analytics-dashboard";
import { loadDashboardPayload } from "@/lib/dashboard/load-dashboard";

export default async function DashboardPage() {
  const payload = await loadDashboardPayload(await getLocale());

  return <AnalyticsDashboard payload={payload} />;
}
