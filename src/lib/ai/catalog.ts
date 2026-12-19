export type AiProvider = "openai" | "siliconflow" | "lab_sim" | "local";

const OPENAI_MODELS = [
  "gpt-6.3-astra",
  "gpt-6-luna",
  "gpt-6.2-sol",
  "gpt-5.4",
  "gpt-5.4-mini",
  "gpt-4.1",
  "gpt-4.1-mini",
  "gpt-4o-mini",
] as const;

const SILICONFLOW_MODELS = [
  "deepseek-ai/DeepSeek-V3",
  "Qwen/Qwen2.5-7B-Instruct",
  "Qwen/Qwen2-7B-Instruct",
] as const;

const LAB_SIM_MODELS = [
  "specagent/lab-sim-balanced",
  "specagent/lab-sim-fast",
  "specagent/lab-sim-auditor",
] as const;

const LOCAL_MODELS = {
  baseline: "Qwen3-4B-Instruct-2507-Q4_K_M",
  draft: "Qwen3-0.6B-Q8_0",
  verifier: "Qwen3-4B-Instruct-2507-Q4_K_M",
  judge: "Qwen3-1.7B-Q8_0",
} as const;

export const PROVIDER_LABELS: Record<AiProvider, string> = {
  openai: "OpenAI",
  siliconflow: "SiliconFlow",
  lab_sim: "Lab Sim",
  local: "Local (llama.cpp)",
};

export const PROVIDER_MODEL_OPTIONS = {
  openai: OPENAI_MODELS,
  siliconflow: SILICONFLOW_MODELS,
  lab_sim: LAB_SIM_MODELS,
  local: [LOCAL_MODELS.baseline, LOCAL_MODELS.draft, LOCAL_MODELS.judge],
} as const satisfies Record<AiProvider, readonly string[]>;

export const DEFAULT_MODELS = {
  local: LOCAL_MODELS,
  openai: {
    baseline: "gpt-6.3-astra",
    draft: "gpt-6-luna",
    verifier: "gpt-6.3-astra",
    judge: "gpt-6.2-sol",
  },
  siliconflow: {
    baseline: "deepseek-ai/DeepSeek-V3",
    draft: "Qwen/Qwen2.5-7B-Instruct",
    verifier: "deepseek-ai/DeepSeek-V3",
    judge: "Qwen/Qwen2-7B-Instruct",
  },
  lab_sim: {
    baseline: "specagent/lab-sim-balanced",
    draft: "specagent/lab-sim-fast",
    verifier: "specagent/lab-sim-balanced",
    judge: "specagent/lab-sim-auditor",
  },
} as const satisfies Record<
  AiProvider,
  {
    baseline: string;
    draft: string;
    verifier: string;
    judge: string;
  }
>;

const KNOWN_MODEL_PROVIDER = new Map<string, AiProvider>(
  Object.entries(PROVIDER_MODEL_OPTIONS).flatMap(([provider, models]) =>
    models.map((model) => [model, provider as AiProvider] as const),
  ),
);

export function getProviderLabel(provider: AiProvider) {
  return PROVIDER_LABELS[provider];
}

export function getModelOptionsForProvider(provider: AiProvider) {
  return [...PROVIDER_MODEL_OPTIONS[provider]];
}

export function getDefaultModelsForProvider(provider: AiProvider) {
  return DEFAULT_MODELS[provider];
}

export function getKnownModelProvider(modelId: string): AiProvider | null {
  return KNOWN_MODEL_PROVIDER.get(modelId) ?? null;
}

export function isKnownModelCompatibleWithProvider(
  modelId: string,
  provider: AiProvider,
) {
  const knownProvider = getKnownModelProvider(modelId);
  return knownProvider === null || knownProvider === provider;
}
