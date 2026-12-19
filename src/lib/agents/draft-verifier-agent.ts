import { toolOutcome } from "@/lib/agents/tool-outcome";
import { generateObject, stepCountIs } from "ai";
import { z } from "zod";

import {
  type EnabledToolName,
  type RunResult,
  type RunToolCallRecord,
} from "@/lib/agents/baseline-agent";
import {
  buildFullHistoryContextPrompt,
  buildWorkingMemoryContextPrompt,
  type ConversationMessage,
  countUserTurns,
  type AgentTurnTrace,
  type ModelCallTrace,
  normalizeConversation,
  updateWorkingMemory,
} from "@/lib/agents/conversation";
import { runLabSimDraftVerifierAgent } from "@/lib/agents/lab-sim";
import {
  AGENT_OUTPUT_LIMITS,
  measureAgentText,
  measureGeneration,
} from "@/lib/agents/model-meter";
import type { ApiProviderConfigInput } from "@/lib/ai/config";
import { getAiProvider, getLanguageModel } from "@/lib/ai/provider";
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
const WORKING_MEMORY_RECENT_WINDOW = 1;

const draftOutputSchema = z.object({
  draftAnswer: z.string().min(1),
  draftPlan: z.array(z.string().min(1)).min(1).max(4),
  expectedToolCalls: z.array(z.string().min(1)).max(4),
  confidenceScore: z.number().min(0).max(1),
});

const verifierReviewSchema = z.object({
  decision: z.enum(["accept", "revise", "reject"]),
  reason: z.string().min(1),
  confidenceScore: z.number().min(0).max(1),
});

const draftSchemaHint = `{"draftAnswer":"string","draftPlan":["string"],"expectedToolCalls":["string"],"confidenceScore":0.0}`;
const verifierSchemaHint = `{"decision":"accept|revise|reject","reason":"string","confidenceScore":0.0}`;

export type DraftVerifierAgentInput = {
  locale?: import("@/lib/locale").Locale;
  toolPolicy?: "required" | "advisory";
  requireReview?: boolean;
  systemPrompt: string;
  userPrompt: string;
  conversation?: ConversationMessage[];
  workingMemory?: string | null;
  draftModel: string;
  verifierModel: string;
  enabledTools: EnabledToolName[];
  benchmarkTaskId?: string;
  providerConfig?: ApiProviderConfigInput;
};

export type DraftVerifierRunResult = RunResult & {
  workflow: "speculative-style draft-verifier";
  draftModel: string;
  verifierModel: string;
  draft: {
    draftAnswer: string;
    draftPlan: string[];
    expectedToolCalls: string[];
    latencyMs: number;
  };
  verifier: {
    decision: "accept" | "revise" | "reject";
    reason: string;
    confidenceScore: number;
    latencyMs: number;
  };
  metrics: RunResult["metrics"] & {
    draftLatencyMs: number;
    verifierLatencyMs: number;
    totalLatencyMs: number;
    draftAccepted: boolean;
    draftAcceptanceRate: number;
    confidenceScore: number;
    verifierEscalated: boolean;
    contextCompressionRatio: number | null;
    workingMemoryChars: number;
  };
  workingMemory: string | null;
};

export async function runDraftVerifierAgent(
  input: DraftVerifierAgentInput,
): Promise<DraftVerifierRunResult> {
  if (getAiProvider(input.providerConfig) === "lab_sim") {
    return runLabSimDraftVerifierAgent(input);
  }

  const startedAt = new Date();
  const modelCalls: ModelCallTrace[] = [];
  const toolCalls = new Map<string, RunToolCallRecord>();
  const activeTools = input.enabledTools.filter(isEnabledToolName);
  const conversation = normalizeConversation({
    userPrompt: input.userPrompt,
    conversation: input.conversation,
  });
  const fullHistoryPrompt = buildFullHistoryContextPrompt(conversation);
  const draftPromptState = buildWorkingMemoryContextPrompt({
    conversation,
    workingMemory: input.workingMemory,
    recentMessageWindow: WORKING_MEMORY_RECENT_WINDOW,
  });
  const currentUserPrompt = draftPromptState.currentUserPrompt;

  let draftLatencyMs = 0;
  let verifierLatencyMs = 0;
  let draftAnswer = "";
  let draftPlan: string[] = [];
  let expectedToolCalls: string[] = [];
  let draftConfidenceScore = 0.5;
  let decision: "accept" | "revise" | "reject" = "reject";
  let reason = "Verifier did not complete.";
  let confidenceScore = 0;
  let finalAnswer = "";
  let verifierEscalated = false;
  const fallbacks: string[] = [];
  let nextWorkingMemory = input.workingMemory?.trim() ?? "";

  // Existing UI metrics may estimate missing tokens. Keep those estimates
  // separate from the provider-only counts in modelCalls.
  function summarizeUsage() {
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let estimatedCostUsd = 0;
    for (const call of modelCalls) {
      const draft = call.role === "draft";
      const prompt = draft
        ? draftPromptState.prompt
        : `${fullHistoryPrompt.prompt}\n${draftAnswer}`;
      const answer = draft ? draftAnswer : call.role === "verifier" ? reason : finalAnswer;
      const usage = normalizeUsage({
        inputTokens: call.inputTokens,
        outputTokens: call.outputTokens,
        fallbackInputText: call.success ? `${input.systemPrompt}\n${prompt}` : "",
        fallbackOutputText: call.success ? answer : "",
      });
      totalInputTokens += usage.inputTokens;
      totalOutputTokens += usage.outputTokens;
      estimatedCostUsd += estimateCostUsd(call.requestedModel, usage);
    }
    return { totalInputTokens, totalOutputTokens, estimatedCostUsd };
  }

  try {
    const draftStartedAt = Date.now();
    try {
      const draftResult = await generateStructuredObject({
        modelCalls,
        role: "draft",
        requestedModel: input.draftModel,
        model: getLanguageModel(input.draftModel, input.providerConfig),
        system: buildDraftSystemPrompt(input.systemPrompt),
        prompt: buildDraftPrompt(draftPromptState.prompt, activeTools, input.toolPolicy),
        maxOutputTokens: AGENT_OUTPUT_LIMITS.draft,
        schema: draftOutputSchema,
        schemaName: "draft_agent_result",
        schemaDescription:
          "Draft answer, short plan, and expected tool calls for a speculative-style draft-verifier workflow.",
        jsonShapeHint: draftSchemaHint,
      });

      if ("fallback" in draftResult) fallbacks.push("draft_json");
      draftAnswer = draftResult.object.draftAnswer;
      draftPlan = draftResult.object.draftPlan;
      expectedToolCalls = draftResult.object.expectedToolCalls;
      draftConfidenceScore = draftResult.object.confidenceScore;
    } catch {
      fallbacks.push("draft_text");
      const fallbackDraft = await measureAgentText(modelCalls, "draft", input.draftModel, {
        model: getLanguageModel(input.draftModel, input.providerConfig),
        system: [
          input.systemPrompt,
          "Return only the user-facing answer. Do not output JSON, markdown fences, or meta commentary.",
        ].join("\n\n"),
        prompt: draftPromptState.prompt,
        maxOutputTokens: AGENT_OUTPUT_LIMITS.draft,
      });

      draftAnswer = fallbackDraft.text.trim();
      draftPlan = [
        "Provide a concise user-ready draft, then let the verifier decide whether to ship or rewrite it.",
      ];
      expectedToolCalls = [];
      draftConfidenceScore = 0.5;
    }

    if (!draftAnswer.trim()) throw new Error("Empty draft response.");
    draftLatencyMs = Date.now() - draftStartedAt;

    if (
      !input.requireReview && shouldSkipVerifier({
        confidenceScore: draftConfidenceScore,
        draftAnswer,
        expectedToolCalls,
        turnNumber: countUserTurns(conversation),
      })
    ) {
      decision = "accept";
      reason =
        "Draft stage high-confidence fast path accepted the answer without running the verifier.";
      confidenceScore = draftConfidenceScore;
      finalAnswer = draftAnswer;
      nextWorkingMemory = updateWorkingMemory({
        previousWorkingMemory: input.workingMemory,
        turnNumber: draftPromptState.context.turnNumber,
        userPrompt: currentUserPrompt,
        assistantResponse: finalAnswer,
      });

      const finishedAt = new Date();
      const totalLatencyMs = finishedAt.getTime() - startedAt.getTime();
      const context = draftPromptState.context;
      const { totalInputTokens, totalOutputTokens, estimatedCostUsd } = summarizeUsage();
      const turnTrace: AgentTurnTrace = {
        modelCalls,
        turnNumber: context.turnNumber,
        userPrompt: currentUserPrompt,
        assistantResponse: finalAnswer,
        status: "succeeded",
        latencyMs: totalLatencyMs,
        toolCallCount: toolCalls.size,
        toolErrorCount: [...toolCalls.values()].filter((call) => !call.success).length,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        totalTokens: totalInputTokens + totalOutputTokens,
        estimatedCostUsd: roundCurrency(estimatedCostUsd),
        draftAccepted: true,
        verifierDecision: decision,
        verifierEscalated,
        fallbacks,
        confidenceScore,
        context: {
          ...context,
          workingMemory: nextWorkingMemory || null,
        },
      };

      return {
        status: "succeeded",
        workflow: "speculative-style draft-verifier",
        benchmarkTaskId: input.benchmarkTaskId ?? null,
        model: `${input.draftModel} -> ${input.verifierModel}`,
        draftModel: input.draftModel,
        verifierModel: input.verifierModel,
        systemPrompt: input.systemPrompt,
        userPrompt: currentUserPrompt,
        conversation,
        outputText: finalAnswer,
        error: null,
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
      latencyMs: totalLatencyMs,
      toolCalls: [...toolCalls.values()],
      context: {
        ...context,
        workingMemory: nextWorkingMemory || null,
      },
      turnTrace,
      turnTraces: [turnTrace],
      draft: {
          draftAnswer,
          draftPlan,
          expectedToolCalls,
          latencyMs: draftLatencyMs,
        },
        verifier: {
          decision,
          reason,
          confidenceScore,
          latencyMs: 0,
        },
        metrics: {
          toolCallCount: toolCalls.size,
          toolErrorCount: [...toolCalls.values()].filter((call) => !call.success)
            .length,
          inputTokens: totalInputTokens,
          outputTokens: totalOutputTokens,
          totalTokens: totalInputTokens + totalOutputTokens,
          estimatedCostUsd: roundCurrency(estimatedCostUsd),
          draftLatencyMs,
          verifierLatencyMs: 0,
          totalLatencyMs,
          draftAccepted: true,
          draftAcceptanceRate: 1,
          confidenceScore,
          verifierEscalated: false,
          contextCompressionRatio: context.compressionRatio,
          workingMemoryChars: nextWorkingMemory.length,
        },
        workingMemory: nextWorkingMemory || null,
      };
    }

    const verifierStartedAt = Date.now();
    verifierEscalated = true;
    if (expectedToolCalls.length > 0 && activeTools.length > 0) {
      // The draft and the review have no tool access. A planned tool call
      // needs the tool-enabled generation even for a high-confidence draft.
      decision = "revise";
      reason = input.toolPolicy === "advisory"
        ? "The tool suggestions and draft are unverified. Check the latest request against the actual conversation. Decide independently if any tool would supply missing evidence. Discard unsupported claims."
        : "The draft requires tool results. Use the relevant enabled tools before answering.";
    } else {
      try {
        const verifierReview = await generateStructuredObject({
          modelCalls,
          role: "verifier",
          requestedModel: input.verifierModel,
          model: getLanguageModel(input.verifierModel, input.providerConfig),
          system: buildVerifierSystemPrompt(input.systemPrompt),
          prompt: buildVerifierReviewPrompt({
            userPrompt: fullHistoryPrompt.prompt,
            draftAnswer,
            draftPlan,
            expectedToolCalls,
          }),
          maxOutputTokens: AGENT_OUTPUT_LIMITS.review,
          schema: verifierReviewSchema,
          schemaName: "verifier_review_result",
          schemaDescription:
            "Verifier decision for a speculative-style draft-verifier workflow. This is not token-level speculative decoding.",
          jsonShapeHint: verifierSchemaHint,
        });

        if ("fallback" in verifierReview) fallbacks.push("review_json");
        decision = verifierReview.object.decision;
        reason = verifierReview.object.reason;
        confidenceScore = verifierReview.object.confidenceScore;
      } catch {
        fallbacks.push("review_rewrite");
        decision = "revise";
        reason =
          "Verifier could not return a structured review, so the workflow fell back to a full rewrite.";
        confidenceScore = 0.25;
      }
    }

    if (decision === "accept") {
      finalAnswer = draftAnswer;
      verifierLatencyMs = Date.now() - verifierStartedAt;
      nextWorkingMemory = updateWorkingMemory({
        previousWorkingMemory: input.workingMemory,
        turnNumber: draftPromptState.context.turnNumber,
        userPrompt: currentUserPrompt,
        assistantResponse: finalAnswer,
      });
    } else {
      const revisionResult = await measureAgentText(modelCalls, "rewrite", input.verifierModel, {
        model: getLanguageModel(input.verifierModel, input.providerConfig),
        system: buildVerifierSystemPrompt(input.systemPrompt),
        prompt: buildVerifierRevisionPrompt({
          userPrompt: fullHistoryPrompt.prompt,
          draftAnswer,
          draftPlan,
          expectedToolCalls,
          decision,
          reason,
        }),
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

      verifierLatencyMs = Date.now() - verifierStartedAt;
      finalAnswer = revisionResult.text;
      if (!finalAnswer.trim()) throw new Error("Empty verifier response.");

      nextWorkingMemory = updateWorkingMemory({
        previousWorkingMemory: input.workingMemory,
        turnNumber: draftPromptState.context.turnNumber,
        userPrompt: currentUserPrompt,
        assistantResponse: finalAnswer,
        toolNames: [...toolCalls.values()].map((call) => call.toolName),
      });
    }

    const finishedAt = new Date();
    const totalLatencyMs = finishedAt.getTime() - startedAt.getTime();
    const context = {
      ...draftPromptState.context,
      workingMemory: nextWorkingMemory || null,
    };
    const { totalInputTokens, totalOutputTokens, estimatedCostUsd } = summarizeUsage();
    const turnTrace: AgentTurnTrace = {
      modelCalls,
      turnNumber: context.turnNumber,
      userPrompt: currentUserPrompt,
      assistantResponse: finalAnswer,
      status: "succeeded",
      latencyMs: totalLatencyMs,
      toolCallCount: toolCalls.size,
      toolErrorCount: [...toolCalls.values()].filter((call) => !call.success).length,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      estimatedCostUsd: roundCurrency(estimatedCostUsd),
      draftAccepted: decision === "accept",
      verifierDecision: decision,
      verifierEscalated,
      fallbacks,
      confidenceScore,
      context,
    };

    return {
      status: "succeeded",
      workflow: "speculative-style draft-verifier",
      benchmarkTaskId: input.benchmarkTaskId ?? null,
      model: `${input.draftModel} -> ${input.verifierModel}`,
      draftModel: input.draftModel,
      verifierModel: input.verifierModel,
      systemPrompt: input.systemPrompt,
      userPrompt: currentUserPrompt,
      conversation,
      outputText: finalAnswer,
      error: null,
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      latencyMs: totalLatencyMs,
      toolCalls: [...toolCalls.values()],
      context,
      turnTrace,
      turnTraces: [turnTrace],
      draft: {
        draftAnswer,
        draftPlan,
        expectedToolCalls,
        latencyMs: draftLatencyMs,
      },
      verifier: {
        decision,
        reason,
        confidenceScore,
        latencyMs: verifierLatencyMs,
      },
      metrics: {
        // This captures the product question behind the speculative-style workflow:
        // can a cheap draft be accepted often enough to lower latency or cost
        // without increasing tool failures or reducing answer quality?
        toolCallCount: toolCalls.size,
        toolErrorCount: [...toolCalls.values()].filter((call) => !call.success)
          .length,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        totalTokens: totalInputTokens + totalOutputTokens,
        estimatedCostUsd: roundCurrency(estimatedCostUsd),
        draftLatencyMs,
        verifierLatencyMs,
        totalLatencyMs,
        draftAccepted: decision === "accept",
        draftAcceptanceRate: decision === "accept" ? 1 : 0,
        confidenceScore,
        verifierEscalated,
        contextCompressionRatio: context.compressionRatio,
        workingMemoryChars: nextWorkingMemory.length,
      },
      workingMemory: nextWorkingMemory || null,
    };
  } catch (error) {
    const finishedAt = new Date();
    const totalLatencyMs = finishedAt.getTime() - startedAt.getTime();
    if (verifierEscalated) verifierLatencyMs = totalLatencyMs - draftLatencyMs;
    else draftLatencyMs = totalLatencyMs;
    const context = {
      ...draftPromptState.context,
      workingMemory: input.workingMemory?.trim() || null,
    };
    const { totalInputTokens, totalOutputTokens, estimatedCostUsd } = summarizeUsage();
    const turnTrace: AgentTurnTrace = {
      modelCalls,
      turnNumber: context.turnNumber,
      userPrompt: currentUserPrompt,
      assistantResponse: finalAnswer,
      status: "failed",
      latencyMs: totalLatencyMs,
      toolCallCount: toolCalls.size,
      toolErrorCount: [...toolCalls.values()].filter((call) => !call.success).length,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalInputTokens + totalOutputTokens,
      estimatedCostUsd: roundCurrency(estimatedCostUsd),
      draftAccepted: false,
      verifierDecision: decision,
      verifierEscalated,
      fallbacks,
      confidenceScore,
      context,
    };

    return {
      status: "failed",
      workflow: "speculative-style draft-verifier",
      benchmarkTaskId: input.benchmarkTaskId ?? null,
      model: `${input.draftModel} -> ${input.verifierModel}`,
      draftModel: input.draftModel,
      verifierModel: input.verifierModel,
      systemPrompt: input.systemPrompt,
      userPrompt: currentUserPrompt,
      conversation,
      outputText: finalAnswer,
      error: formatUnknownError(error),
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      latencyMs: totalLatencyMs,
      toolCalls: [...toolCalls.values()],
      context,
      turnTrace,
      turnTraces: [turnTrace],
      draft: {
        draftAnswer,
        draftPlan,
        expectedToolCalls,
        latencyMs: draftLatencyMs,
      },
      verifier: {
        decision,
        reason,
        confidenceScore,
        latencyMs: verifierLatencyMs,
      },
      metrics: {
        toolCallCount: toolCalls.size,
        toolErrorCount: [...toolCalls.values()].filter((call) => !call.success)
          .length,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        totalTokens: totalInputTokens + totalOutputTokens,
        estimatedCostUsd: roundCurrency(estimatedCostUsd),
        draftLatencyMs,
        verifierLatencyMs,
        totalLatencyMs,
        draftAccepted: false,
        draftAcceptanceRate: 0,
        confidenceScore,
        verifierEscalated,
        contextCompressionRatio: context.compressionRatio,
        workingMemoryChars: context.workingMemory?.length ?? 0,
      },
      workingMemory: context.workingMemory,
    };
  }
}

function buildDraftSystemPrompt(systemPrompt: string) {
  return [
    systemPrompt,
    "You are the fast draft stage in a speculative-style draft-verifier workflow.",
    "This is not token-level speculative decoding.",
    "Generate a concise draft answer, a short plan, and expected tool calls that a stronger verifier can audit.",
  ].join("\n\n");
}

async function generateStructuredObject<TOutput>({
  modelCalls,
  role,
  requestedModel,
  model,
  system,
  prompt,
  maxOutputTokens,
  schema,
  schemaName,
  schemaDescription,
  jsonShapeHint,
}: {
  modelCalls: ModelCallTrace[];
  role: "draft" | "verifier";
  requestedModel: string;
  model: ReturnType<typeof getLanguageModel>;
  system: string;
  prompt: string;
  maxOutputTokens: number;
  schema: z.ZodType<TOutput>;
  schemaName: string;
  schemaDescription: string;
  jsonShapeHint: string;
}) {
  const jsonSystem = [
    system,
    "Return only valid JSON with no markdown, code fences, or extra narration.",
    `JSON shape: ${jsonShapeHint}`,
  ].join("\n\n");
  try {
    return await measureGeneration(modelCalls, role, requestedModel, () =>
      generateObject({
        model,
        system: jsonSystem,
        prompt,
        maxRetries: 0,
        maxOutputTokens,
        schema,
        schemaName,
        schemaDescription,
      }),
    );
  } catch {
    const fallback = await measureAgentText(modelCalls, role, requestedModel, {
      model,
      system: jsonSystem,
      prompt,
      maxOutputTokens,
    });

    const parsed = schema.safeParse(extractJsonObject(fallback.text));
    if (!parsed.success) {
      throw new Error("No object generated: could not parse the response.");
    }

    return {
      fallback: true,
      object: parsed.data,
    };
  }
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");

  if (start === -1 || end === -1 || end < start) {
    throw new Error("No JSON object found in model response.");
  }

  return JSON.parse(candidate.slice(start, end + 1));
}

function buildDraftPrompt(userPrompt: string, activeTools: EnabledToolName[], policy: DraftVerifierAgentInput["toolPolicy"]) {
  return [
    userPrompt,
    policy === "advisory"
      ? `Optional tools: ${activeTools.join(", ") || "none"}. Give a concise answer covering key constraints. Put one concrete action in draftPlan. Default expectedToolCalls to []. Only request a tool when the answer requires a calculation or external information absent from the conversation. Never copy the list of tools.`
      : `Enabled tools: ${activeTools.join(", ") || "none"}\n\nGive a concise answer covering all key constraints. Use a one-item draftPlan. List needed tool names in expectedToolCalls or use [] if none.`,
    "Prefer a strong answer that can be accepted as-is when the request is low risk and does not require tools.",
    "Return confidenceScore from 0 to 1 for how safe it is to ship the draft without a second pass.",
  ].join("\n\n");
}

function buildVerifierSystemPrompt(systemPrompt: string) {
  return [
    systemPrompt,
    "You are the verifier stage in a speculative-style draft-verifier workflow.",
    "This workflow is inspired by speculative decoding at the product level, not true token-level speculative decoding.",
    "Your job is to preserve answer quality while improving latency and cost when the draft is strong enough.",
  ].join("\n\n");
}

function buildVerifierReviewPrompt(input: {
  userPrompt: string;
  draftAnswer: string;
  draftPlan: string[];
  expectedToolCalls: string[];
}) {
  return [
    input.userPrompt,
    `Draft answer: ${input.draftAnswer}`,
    `Draft plan: ${input.draftPlan.join(" | ")}`,
    `Expected tool calls: ${input.expectedToolCalls.join(", ") || "none"}`,
    "Choose one decision (accept, revise, reject). Keep the reason under 12 words.",
    "Accept if the draft is already strong enough to ship as the final answer. Do not require perfection.",
    "Revise if the draft is useful but needs correction or tool-backed completion.",
    "Reject if the draft is materially flawed and should not shape the final answer.",
    "Bias toward accept when the draft is correct, concrete, and the missing upside from further work is small.",
  ].join("\n\n");
}

function buildVerifierRevisionPrompt(input: {
  userPrompt: string;
  draftAnswer: string;
  draftPlan: string[];
  expectedToolCalls: string[];
  decision: "accept" | "revise" | "reject";
  reason: string;
}) {
  return [
    input.userPrompt,
    `Draft answer: ${input.draftAnswer}`,
    `Draft plan: ${input.draftPlan.join(" | ")}`,
    `Expected tool calls from draft: ${input.expectedToolCalls.join(", ") || "none"}`,
    `Verifier decision: ${input.decision}`,
    `Verifier reason: ${input.reason}`,
    "Produce the final user-facing answer.",
    "Use tools only if they improve correctness or completeness.",
    "Do not mention internal draft or verifier stages in the final answer.",
  ].join("\n\n");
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
    return "Unknown draft-verifier runtime error.";
  }
}

function shouldSkipVerifier(input: {
  confidenceScore: number;
  draftAnswer: string;
  expectedToolCalls: string[];
  turnNumber: number;
}) {
  return (
    input.confidenceScore >= 0.88 &&
    input.expectedToolCalls.length === 0 &&
    input.draftAnswer.trim().length >= 120 &&
    input.turnNumber >= 2
  );
}
