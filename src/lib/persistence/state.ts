import { translate, type Locale } from "@/lib/locale";

export type StorageTarget = "database" | "file" | "mixed" | "none";

export type StorageInfo = {
  target: StorageTarget;
  label: string;
  message: string | null;
  ephemeral: boolean;
};

function isEphemeralFileStorage() {
  return process.env.VERCEL === "1";
}

function defaultFileMessage(ephemeral: boolean, locale: Locale) {
  const t = translate(locale);
  return ephemeral
    ? t("Temporary files are available in Run details and Dashboard on this instance. Restarting or scaling may erase them.", "可在当前实例的运行详情和评测结果页中查看临时文件。服务重启或扩容后，文件可能丢失。")
    : t("Run details and Dashboard can read local files without a PostgreSQL connection.", "无需连接 PostgreSQL，运行详情和评测结果页都能读取本地文件。");
}

export function buildStorageInfo(
  target: StorageTarget,
  message?: string | null,
  locale: Locale = "en",
): StorageInfo {
  const t = translate(locale);
  const ephemeral = target === "file" || target === "mixed"
    ? isEphemeralFileStorage()
    : false;

  if (target === "database") {
    return {
      target,
      label: t("Database", "数据库"),
      message:
        message ??
        t("Open Run details or Dashboard to review the saved results.", "结果已保存，可在运行详情或评测结果页中查看。"),
      ephemeral: false,
    };
  }

  if (target === "file") {
    return {
      target,
      label: ephemeral ? t("Temporary files", "临时文件") : t("Local files", "本地文件"),
      message: message ?? defaultFileMessage(ephemeral, locale),
      ephemeral,
    };
  }

  if (target === "mixed") {
    return {
      target,
      label: ephemeral ? t("Database + temporary files", "数据库和临时文件") : t("Database + local files", "数据库和本地文件"),
      message:
        message ??
        t(`Some runs were saved to the database. The rest were saved to ${ephemeral ? "temporary files" : "local files"} when the database was unavailable.`, `部分结果保存在数据库，其余结果在数据库不可用时保存到了${ephemeral ? "临时文件" : "本地文件"}。`),
      ephemeral,
    };
  }

  return {
    target: "none",
    label: t("Not saved", "未保存"),
    message: message ?? t("Could not save the results. Copy them before refreshing.", "结果未能保存，请在刷新前复制。"),
    ephemeral: false,
  };
}
