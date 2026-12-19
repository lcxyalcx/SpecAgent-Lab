export type ConversationRole = "user" | "assistant";

export type ConversationMessage = {
  role: ConversationRole;
  content: string;
};

export type RuntimeContextStrategy = "full_history" | "working_memory";

export type RuntimeContextSnapshot = {
  strategy: RuntimeContextStrategy;
  turnNumber: number;
  promptChars: number;
  fullHistoryChars: number;
  recentContextChars: number;
  workingMemoryChars: number;
  compressionRatio: number | null;
  notes: string[];
  workingMemory: string | null;
};

/** One SDK generation, including all of its tool steps. Unknown counts stay null. */
export type ModelCallTrace = {
  role: "baseline" | "small_direct" | "large_direct" | "large_fallback" | "draft" | "verifier" | "rewrite" | "judge";
  requestedModel: string;
  responseModel: string | null;
  /** Known counts can be partial when usageMissing is true. */
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  latencyMs: number;
  /** SDK completion, independent of subsequent grading and business rules. */
  success: boolean;
  truncated?: boolean;
  usageMissing: boolean;
  /** Completed responses, excluding any failed request without a response. */
  stepCount: number;
};

export type AgentTurnTrace = {
  routing?: { route: "small" | "large" | "review"; reason: string };
  qualityCheck?: {
    reasons: string[];
    /** For capability routing, the final verdict after at most one retry. */
    finalReasons?: string[];
    candidate: string;
    checkedMs: number;
    candidateMs: number;
    rescueMs: number;
    escalated: boolean;
  };
  turnNumber: number;
  userPrompt: string;
  assistantResponse: string;
  status: "succeeded" | "failed";
  latencyMs: number;
  toolCallCount: number;
  toolErrorCount: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number | null;
  draftAccepted: boolean | null;
  verifierDecision: string | null;
  verifierEscalated?: boolean;
  fallbacks?: string[];
  modelCalls?: ModelCallTrace[];
  confidenceScore: number | null;
  context: RuntimeContextSnapshot;
};

const DEFAULT_RECENT_MESSAGE_WINDOW = 2;
const DEFAULT_MEMORY_MAX_CHARS = 320;

export function normalizeConversation(input: {
  userPrompt: string;
  conversation?: ConversationMessage[];
}) {
  const trimmedUserPrompt = input.userPrompt.trim();
  const conversation = (input.conversation ?? [])
    .map((message) => ({
      role: message.role,
      content: message.content.trim(),
    }))
    .filter((message) => message.content.length > 0);

  if (conversation.length === 0) {
    return trimmedUserPrompt.length > 0
      ? [{ role: "user" as const, content: trimmedUserPrompt }]
      : [];
  }

  const lastMessage = conversation[conversation.length - 1];
  if (
    trimmedUserPrompt.length > 0 &&
    (lastMessage?.role !== "user" || lastMessage.content !== trimmedUserPrompt)
  ) {
    return [...conversation, { role: "user" as const, content: trimmedUserPrompt }];
  }

  return conversation;
}

export function getCurrentUserPrompt(
  conversation: ConversationMessage[],
  fallbackPrompt = "",
) {
  const latestUser = [...conversation]
    .reverse()
    .find((message) => message.role === "user");

  return latestUser?.content.trim() || fallbackPrompt.trim();
}

export function countUserTurns(conversation: ConversationMessage[]) {
  return conversation.filter((message) => message.role === "user").length;
}

export function formatConversationForModel(conversation: ConversationMessage[]) {
  return conversation
    .map((message, index) => {
      const label = message.role === "user" ? "User" : "Assistant";
      return `${label} ${index + 1}:\n${message.content.trim()}`;
    })
    .join("\n\n");
}

export function buildFullHistoryContextPrompt(
  conversation: ConversationMessage[],
): {
  prompt: string;
  currentUserPrompt: string;
  context: RuntimeContextSnapshot;
} {
  const currentUserPrompt = getCurrentUserPrompt(conversation);
  const priorConversation = conversation.slice(0, -1);
  const fullHistoryChars = sumContentChars(priorConversation);
  const transcript = formatConversationForModel(priorConversation);
  const prompt = [
    transcript ? `Conversation so far:\n${transcript}` : "",
    `Current user turn:\n${currentUserPrompt}`,
    "Answer only the latest user turn while staying consistent with any earlier commitments that still apply.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    prompt,
    currentUserPrompt,
    context: {
      strategy: "full_history",
      turnNumber: Math.max(1, countUserTurns(conversation)),
      promptChars: prompt.length,
      fullHistoryChars,
      recentContextChars: fullHistoryChars,
      workingMemoryChars: 0,
      compressionRatio: fullHistoryChars > 0 ? 1 : null,
      notes: [
        fullHistoryChars > 0
          ? "Using the full prior transcript."
          : "No prior conversation history yet.",
      ],
      workingMemory: null,
    },
  };
}

export function buildWorkingMemoryContextPrompt(input: {
  conversation: ConversationMessage[];
  workingMemory?: string | null;
  recentMessageWindow?: number;
}): {
  prompt: string;
  currentUserPrompt: string;
  context: RuntimeContextSnapshot;
} {
  const currentUserPrompt = getCurrentUserPrompt(input.conversation);
  const priorConversation = input.conversation.slice(0, -1);
  const recentConversation = priorConversation.slice(
    -Math.max(1, input.recentMessageWindow ?? DEFAULT_RECENT_MESSAGE_WINDOW),
  );
  const normalizedWorkingMemory = truncateText(
    input.workingMemory?.trim() ?? "",
    DEFAULT_MEMORY_MAX_CHARS,
  );
  const recentContextText = formatConversationForModel(recentConversation);
  const fullHistoryChars = sumContentChars(priorConversation);
  const recentContextChars = sumContentChars(recentConversation);
  const workingMemoryChars = normalizedWorkingMemory.length;
  const compressedContextChars = workingMemoryChars + recentContextChars;
  const prompt = [
    normalizedWorkingMemory
      ? `Working memory from prior turns:\n${normalizedWorkingMemory}`
      : "",
    recentContextText ? `Most recent context:\n${recentContextText}` : "",
    `Current user turn:\n${currentUserPrompt}`,
    "Respond to the latest user turn. If the latest instruction changes an earlier assumption, explicitly update the plan instead of repeating the old one.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    prompt,
    currentUserPrompt,
    context: {
      strategy: "working_memory",
      turnNumber: Math.max(1, countUserTurns(input.conversation)),
      promptChars: prompt.length,
      fullHistoryChars,
      recentContextChars,
      workingMemoryChars,
      compressionRatio:
        fullHistoryChars > 0
          ? round3(compressedContextChars / fullHistoryChars)
          : null,
      notes: [
        normalizedWorkingMemory
          ? "Using compressed working memory plus the most recent context."
          : "No working memory yet; using only the most recent context.",
      ],
      workingMemory: normalizedWorkingMemory || null,
    },
  };
}

export function updateWorkingMemory(input: {
  previousWorkingMemory?: string | null;
  turnNumber: number;
  userPrompt: string;
  assistantResponse: string;
  toolNames?: string[];
  maxChars?: number;
}) {
  const previousLines = splitMemoryLines(input.previousWorkingMemory ?? "").slice(-3);
  const nextLines = [
    ...previousLines,
    `State: ${summarizeForMemory(input.assistantResponse, 120)}`,
    `Latest ask: ${summarizeForMemory(input.userPrompt, 72)}`,
    input.toolNames && input.toolNames.length > 0
      ? `Tools: ${[...new Set(input.toolNames)].join(", ")}`
      : null,
  ].filter((line): line is string => Boolean(line));

  return trimMemoryLines(nextLines, input.maxChars ?? DEFAULT_MEMORY_MAX_CHARS);
}

function splitMemoryLines(memory: string) {
  return memory
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function trimMemoryLines(lines: string[], maxChars: number) {
  const trimmed = [...lines];

  while (trimmed.join("\n").length > maxChars && trimmed.length > 3) {
    trimmed.shift();
  }

  return trimmed.join("\n");
}

function summarizeForMemory(text: string, maxChars: number) {
  const compact = text
    .replace(/\s+/g, " ")
    .replace(/\n+/g, " ")
    .trim();
  return truncateText(compact, maxChars);
}

function truncateText(text: string, maxChars: number) {
  if (text.length <= maxChars) {
    return text;
  }

  return `${text.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

function sumContentChars(conversation: ConversationMessage[]) {
  return conversation.reduce((sum, message) => sum + message.content.length, 0);
}

function round3(value: number) {
  return Math.round(value * 1000) / 1000;
}
