import { translate, type Locale } from "@/lib/locale";
import { PrismaClient } from "@prisma/client";

import {
  buildDatabaseState,
  type DatabaseState,
} from "@/lib/database-state";
import { isDatabaseConfigured } from "@/lib/env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

const DATABASE_STATE_TTL_MS = 15_000;
const DATABASE_OPERATION_TIMEOUT_MS = 3_000;

let databaseStateCache:
  | {
      state: Record<Locale, DatabaseState>;
      expiresAt: number;
    }
  | undefined;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super(
      "DATABASE_URL is not set. Add a PostgreSQL connection string in .env locally or in your Vercel project environment variables.",
    );
    this.name = "DatabaseNotConfiguredError";
  }
}

export class DatabaseUnavailableError extends Error {
  constructor(message?: string) {
    super(
      message ??
        "DATABASE_URL is configured, but the database is currently unavailable.",
    );
    this.name = "DatabaseUnavailableError";
  }
}

export function getPrisma(): PrismaClient {
  if (!isDatabaseConfigured()) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient();
  }

  return globalForPrisma.prisma;
}

export async function getDatabaseState(options?: { force?: boolean; locale?: Locale } | Locale): Promise<DatabaseState> {
  const { force, locale = "en" } = typeof options === "string" ? { locale: options } : options ?? {};
  if (!isDatabaseConfigured()) {
    return buildDatabaseState("not_configured", null, locale);
  }

  const now = Date.now();

  if (
    !force &&
    databaseStateCache &&
    databaseStateCache.expiresAt > now
  ) {
    return databaseStateCache.state[locale];
  }

  try {
    const prisma = getPrisma();
    await withDatabaseTimeout(prisma.$queryRaw`SELECT 1`);

    const ready = buildDatabaseState("ready");
    const state = { en: ready, zh: ready };
    databaseStateCache = {
      state,
      expiresAt: now + DATABASE_STATE_TTL_MS,
    };
    return state[locale];
  } catch (error) {
    const state = {
      en: buildDatabaseState("unavailable", formatDatabaseError(error)),
      zh: buildDatabaseState("unavailable", formatDatabaseError(error, "zh")),
    };
    databaseStateCache = {
      state,
      expiresAt: now + DATABASE_STATE_TTL_MS,
    };
    return state[locale];
  }
}

export function resetDatabaseStateCache() {
  databaseStateCache = undefined;
}

export async function withDatabaseTimeout<T>(
  operation: Promise<T>,
  timeoutMs = DATABASE_OPERATION_TIMEOUT_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await new Promise<T>((resolve, reject) => {
      timer = setTimeout(() => {
        reject(
          new DatabaseUnavailableError(
            `Database operation timed out after ${timeoutMs}ms.`,
          ),
        );
      }, timeoutMs);

      operation.then(resolve).catch(reject);
    });
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export function formatDatabaseError(error: unknown, locale: Locale = "en") {
  const t = translate(locale);
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";

  const unreachableMatch = message.match(
    /Can't reach database server at `([^`]+)`/,
  );
  if (unreachableMatch) {
    return t(`Could not reach ${unreachableMatch[1]}. Check that the database is running and accessible from this server.`, `无法连接 ${unreachableMatch[1]}，请检查数据库是否正常运行，以及当前服务器能否访问。`);
  }

  if (/authentication/i.test(message) || /password/i.test(message)) {
    return t("Database authentication failed. Check the credentials and permissions for DATABASE_URL.", "数据库验证失败，请检查 DATABASE_URL 中的账号、密码和权限。");
  }

  if (/DATABASE_URL is not set/i.test(message)) {
    return t("Set DATABASE_URL to save runs to the database.", "设置 DATABASE_URL 后即可将结果保存到数据库。");
  }

  if (/timed out after \d+ms/i.test(message)) {
    return t("The database connection timed out. The app will try local files. Check the server and network.", "数据库连接超时，将尝试使用本地文件。请检查数据库服务和网络。");
  }

  return t("Could not read the database. Check DATABASE_URL, network access and migration status.", "无法读取数据库，请检查 DATABASE_URL、网络连接和迁移状态。");
}
