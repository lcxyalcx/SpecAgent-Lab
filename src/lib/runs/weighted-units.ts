import type { ModelCallTrace } from "@/lib/agents/conversation";

/** The published Qwen routing trial uses large-model input tokens as its unit. */
export function weightedUnits(call: ModelCallTrace): number | null {
  const { role, inputTokens, outputTokens, usageMissing } = call;
  if (
    role === "judge" ||
    usageMissing ||
    inputTokens === null ||
    !Number.isSafeInteger(inputTokens) ||
    inputTokens < 0 ||
    outputTokens === null ||
    !Number.isSafeInteger(outputTokens) ||
    outputTokens < 0
  )
    return null;

  const units = inputTokens + 4 * outputTokens;
  return role === "draft" || role === "small_direct" ? units / 5 : units;
}
