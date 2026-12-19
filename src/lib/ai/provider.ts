import { createOpenAI, openai } from "@ai-sdk/openai";

import {
  apiProviderConfigSchema,
  type ApiProviderConfigInput,
} from "@/lib/ai/config";
import {
  type AiProvider,
  getDefaultModelsForProvider,
  getModelOptionsForProvider,
} from "@/lib/ai/catalog";

const SILICONFLOW_BASE_URL = "https://api.siliconflow.cn/v1";

// Only the server environment can configure loopback destinations. Keep the
// public request schema limited to remote providers and Lab Sim.
function getLocalModelPorts(): Map<string, number> | null {
  const raw = process.env.SPECAGENT_LOCAL_PORTS;
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

  const ports = new Map<string, number>();
  for (const [id, port] of Object.entries(parsed)) {
    if (
      !/^[\w][\w./:+-]{0,199}$/.test(id) ||
      Object.hasOwn(Object.prototype, id) ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535
    ) {
      return null;
    }
    ports.set(id, port);
  }
  return ports.size ? ports : null;
}

function resolveProviderConfig(input?: ApiProviderConfigInput) {
  if (input == null) return null;
  const parsed = apiProviderConfigSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error("Invalid provider configuration. Remote providers require an API key.");
  }
  return parsed.data;
}

export function getAiProvider(input?: ApiProviderConfigInput): AiProvider {
  const requestConfig = resolveProviderConfig(input);

  if (requestConfig) {
    return requestConfig.provider;
  }

  const configured = process.env.AI_PROVIDER?.trim().toLowerCase();

  if (
    configured === "openai" ||
    configured === "siliconflow" ||
    configured === "local" ||
    configured === "lab_sim"
  ) {
    return configured;
  }

  if (configured) throw new Error("Unsupported AI_PROVIDER.");

  if (process.env.SILICONFLOW_API_KEY?.trim()) {
    return "siliconflow";
  }

  if (process.env.OPENAI_API_KEY?.trim()) {
    return "openai";
  }

  return "lab_sim";
}

export function hasAiProviderCredentials(input?: ApiProviderConfigInput): boolean {
  if (input != null) return apiProviderConfigSchema.safeParse(input).success;

  const provider = getAiProvider(input);

  if (provider === "local") return getLocalModelPorts() !== null;

  if (provider === "lab_sim") {
    return true;
  }

  if (provider === "siliconflow") {
    return Boolean(process.env.SILICONFLOW_API_KEY?.trim());
  }

  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function getDefaultAgentModels(input?: ApiProviderConfigInput) {
  return getDefaultModelsForProvider(getAiProvider(input));
}

export function getModelOptions(input?: ApiProviderConfigInput) {
  const provider = getAiProvider(input);
  if (provider === "local") return [...(getLocalModelPorts()?.keys() ?? [])];
  return getModelOptionsForProvider(provider);
}

export function getLanguageModel(modelId: string, input?: ApiProviderConfigInput) {
  const requestConfig = resolveProviderConfig(input);
  const provider = getAiProvider(requestConfig);

  if (provider === "lab_sim") {
    throw new Error(
      "Lab Sim uses the built-in deterministic runtime and does not expose a remote language model.",
    );
  }

  if (provider === "local") {
    const ports = getLocalModelPorts();
    if (!ports) throw new Error("Missing or invalid SPECAGENT_LOCAL_PORTS.");
    const port = ports.get(modelId);
    if (!port) throw new Error("Unsupported local model.");

    return createOpenAI({
      name: "local",
      baseURL: `http://127.0.0.1:${port}/v1`,
      // Prevent the SDK from falling back to OPENAI_API_KEY.
      apiKey: "local",
      fetch: (url, init) => {
        const headers = new Headers(init?.headers);
        headers.delete("authorization");
        return fetch(url, { ...init, headers, redirect: "error" });
      },
    }).chat(modelId);
  }

  if (!hasAiProviderCredentials(input)) throw new Error("Missing provider credentials.");

  if (provider === "siliconflow") {
    const siliconflow = createOpenAI({
      apiKey: requestConfig?.apiKey || process.env.SILICONFLOW_API_KEY,
      baseURL:
        requestConfig?.baseURL ||
        process.env.SILICONFLOW_BASE_URL?.trim() ||
        SILICONFLOW_BASE_URL,
    });

    return siliconflow.chat(modelId);
  }

  if (requestConfig?.provider === "openai") {
    const openaiProvider = createOpenAI({
      apiKey: requestConfig.apiKey,
      ...(requestConfig.baseURL ? { baseURL: requestConfig.baseURL } : {}),
    });

    return openaiProvider(modelId);
  }

  return openai(modelId);
}
