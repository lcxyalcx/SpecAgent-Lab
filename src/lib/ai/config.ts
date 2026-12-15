import { z } from "zod";

export const aiProviderSchema = z.enum(["openai", "siliconflow", "lab_sim"]);

export const apiProviderConfigSchema = z
  .object({
    provider: aiProviderSchema,
    apiKey: z.string().trim().max(300).default(""),
    baseURL: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim().length === 0 ? undefined : value,
      z.string().trim().url().max(500).optional(),
    ),
  })
  .superRefine((value, context) => {
    if (value.provider === "lab_sim") {
      return;
    }

    if (!value.apiKey.trim()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["apiKey"],
        message: "API Key is required for remote providers.",
      });
    }
  });

export type ApiProviderConfig = z.infer<typeof apiProviderConfigSchema>;

export type ApiProviderConfigInput = Partial<ApiProviderConfig> | null | undefined;

export const CLIENT_API_CONFIG_STORAGE_KEY = "specagent-lab.api-config";

export function isLocalSimulationProvider(
  value: Pick<ApiProviderConfig, "provider"> | ApiProviderConfigInput | null | undefined,
) {
  return value?.provider === "lab_sim";
}

export function isApiProviderConfigReady(value: ApiProviderConfigInput) {
  const parsed = apiProviderConfigSchema.safeParse(value);

  if (!parsed.success) {
    return false;
  }

  return parsed.data.provider === "lab_sim" || Boolean(parsed.data.apiKey.trim());
}

export function sanitizeApiProviderConfig(
  value: ApiProviderConfigInput,
): Omit<ApiProviderConfig, "apiKey"> | null {
  const parsed = apiProviderConfigSchema.safeParse(value);

  if (!parsed.success) {
    return null;
  }

  return {
    provider: parsed.data.provider,
    // Custom URL paths, query strings and userinfo may contain secrets.
    ...(parsed.data.baseURL ? { baseURL: new URL(parsed.data.baseURL).origin } : {}),
  };
}
