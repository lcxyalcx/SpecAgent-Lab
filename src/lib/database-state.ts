import { translate, type Locale } from "@/lib/locale";

export type DatabaseStatus = "ready" | "not_configured" | "unavailable";

export type DatabaseState = {
  status: DatabaseStatus;
  configured: boolean;
  available: boolean;
  message: string | null;
};

export function buildDatabaseState(
  status: DatabaseStatus,
  message: string | null = null,
  locale: Locale = "en",
): DatabaseState {
  const t = translate(locale);
  return {
    status,
    configured: status !== "not_configured",
    available: status === "ready",
    message: message ?? (status === "not_configured"
      ? t("Set DATABASE_URL to save runs to the database.", "设置 DATABASE_URL 后即可将结果保存到数据库。")
      : null),
  };
}

export function isDatabaseReady(state: DatabaseState | null | undefined) {
  return state?.status === "ready";
}
