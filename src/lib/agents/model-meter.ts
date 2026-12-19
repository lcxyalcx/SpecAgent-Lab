import { generateText, NoObjectGeneratedError, type LanguageModelUsage, type Output, type ToolSet } from "ai";

import type { ModelCallTrace } from "@/lib/agents/conversation";

// Both workflows have the same budget for tool-enabled final responses.
export const AGENT_OUTPUT_LIMITS = { answer: 512, draft: 384, review: 192 } as const;

type Step = {
  response: { modelId: string; body?: unknown };
  usage: LanguageModelUsage;
  finishReason?: string;
};

type Generation = Step & {
  text?: string;
  steps?: Step[];
  totalUsage?: LanguageModelUsage;
};

function responseModel({ modelId, body }: Step["response"]) {
  // The SDK substitutes the requested model if the endpoint omits its model.
  if (body && typeof body === "object") {
    return "model" in body && typeof body.model === "string" ? body.model : null;
  }
  return modelId || null;
}

function reportedCounts({ usage }: Step) {
  // OpenAI adapters substitute zero for fields absent from a partial usage
  // object. Inspect the provider fields before treating a zero as measured.
  const raw = usage.raw;
  if (raw) {
    const input = raw.prompt_tokens ?? raw.input_tokens;
    const output = raw.completion_tokens ?? raw.output_tokens;
    const details = raw.prompt_tokens_details ?? raw.input_tokens_details;
    return {
      input: typeof input === "number" ? input : null,
      output: typeof output === "number" ? output : null,
      cached:
        details && typeof details === "object" && "cached_tokens" in details &&
        typeof details.cached_tokens === "number"
          ? details.cached_tokens
          : null,
    };
  }
  return {
    input: usage.inputTokens ?? null,
    output: usage.outputTokens ?? null,
    cached: usage.inputTokenDetails?.cacheReadTokens ?? null,
  };
}

/** Record one SDK generation. Callers that use tools pass onStepFinish to
 * generateText so a failed later step does not erase earlier usage. */
export async function measureGeneration<T extends Generation>(
  calls: ModelCallTrace[],
  role: ModelCallTrace["role"],
  requestedModel: string,
  generate: (onStepFinish: (step: Step) => void) => Promise<T>,
): Promise<T> {
  const started = performance.now();
  const finished: Step[] = [];
  let result: Generation | undefined;
  let complete = false;
  try {
    const generated = await generate((step) => {
      finished.push(step);
    });
    result = generated;
    complete = true;
    return generated;
  } catch (error) {
    // Invalid structured output can still be billed. Keep that attempt
    // separate from any subsequent JSON or plain-text fallback.
    if (NoObjectGeneratedError.isInstance(error) && error.response && error.usage) {
      result = { response: error.response, usage: error.usage, finishReason: error.finishReason };
    }
    throw error;
  } finally {
    const steps = result ? (result.steps ?? [result]) : finished;
    const counts = steps.map(reportedCounts);
    const total = result?.totalUsage ?? result?.usage;

    function tokens(field: keyof ReturnType<typeof reportedCounts>, value?: number) {
      if (!counts.some((step) => step[field] != null)) return null;
      // totalUsage already includes every tool step. Only sum steps if the
      // generation failed and the SDK did not return its aggregate.
      return value ?? counts.reduce((sum, step) => sum + (step[field] ?? 0), 0);
    }
    const last = steps.at(-1);
    calls.push({
      role,
      requestedModel,
      responseModel: last ? responseModel(last.response) : null,
      inputTokens: tokens("input", total?.inputTokens),
      outputTokens: tokens("output", total?.outputTokens),
      cachedInputTokens: counts.some((step) => step.cached == null)
        ? null
        : tokens("cached", total?.inputTokenDetails?.cacheReadTokens),
      latencyMs: Math.round(performance.now() - started),
      success: complete && (result?.text == null || result.text.trim().length > 0),
      ...(steps.some((step) => step.finishReason === "length") && { truncated: true }),
      usageMissing: !result || counts.some((step) => step.input == null || step.output == null),
      stepCount: steps.length,
    });
  }
}

export function measureAgentText<TOOLS extends ToolSet, OUTPUT extends Output.Output = Output.Output<string, string>>(
  calls: ModelCallTrace[],
  role: ModelCallTrace["role"],
  requestedModel: string,
  options: Parameters<typeof generateText<TOOLS, OUTPUT>>[0] & { onStepFinish?: never },
) {
  return measureGeneration(calls, role, requestedModel, (onStepFinish) =>
    generateText<TOOLS, OUTPUT>({ maxRetries: 0, ...options, onStepFinish }),
  );
}
