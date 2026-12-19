import { toolOutcome } from "@/lib/agents/tool-outcome";
import { stepCountIs } from "ai";

import type { ApiProviderConfigInput } from "@/lib/ai/config";
import {
  buildFullHistoryContextPrompt,
  type AgentTurnTrace,
  type ModelCallTrace,
  normalizeConversation,
  type ConversationMessage,
  type RuntimeContextSnapshot,
} from "@/lib/agents/conversation";
import { runLabSimBaselineAgent } from "@/lib/agents/lab-sim";
import { AGENT_OUTPUT_LIMITS, measureAgentText } from "@/lib/agents/model-meter";
import { getAiProvider } from "@/lib/ai/provider";
import { getLanguageModel } from "@/lib/ai/provider";
import { specAgentTools } from "@/lib/tools";

const MODEL_PRICING_USD_PER_1M_TOKENS: Record<
  string,
  { input: number; output: number }
> = {
  "gpt-4.1": { input: 2, output: 8 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-4.1-nano": { input: 0.1, output: 0.4 },
  "gpt-4o": { input: 2.5, output: 10 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-5": { input: 1.25, output: 10 },
  "gpt-5-mini": { input: 0.25, output: 2 },
  "gpt-5-nano": { input: 0.05, output: 0.4 },
  "gpt-5.4": { input: 1.25, output: 10 },
  "gpt-5.4-mini": { input: 0.25, output: 2 },
};

const DEFAULT_MODEL_PRICING = { input: 1, output: 4 };
const MAX_AGENT_STEPS = 6;

export type EnabledToolName = keyof typeof specAgentTools;

export type BaselineAgentInput = {
  locale?: import("@/lib/locale").Locale;
  directRole?: "small_direct" | "large_direct" | "large_fallback";
  systemPrompt: string;
  userPrompt: string;
  conversation?: ConversationMessage[];
  model: string;
  enabledTools: EnabledToolName[];
  benchmarkTaskId?: string;
  providerConfig?: ApiProviderConfigInput;
};

export type RunToolCallRecord = {
  toolCallId: string;
  rejectedCandidate?: boolean;
  turnNumber?: number;
  toolName: string;
  stepNumber: number | null;
  input: unknown;
  output: unknown | null;
  success: boolean;
  latencyMs: number;
  error: string | null;
};

export type RunResult = {
  status: "succeeded" | "failed";
  benchmarkTaskId: string | null;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  conversation: ConversationMessage[];
  outputText: string;
  error: string | null;
  startedAt: string;
  finishedAt: string;
  latencyMs: number;
  toolCalls: RunToolCallRecord[];
  context: RuntimeContextSnapshot;
  turnTrace: AgentTurnTrace;
  turnTraces: AgentTurnTrace[];
  metrics: {
    toolCallCount: number;
    toolErrorCount: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
};

export async function runBaselineAgent(
  input: BaselineAgentInput,
): Promise<RunResult> {
  if (getAiProvider(input.providerConfig) === "lab_sim") {
    return runLabSimBaselineAgent(input);
  }

  const startedAt = new Date();
  const modelCalls: ModelCallTrace[] = [];
  const toolCalls = new Map<string, RunToolCallRecord>();
  const activeTools = input.enabledTools.filter(isEnabledToolName);
  const conversation = normalizeConversation({
    userPrompt: input.userPrompt,
    conversation: input.conversation,
  });
  const promptState = buildFullHistoryContextPrompt(conversation);
  const currentUserPrompt = promptState.currentUserPrompt;
  const prompt = promptState.prompt;

  try {
    const result = await measureAgentText(modelCalls, input.directRole ?? "baseline", input.model, {
      model: getLanguageModel(input.model, input.providerConfig),
      system: input.systemPrompt,
      prompt,
      maxOutputTokens: AGENT_OUTPUT_LIMITS.answer,
      tools: specAgentTools,
      activeTools,
      stopWhen: stepCountIs(MAX_AGENT_STEPS),
      experimental_onToolCallFinish: (event) => {
        if (!event.toolCall) {
          return;
        }

        toolCalls.set(event.toolCall.toolCallId, {
          toolCallId: event.toolCall.toolCallId,
          toolName: event.toolCall.toolName,
          stepNumber: event.stepNumber ?? null,
          input: event.toolCall.input,
          output: event.success ? event.output : null,
          latencyMs: Math.round(event.durationMs),
          ...(event.success
            ? toolOutcome(event.output)
            : { success: false, error: formatUnknownError(event.error) }),
        });
      },
    });

    if (!result.text.trim()) throw new Error("Empty baseline response.");
    const finishedAt = new Date();
    const usage = normalizeUsage({
      inputTokens: modelCalls[0].inputTokens,
      outputTokens: modelCalls[0].outputTokens,
      fallbackInputText: `${input.systemPrompt}\n${prompt}`,
      fallbackOutputText: result.text,
    });
    const context = promptState.context;
    const turnTrace: AgentTurnTrace = {
      turnNumber: context.turnNumber,
      userPrompt: currentUserPrompt,
      assistantResponse: result.text,
      status: "succeeded",
      modelCalls,
      latencyMs: finishedAt.getTime() - startedAt.getTime(),
      toolCallCount: toolCalls.size,
      toolErrorCount: [...toolCalls.values()].filter((call) => !call.success).length,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      estimatedCostUsd: estimateCostUsd(input.model, usage),
      draftAccepted: null,
      verifierDecision: null,
      confidenceScore: null,
      context,
    };

    return {
      status: "succeeded",
      benchmarkTaskId: input.benchmarkTaskId ?? null,
      model: input.model,
      systemPrompt: input.systemPrompt,
      userPrompt: currentUserPrompt,
      conversation,
      outputText: result.text,
      error: null,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      latencyMs: finishedAt.getTime() - startedAt.getTime(),
      toolCalls: [...toolCalls.values()],
      context,
      turnTrace,
      turnTraces: [turnTrace],
      metrics: {
        // These metrics directly map to the product surface:
        // latency for responsiveness, tool counts/errors for reliability,
        // and token/cost estimates for benchmark efficiency comparisons.
        toolCallCount: toolCalls.size,
        toolErrorCount: [...toolCalls.values()].filter((call) => !call.success)
          .length,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.totalTokens,
        estimatedCostUsd: estimateCostUsd(input.model, usage),
      },
    };
  } catch (error) {
    const finishedAt = new Date();
    const usage = normalizeUsage({
      inputTokens: modelCalls[0]?.inputTokens,
      outputTokens: modelCalls[0]?.outputTokens,
      fallbackInputText: `${input.systemPrompt}\n${prompt}`,
      fallbackOutputText: "",
    });
    const context = promptState.context;
    const turnTrace: AgentTurnTrace = {
      turnNumber: context.turnNumber,
      userPrompt: currentUserPrompt,
      assistantResponse: "",
      status: "failed",
      modelCalls,
      latencyMs: finishedAt.getTime() - startedAt.getTime(),
      toolCallCount: toolCalls.size,
      toolErrorCount: [...toolCalls.values()].filter((call) => !call.success).length,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      estimatedCostUsd: estimateCostUsd(input.model, usage),
      draftAccepted: null,
      verifierDecision: null,
      confidenceScore: null,
      context,
    };

    return {
      status: "failed",
      benchmarkTaskId: input.benchmarkTaskId ?? null,
      model: input.model,
      systemPrompt: input.systemPrompt,
      userPrompt: currentUserPrompt,
      conversation,
      outputText: "",
      error: formatUnknownError(error),
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      latencyMs: finishedAt.getTime() - startedAt.getTime(),
      toolCalls: [...toolCalls.values()],
      context,
      turnTrace,
      turnTraces: [turnTrace],
      metrics: {
        toolCallCount: toolCalls.size,
        toolErrorCount: [...toolCalls.values()].filter((call) => !call.success)
          .length,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.totalTokens,
        estimatedCostUsd: estimateCostUsd(input.model, usage),
      },
    };
  }
}

function isEnabledToolName(value: string): value is EnabledToolName {
  return value in specAgentTools;
}

function normalizeUsage({
  inputTokens,
  outputTokens,
  fallbackInputText = "",
  fallbackOutputText = "",
}: {
  inputTokens?: number | null;
  outputTokens?: number | null;
  fallbackInputText?: string;
  fallbackOutputText?: string;
}) {
  const normalizedInputTokens =
    inputTokens ?? estimateTokensFromText(fallbackInputText);
  const normalizedOutputTokens =
    outputTokens ?? estimateTokensFromText(fallbackOutputText);

  return {
    inputTokens: normalizedInputTokens,
    outputTokens: normalizedOutputTokens,
    totalTokens: normalizedInputTokens + normalizedOutputTokens,
  };
}

function estimateTokensFromText(text: string) {
  const normalized = text.trim();

  if (!normalized) {
    return 0;
  }

  return Math.ceil(normalized.length / 4);
}

function estimateCostUsd(
  model: string,
  usage: { inputTokens: number; outputTokens: number },
) {
  const pricing = MODEL_PRICING_USD_PER_1M_TOKENS[model] ?? DEFAULT_MODEL_PRICING;
  const inputCost = (usage.inputTokens / 1_000_000) * pricing.input;
  const outputCost = (usage.outputTokens / 1_000_000) * pricing.output;

  return roundCurrency(inputCost + outputCost);
}

function roundCurrency(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function formatUnknownError(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown agent runtime error.";
  }
}
