import { translate, type Locale } from "@/lib/locale";
import { zhBlueprints, zhRecommendation } from "./lab-sim-zh";
import { benchmarkTaskLibrary } from "@/lib/benchmark/tasks";
import {
  buildFullHistoryContextPrompt,
  buildWorkingMemoryContextPrompt,
  type AgentTurnTrace,
  type ConversationMessage,
  normalizeConversation,
  type RuntimeContextSnapshot,
  updateWorkingMemory,
} from "@/lib/agents/conversation";
import { getCalendarAvailability } from "@/lib/tools/calendar";
import { evaluateExpression } from "@/lib/tools/calculator";
import { queryProductCatalog, type ProductCategory } from "@/lib/tools/product-db";
import { searchMockCorpus } from "@/lib/tools/mock-search";

export type LabSimEnabledToolName = "calculator" | "mockSearch" | "productDb" | "calendar";

export type LabSimRunToolCallRecord = {
  toolCallId: string;
  toolName: string;
  stepNumber: number | null;
  input: unknown;
  output: unknown | null;
  success: boolean;
  latencyMs: number;
  error: string | null;
};

export type LabSimRunResult = {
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
  toolCalls: LabSimRunToolCallRecord[];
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

export type LabSimDraftVerifierRunResult = LabSimRunResult & {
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
  metrics: LabSimRunResult["metrics"] & {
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

export type LabSimScenario =
  | "travel"
  | "support"
  | "prd"
  | "analysis"
  | "coding"
  | "meeting"
  | "product"
  | "budget"
  | "decision"
  | "correction"
  | "generic";

type LabSimToolResult = {
  toolName: LabSimEnabledToolName;
  record: LabSimRunToolCallRecord;
};

type BaselineInput = {
  locale?: Locale;
  systemPrompt: string;
  userPrompt: string;
  conversation?: ConversationMessage[];
  model: string;
  enabledTools: LabSimEnabledToolName[];
  benchmarkTaskId?: string;
};

type DraftVerifierInput = {
  locale?: Locale;
  systemPrompt: string;
  userPrompt: string;
  conversation?: ConversationMessage[];
  workingMemory?: string | null;
  draftModel: string;
  verifierModel: string;
  enabledTools: LabSimEnabledToolName[];
  benchmarkTaskId?: string;
};

const LOCAL_MODEL_PRICING: Record<string, { input: number; output: number }> = {
  "specagent/lab-sim-fast": { input: 0.03, output: 0.05 },
  "specagent/lab-sim-balanced": { input: 0.06, output: 0.1 },
  "specagent/lab-sim-auditor": { input: 0.04, output: 0.06 },
};
const WORKING_MEMORY_RECENT_WINDOW = 1;

export type ScenarioBlueprint = {
  headline: string;
  priorityA: string;
  priorityB: string;
  steps: string[];
  tradeoffs: string[];
  nextStep: string;
};
const scenarioBlueprints: Record<LabSimScenario, ScenarioBlueprint> = {
  travel: {
    headline: "Plan around the arrival time and hotel location.",
    priorityA: "transport and lodging",
    priorityB: "extra stops",
    steps: [
      "Set aside time for check-in and departure.",
      "Work out the cost and walking time for each day.",
      "Leave an afternoon free for delays or bad weather.",
    ],
    tradeoffs: [
      "Drop a detour if it cuts into rest time.",
      "Staying longer in one city usually saves a transfer.",
    ],
    nextStep: "Confirm the arrival time and any nonrefundable reservations.",
  },
  support: {
    headline: "Check the order history before promising a refund.",
    priorityA: "order history and policy",
    priorityB: "compensation",
    steps: [
      "Confirm the order status and the reason for the delay.",
      "Identify what the agent can approve and what needs escalation.",
      "Send the customer a clear answer with a follow-up date.",
    ],
    tradeoffs: [
      "A quick resolution still needs to fit the refund policy.",
      "Ask for missing records once and keep them on the ticket.",
    ],
    nextStep: "Verify the shipment and payment records.",
  },
  prd: {
    headline: "Start with one user and one complete workflow.",
    priorityA: "the target user and goal",
    priorityB: "optional features",
    steps: [
      "Describe the user’s goal, the trigger and the intended outcome.",
      "List data dependencies and unresolved assumptions.",
      "Agree on a small first release with a measurable outcome.",
    ],
    tradeoffs: [
      "Adding a feature can change the acceptance criteria.",
      "Leave open questions visible until someone confirms them.",
    ],
    nextStep: "Walk through two real examples with the product owner.",
  },
  analysis: {
    headline: "Check how the metric was measured before attributing the change.",
    priorityA: "comparable cohorts",
    priorityB: "a causal explanation",
    steps: [
      "Split the data by time period and acquisition source.",
      "Check for tracking changes and shifts in the denominator.",
      "Rank the remaining explanations by the evidence for each.",
    ],
    tradeoffs: [
      "A sudden change may coincide with several releases.",
      "Use a comparison group to separate a release effect from the trend.",
    ],
    nextStep: "Get the same breakdown for the previous period.",
  },
  coding: {
    headline: "Reproduce the failure under the same conditions.",
    priorityA: "logs and reproduction steps",
    priorityB: "a patch",
    steps: [
      "Record retry, cache and persistence behavior.",
      "Test one possible cause at a time.",
      "Pair the smallest fix with a regression test.",
    ],
    tradeoffs: [
      "A missing trace can make a timing issue hard to reproduce.",
      "For asynchronous work, verify ordering and idempotency.",
    ],
    nextStep: "Share a minimal example and the relevant logs.",
  },
  meeting: {
    headline: "Separate decisions from open questions.",
    priorityA: "decisions and owners",
    priorityB: "background details",
    steps: [
      "Record decisions, owners and due dates.",
      "Keep disagreements visible until they are resolved.",
      "Write a short follow-up list that can be shared.",
    ],
    tradeoffs: [
      "Include background only when it changes an action.",
      "Flag missing owners explicitly.",
    ],
    nextStep: "Confirm the disputed items with their owners.",
  },
  product: {
    headline: "Start with the features the buyer cannot do without.",
    priorityA: "the intended use",
    priorityB: "optional upgrades",
    steps: [
      "Separate essential features from preferences.",
      "Compare the strongest option with an alternative.",
      "Recheck both against the current price limit.",
    ],
    tradeoffs: [
      "A higher specification may not help with the buyer’s main task.",
      "Keep the core features when cutting costs.",
    ],
    nextStep: "Confirm the top requirement and the most flexible preference.",
  },
  budget: {
    headline: "Separate fixed commitments from flexible spending.",
    priorityA: "fixed costs",
    priorityB: "across-the-board cuts",
    steps: [
      "List fixed costs first.",
      "Rank flexible costs by their effect on the goal.",
      "Show what each cut saves and what it changes.",
    ],
    tradeoffs: [
      "Some commitments cannot be reduced this quarter.",
      "Protect work that would be expensive to restart.",
    ],
    nextStep: "Confirm staffing, fixed costs and the savings target.",
  },
  decision: {
    headline: "Compare the options against the same requirements.",
    priorityA: "competing priorities",
    priorityB: "a single metric",
    steps: [
      "List cost, timing and migration risk.",
      "Remove options that miss a hard requirement.",
      "Identify what remains uncertain about each option.",
    ],
    tradeoffs: [
      "The fastest option may cost more to maintain.",
      "New requirements can change the ranking.",
    ],
    nextStep: "Confirm the nonnegotiable constraint.",
  },
  correction: {
    headline: "Use the corrected requirement in the next step.",
    priorityA: "the revised goal",
    priorityB: "the previous assumption",
    steps: [
      "Identify the mistaken assumption.",
      "Discard conflicting requirements.",
      "Redo the affected part of the work.",
    ],
    tradeoffs: [
      "Keep the parts of the plan that are still valid.",
      "Explain which decision changed and why.",
    ],
    nextStep: "Check the updated plan against the correction.",
  },
  generic: {
    headline: "Define the outcome before choosing a plan.",
    priorityA: "the main goal",
    priorityB: "secondary preferences",
    steps: [
      "Restate the required result.",
      "Identify the next action and its owner.",
      "Check which conditions would change the plan.",
    ],
    tradeoffs: [
      "A decision is easier to review when the assumptions are explicit.",
      "Flag missing information that could change the outcome.",
    ],
    nextStep: "Confirm the most important constraint.",
  },
};

const benchmarkTaskMap = new Map(
  benchmarkTaskLibrary.map(
    ({ id, category, difficulty }) => [id, { id, category, difficulty }] as const,
  ),
);

export async function runLabSimBaselineAgent(input: BaselineInput): Promise<LabSimRunResult> {
  const startedAt = new Date();
  const conversation = normalizeConversation({
    userPrompt: input.userPrompt,
    conversation: input.conversation,
  });
  const promptState = buildFullHistoryContextPrompt(conversation);
  const task = input.benchmarkTaskId ? (benchmarkTaskMap.get(input.benchmarkTaskId) ?? null) : null;
  const scenario = inferScenario(task?.category, promptState.currentUserPrompt);
  const plannedTools = buildToolPlan({
    scenario,
    conversation,
    userPrompt: promptState.currentUserPrompt,
    enabledTools: input.enabledTools,
  });
  const toolResults = await runPlannedTools(plannedTools, input.locale);
  const outputText = buildAnswer({
    locale: input.locale,
    scenario,
    conversation,
    userPrompt: promptState.currentUserPrompt,
    toolResults,
    detailLevel: input.model.includes("fast") ? "draft" : "balanced",
  });
  const usage = estimateUsage(input.systemPrompt, promptState.prompt, outputText);
  const latencyMs =
    computeGenerationLatency({
      model: input.model,
      promptLength: promptState.prompt.length,
      answerLength: outputText.length,
    }) + sumToolLatency(toolResults);
  const finishedAt = new Date(startedAt.getTime() + latencyMs);
  const context = promptState.context;
  const turnTrace: AgentTurnTrace = {
    turnNumber: context.turnNumber,
    userPrompt: promptState.currentUserPrompt,
    assistantResponse: outputText,
    status: "succeeded",
    latencyMs,
    toolCallCount: toolResults.length,
    toolErrorCount: toolResults.filter((result) => !result.record.success).length,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
    estimatedCostUsd: estimateLocalCost(input.model, usage),
    draftAccepted: null,
    verifierDecision: null,
    confidenceScore: null,
    context,
  };

  return {
    status: "succeeded",
    benchmarkTaskId: task?.id ?? null,
    model: input.model,
    systemPrompt: input.systemPrompt,
    userPrompt: promptState.currentUserPrompt,
    conversation,
    outputText,
    error: null,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    latencyMs,
    toolCalls: toolResults.map((result) => result.record),
    context,
    turnTrace,
    turnTraces: [turnTrace],
    metrics: {
      toolCallCount: toolResults.length,
      toolErrorCount: toolResults.filter((result) => !result.record.success).length,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      estimatedCostUsd: estimateLocalCost(input.model, usage),
    },
  };
}

export async function runLabSimDraftVerifierAgent(
  input: DraftVerifierInput,
): Promise<LabSimDraftVerifierRunResult> {
  const startedAt = new Date();
  const conversation = normalizeConversation({
    userPrompt: input.userPrompt,
    conversation: input.conversation,
  });
  const draftPromptState = buildWorkingMemoryContextPrompt({
    conversation,
    workingMemory: input.workingMemory,
    recentMessageWindow: WORKING_MEMORY_RECENT_WINDOW,
  });
  const fullHistoryPrompt = buildFullHistoryContextPrompt(conversation);
  const task = input.benchmarkTaskId ? (benchmarkTaskMap.get(input.benchmarkTaskId) ?? null) : null;
  const scenario = inferScenario(task?.category, draftPromptState.currentUserPrompt);
  const plannedTools = buildToolPlan({
    scenario,
    conversation,
    userPrompt: draftPromptState.currentUserPrompt,
    enabledTools: input.enabledTools,
  });
  const tr = translate(input.locale ?? "en");
  const draftPlan = buildDraftPlan(scenario, input.locale);
  const draftAnswer = buildAnswer({
    locale: input.locale,
    scenario,
    conversation,
    userPrompt: draftPromptState.currentUserPrompt,
    toolResults: [],
    detailLevel: "draft",
  });
  const draftConfidence = computeDraftConfidence({
    model: input.draftModel,
    scenario,
    taskDifficulty: task?.difficulty,
    followUpCount: draftPromptState.context.turnNumber - 1,
    plannedToolCount: plannedTools.length,
    turnNumber: draftPromptState.context.turnNumber,
  });
  const draftLatencyMs = computeGenerationLatency({
    model: input.draftModel,
    promptLength: draftPromptState.prompt.length,
    answerLength: draftAnswer.length,
    stage: "draft",
  });
  const draftUsage = estimateUsage(
    input.systemPrompt,
    draftPromptState.prompt,
    JSON.stringify({
      draftAnswer,
      draftPlan,
      expectedToolCalls: plannedTools.map((tool) => tool.toolName),
      confidenceScore: draftConfidence,
    }),
  );

  let decision: "accept" | "revise" | "reject";
  if (
    draftConfidence >= 0.8 &&
    (plannedTools.length === 0 ||
      (draftPromptState.context.turnNumber >= 2 && plannedTools.length <= 1))
  ) {
    decision = "accept";
  } else if (draftConfidence <= 0.56) {
    decision = "reject";
  } else {
    decision = "revise";
  }

  let reason =
    decision === "accept"
      ? tr("The draft met the acceptance threshold.", "草稿达到采用标准。")
      : decision === "revise"
        ? tr(
            "The draft needs stronger evidence and a clearer comparison.",
            "草稿需要补充依据，说明不同选项的利弊。",
          )
        : tr("The draft needs a full rewrite.", "需要重新起草回答。");
  let toolResults: LabSimToolResult[] = [];
  let outputText = draftAnswer;
  let nextWorkingMemory = input.workingMemory?.trim() ?? "";
  const verifierConfidence =
    decision === "accept" ? draftConfidence : clamp(draftConfidence + 0.14, 0.4, 0.97);

  if (decision !== "accept") {
    toolResults = await runPlannedTools(plannedTools, input.locale);
    outputText = buildAnswer({
      locale: input.locale,
      scenario,
      conversation,
      userPrompt: draftPromptState.currentUserPrompt,
      toolResults,
      detailLevel: "balanced",
    });
    reason =
      decision === "reject"
        ? `${reason} ${tr("The revision clarifies the order of actions and remaining risks.", "修订后补充了执行顺序和潜在风险。")}`
        : `${reason} ${tr("The revision adds evidence and a next step.", "修订后补充了依据和下一步建议。")}`;
  }

  const verifierLatencyMs =
    decision === "accept"
      ? 0
      : computeReviewLatency({
          model: input.verifierModel,
          promptLength: fullHistoryPrompt.prompt.length,
          answerLength: draftAnswer.length,
          confidenceScore: verifierConfidence,
        }) +
        computeGenerationLatency({
          model: input.verifierModel,
          promptLength: fullHistoryPrompt.prompt.length,
          answerLength: outputText.length,
          stage: "verifier",
        }) +
        sumToolLatency(toolResults);
  const revisionUsage =
    decision === "accept"
      ? { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
      : estimateUsage(
          input.systemPrompt,
          `${fullHistoryPrompt.prompt}\n${draftAnswer}\n${reason}`,
          outputText,
        );
  nextWorkingMemory = updateWorkingMemory({
    previousWorkingMemory: input.workingMemory,
    turnNumber: draftPromptState.context.turnNumber,
    userPrompt: draftPromptState.currentUserPrompt,
    assistantResponse: outputText,
    toolNames: toolResults.map((result) => result.toolName),
  });
  const totalLatencyMs = draftLatencyMs + verifierLatencyMs;
  const finishedAt = new Date(startedAt.getTime() + totalLatencyMs);
  const reviewUsage =
    decision === "accept"
      ? { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
      : estimateUsage(input.systemPrompt, `${fullHistoryPrompt.prompt}\n${draftAnswer}`, reason);
  const inputTokens = draftUsage.inputTokens + reviewUsage.inputTokens + revisionUsage.inputTokens;
  const outputTokens =
    draftUsage.outputTokens + reviewUsage.outputTokens + revisionUsage.outputTokens;
  const totalTokens = inputTokens + outputTokens;
  const estimatedCostUsd = roundCurrency(
    estimateLocalCost(input.draftModel, draftUsage) +
      estimateLocalCost(input.verifierModel, reviewUsage) +
      estimateLocalCost(input.verifierModel, revisionUsage),
  );
  const context = {
    ...draftPromptState.context,
    workingMemory: nextWorkingMemory || null,
  };
  const turnTrace: AgentTurnTrace = {
    turnNumber: context.turnNumber,
    userPrompt: draftPromptState.currentUserPrompt,
    assistantResponse: outputText,
    status: "succeeded",
    latencyMs: totalLatencyMs,
    toolCallCount: toolResults.length,
    toolErrorCount: toolResults.filter((result) => !result.record.success).length,
    inputTokens,
    outputTokens,
    totalTokens,
    estimatedCostUsd,
    draftAccepted: decision === "accept",
    verifierDecision: decision,
    verifierEscalated: decision !== "accept",
    confidenceScore: verifierConfidence,
    context,
  };

  return {
    status: "succeeded",
    workflow: "speculative-style draft-verifier",
    benchmarkTaskId: task?.id ?? null,
    model: `${input.draftModel} -> ${input.verifierModel}`,
    draftModel: input.draftModel,
    verifierModel: input.verifierModel,
    systemPrompt: input.systemPrompt,
    userPrompt: draftPromptState.currentUserPrompt,
    conversation,
    outputText,
    error: null,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    latencyMs: totalLatencyMs,
    toolCalls: toolResults.map((result) => result.record),
    context,
    turnTrace,
    turnTraces: [turnTrace],
    draft: {
      draftAnswer,
      draftPlan,
      expectedToolCalls: plannedTools.map((tool) => tool.toolName),
      latencyMs: draftLatencyMs,
    },
    verifier: {
      decision,
      reason,
      confidenceScore: verifierConfidence,
      latencyMs: verifierLatencyMs,
    },
    metrics: {
      toolCallCount: toolResults.length,
      toolErrorCount: toolResults.filter((result) => !result.record.success).length,
      inputTokens,
      outputTokens,
      totalTokens,
      estimatedCostUsd,
      draftLatencyMs,
      verifierLatencyMs,
      totalLatencyMs,
      draftAccepted: decision === "accept",
      draftAcceptanceRate: decision === "accept" ? 1 : 0,
      confidenceScore: verifierConfidence,
      verifierEscalated: decision !== "accept",
      contextCompressionRatio: context.compressionRatio,
      workingMemoryChars: nextWorkingMemory.length,
    },
    workingMemory: nextWorkingMemory || null,
  };
}

function inferScenario(category: string | undefined, userPrompt: string): LabSimScenario {
  if (category) {
    const mapping: Record<string, LabSimScenario> = {
      "travel-planning": "travel",
      "customer-support": "support",
      "product-requirement-clarification": "prd",
      "data-analysis": "analysis",
      "coding-assistant": "coding",
      "meeting-summarization": "meeting",
      "product-recommendation": "product",
      "budget-planning": "budget",
      "multi-constraint-decision-making": "decision",
      "agent-self-correction": "correction",
    };

    return mapping[category] ?? "generic";
  }

  const text = userPrompt.toLowerCase();
  const rules: Array<[LabSimScenario, RegExp]> = [
    ["travel", /(旅行|行程|航班|酒店|景点|出差|itinerary|travel|trip)/i],
    ["support", /(退款|退货|补偿|客服|订单|refund|support|policy)/i],
    ["prd", /(需求|prd|功能|产品方案|feature|requirements)/i],
    ["analysis", /(分析|转化|留存|漏斗|数据|dataset|retention|conversion|analysis)/i],
    ["coding", /(代码|报错|接口|异步|bug|cache|retry|debug|code)/i],
    ["meeting", /(会议|纪要|总结|minutes|meeting|summary)/i],
    [
      "product",
      /(推荐|笔记本|耳机|显示器|crm|床垫|投影|机器人|咖啡机|手表|laptop|headphone|monitor|crm|chair)/i,
    ],
    ["budget", /(预算|成本|花费|headcount|spend|budget|cost)/i],
    ["decision", /(供应商|选型|多约束|tradeoff|vendor|decision)/i],
    ["correction", /(误解|纠偏|纠正|misread|correction)/i],
  ];

  return rules.find((rule) => rule[1].test(text))?.[0] ?? "generic";
}

function buildToolPlan(input: {
  scenario: LabSimScenario;
  conversation: ConversationMessage[];
  userPrompt: string;
  enabledTools: LabSimEnabledToolName[];
}) {
  const text = input.userPrompt.toLowerCase();
  const { budget, dayCount, productCategory, dollarBudget } = visibleConstraints(
    input.conversation,
  );
  const searchQuery = buildSearchQuery(input.scenario, text);
  const plan: Array<
    | { toolName: "mockSearch"; input: { query: string } }
    | {
        toolName: "productDb";
        input: {
          category?: ProductCategory;
          priceRange?: { min: number; max: number };
          userNeed?: string;
        };
      }
    | { toolName: "calculator"; input: { expression: string } }
    | {
        toolName: "calendar";
        input: { startDate: string; endDate: string };
      }
  > = [];

  if (input.enabledTools.includes("mockSearch") && searchQuery) {
    plan.push({
      toolName: "mockSearch",
      input: { query: searchQuery },
    });
  }

  if (input.enabledTools.includes("productDb") && input.scenario === "product") {
    plan.push({
      toolName: "productDb",
      input: {
        ...(productCategory ? { category: productCategory } : {}),
        ...(dollarBudget != null ? { priceRange: { min: 0, max: dollarBudget } } : {}),
        userNeed: buildNeedSummary(text),
      },
    });
  }

  if (
    input.enabledTools.includes("calculator") &&
    budget !== null &&
    (dayCount !== null || input.scenario === "budget")
  ) {
    plan.push({
      toolName: "calculator",
      input: {
        expression: dayCount && dayCount > 0 ? `${budget}/${dayCount}` : `${budget}*0.6`,
      },
    });
  }

  if (
    input.enabledTools.includes("calendar") &&
    /(时间|日程|会议|空档|schedule|timeline|calendar|slot)/i.test(input.userPrompt)
  ) {
    plan.push({
      toolName: "calendar",
      input: {
        startDate: "2026-05-12T00:00:00.000Z",
        endDate: "2026-05-15T23:59:59.000Z",
      },
    });
  }

  return plan.slice(0, 3);
}

async function runPlannedTools(
  plan: ReturnType<typeof buildToolPlan>,
  locale: Locale = "en",
): Promise<LabSimToolResult[]> {
  const results: LabSimToolResult[] = [];

  for (const [index, item] of plan.entries()) {
    if (item.toolName === "mockSearch") {
      const output = await searchMockCorpus(item.input, locale);
      results.push({
        toolName: item.toolName,
        record: createToolRecord(index, item.toolName, item.input, output, null),
      });
      continue;
    }

    if (item.toolName === "productDb") {
      const output = await queryProductCatalog(item.input);
      results.push({
        toolName: item.toolName,
        record: createToolRecord(
          index,
          item.toolName,
          item.input,
          output,
          output.ok ? null : (output.error ?? "Product lookup failed."),
        ),
      });
      continue;
    }

    if (item.toolName === "calendar") {
      const output = await getCalendarAvailability(item.input);
      results.push({
        toolName: item.toolName,
        record: createToolRecord(index, item.toolName, item.input, output, null),
      });
      continue;
    }

    try {
      const result = evaluateExpression(item.input.expression);
      const latencyMs = 18 + (item.input.expression.length % 7);
      results.push({
        toolName: item.toolName,
        record: createToolRecord(
          index,
          item.toolName,
          item.input,
          {
            ok: true,
            tool: "calculator" as const,
            expression: item.input.expression,
            result,
            latencyMs,
          },
          null,
        ),
      });
    } catch (error) {
      const latencyMs = 18 + (item.input.expression.length % 7);
      results.push({
        toolName: item.toolName,
        record: createToolRecord(
          index,
          item.toolName,
          item.input,
          null,
          error instanceof Error ? error.message : "Calculation failed.",
          latencyMs,
        ),
      });
    }
  }

  return results;
}

function createToolRecord(
  index: number,
  toolName: LabSimEnabledToolName,
  input: unknown,
  output: unknown | null,
  error: string | null,
  overrideLatencyMs?: number,
): LabSimRunToolCallRecord {
  const latencyMs =
    overrideLatencyMs ??
    (typeof output === "object" &&
    output !== null &&
    "latencyMs" in output &&
    typeof output.latencyMs === "number"
      ? output.latencyMs
      : 20);

  return {
    toolCallId: `lab_sim_${toolName}_${index + 1}`,
    toolName,
    stepNumber: index + 1,
    input,
    output,
    success: error === null,
    latencyMs,
    error,
  };
}

function visibleConstraints(conversation: ConversationMessage[]) {
  const requests = conversation.filter(({ role }) => role === "user").reverse();
  const latest = <T>(read: (text: string) => T | undefined | null) =>
    requests.map(({ content }) => read(content)).find((value) => value != null);
  // A later quote or accessory price need not change an earlier spending limit.
  const amounts = requests.filter(({ content }) => extractBudget(content) != null);
  const budgetPrompt = (amounts.find(({ content }) =>
    /(?:budget|limit|ceiling|spend|stay under|up to|预算|上限|最多|不超过|控制在)[^.!?。！？\d]{0,16}\d/i.test(content),
  ) ?? amounts[0])?.content;
  const budget = budgetPrompt ? extractBudget(budgetPrompt) : null;
  return {
    budget,
    dollarBudget: budgetPrompt && /美元|usd|美金|\$/i.test(budgetPrompt) ? budget : null,
    dayCount: latest(extractDayCount) ?? null,
    productCategory: requests
      .slice()
      .reverse()
      .map(({ content }) => inferProductCategory(content))
      .find(Boolean),
  };
}

function buildDraftPlan(scenario: LabSimScenario, locale?: Locale) {
  const blueprint = (locale === "zh" ? zhBlueprints : scenarioBlueprints)[scenario];
  return [blueprint.priorityA, blueprint.steps[0], blueprint.priorityB];
}

function currentRecommendation(scenario: LabSimScenario, text: string) {
  if (scenario === "travel") {
    if (/arrival|land|late flight/i.test(text))
      return "Check in on the arrival day and leave the next morning free.";
    if (/hotel|change cities/i.test(text))
      return "Stay at one hotel and make day trips to avoid moving luggage.";
    if (/rain|bad weather/i.test(text))
      return "Use an indoor alternative and confirm who can enter.";
    if (/shorten|budget/i.test(text))
      return "Cut the longest optional detour, then recalculate transport and lodging.";
    if (/meeting|video call/i.test(text))
      return "Keep the meeting slot at a location with reliable internet.";
  }
  if (scenario === "support") {
    if (/delivery|parcel|packaging|shipp/i.test(text))
      return "Check delivery records for each parcel. Document the damage before deciding on a refund.";
    if (/membership|compensat|coupon|points/i.test(text))
      return "Check benefits and previous credits before escalating compensation.";
    if (/bill|channel|charg/i.test(text))
      return "Match each payment to a transaction ID and distinguish pending holds from posted charges.";
    if (/screenshot|photo|inspect/i.test(text))
      return "Attach evidence to the existing ticket so the customer only submits missing records.";
  }
  if (scenario === "prd") {
    if (/permission|audit|legal|source/i.test(text))
      return "Define role permissions and test both denied access and expired records.";
    if (/efficiency|metric|prove/i.test(text))
      return "Compare completion rate and median time for the same tasks and users before and after the pilot.";
    if (/pilot|first release/i.test(text))
      return "Start with the most frequent workflow and route exceptions to a person.";
    if (/different|difference/i.test(text))
      return "Define triggers, actions and acceptance criteria for each user group.";
  }
  if (scenario === "analysis") {
    if (/experiment|sample|segment|cohort/i.test(text))
      return "Compare similar users by prior activity and source before measuring changes.";
    if (/suspect|affect|policy|update/i.test(text))
      return "Align the change date with the metric and compare affected and unaffected groups.";
    if (/drop|increase|change|higher/i.test(text))
      return "Hold the window and denominator fixed. Separate shifts in the mix from changes within each group.";
  }
  if (scenario === "product") {
    if (/maintenance|supplies|filter|clean/i.test(text))
      return "Compare purchase price, supplies and maintenance over the same period.";
    if (/dual|port|compatib|Windows|Mac/i.test(text))
      return "Confirm the operating system, connections and display count on the actual device.";
    if (/weight|portable|comfort|call/i.test(text))
      return "Try the options under typical working conditions and drop uncomfortable ones.";
  }
  if (/budget|limit|cost/i.test(text))
    return "Apply the revised cap first, then allocate the balance to optional features.";
  if (/instead|change to|no longer|correct/i.test(text))
    return "Drop assumptions that conflict with the latest request and check the remaining options.";
  if (/deadline|before|must/i.test(text))
    return "Exclude options that miss the stated requirement.";
  return `Check how this changes ${scenarioBlueprints[scenario].priorityA} before updating the options.`;
}

function buildAnswer(input: {
  locale?: Locale;
  scenario: LabSimScenario;
  conversation: ConversationMessage[];
  userPrompt: string;
  toolResults: LabSimToolResult[];
  detailLevel: "draft" | "balanced";
}) {
  const tr = translate(input.locale ?? "en");
  const blueprint = (input.locale === "zh" ? zhBlueprints : scenarioBlueprints)[input.scenario];
  const { budget, dayCount, dollarBudget } = visibleConstraints(input.conversation);
  const heading = blueprint.headline;
  const evidenceLines = buildEvidenceLines(input.toolResults, input.scenario, tr);
  const steps = input.detailLevel === "draft" ? blueprint.steps.slice(0, 2) : blueprint.steps;
  const tradeoffs =
    input.detailLevel === "draft" ? blueprint.tradeoffs.slice(0, 1) : blueprint.tradeoffs;

  const sections = [
    tr("Recommendation", "建议"),
    heading,
    `“${input.userPrompt.trim()}”`,
    (input.locale === "zh" ? zhRecommendation : currentRecommendation)(
      input.scenario,
      input.userPrompt,
    ),
    ...(budget != null && ["travel", "budget", "product"].includes(input.scenario)
      ? [tr(`Budget limit: ${budget}.`, `预算上限为 ${budget}。`)]
      : []),
    ...(input.scenario === "product" && budget != null && dollarBudget == null
      ? [
          tr(
            "Catalog prices are in USD. Confirm the exchange rate before comparing prices.",
            "商品库以美元标价，比较前请先核对汇率。",
          ),
        ]
      : []),
    ...(dayCount != null && input.scenario === "travel"
      ? [tr(`Allow ${dayCount} days for the trip.`, `行程共 ${dayCount} 天。`)]
      : []),
    "",
    tr("Plan", "执行步骤"),
    ...steps.map((line, index) => `${index + 1}. ${line}`),
  ];

  if (evidenceLines.length > 0) {
    sections.push("", tr("Evidence", "依据"), ...evidenceLines.map((line) => `- ${line}`));
  }

  sections.push("", tr("Trade-offs", "取舍"), ...tradeoffs.map((line) => `- ${line}`));

  sections.push("", tr("Next step", "下一步"), `- ${blueprint.nextStep}`);

  return sections.join("\n");
}

function buildEvidenceLines(
  toolResults: LabSimToolResult[],
  scenario: LabSimScenario,
  tr: ReturnType<typeof translate>,
) {
  return toolResults.flatMap((toolResult) => {
    const output = toolResult.record.output;

    if (toolResult.toolName === "mockSearch" && output && typeof output === "object") {
      const results = "results" in output && Array.isArray(output.results) ? output.results : [];
      const top = results[0];

      return top ? [`${top.title} — ${top.snippet}`] : [];
    }

    if (toolResult.toolName === "productDb" && output && typeof output === "object") {
      const options = "options" in output && Array.isArray(output.options) ? output.options : [];

      return options.length > 0
        ? [
            `${tr("Catalog options include ", "可选商品为 ")}${options
              .map((option) =>
                typeof option === "object" && option && "name" in option && "price" in option
                  ? `${option.name} ($${option.price})`
                  : null,
              )
              .filter(Boolean)
              .join(", ")}.`,
          ]
        : [tr("The catalog returned no matches.", "没有找到符合条件的商品。")];
    }

    if (toolResult.toolName === "calculator" && output && typeof output === "object") {
      return "result" in output && typeof output.result === "number"
        ? [
            scenario === "travel"
              ? tr(
                  `The daily budget is about ${output.result.toFixed(1)}.`,
                  `每天预算约为 ${output.result.toFixed(1)}。`,
                )
              : tr(
                  `The estimate is ${output.result.toFixed(1)}.`,
                  `估算结果为 ${output.result.toFixed(1)}。`,
                ),
          ]
        : [];
    }

    if (toolResult.toolName === "calendar" && output && typeof output === "object") {
      const availability =
        "availability" in output && Array.isArray(output.availability) ? output.availability : [];

      return availability.length > 0
        ? [
            `${tr(`Available slots (${availability.length}) include `, `共 ${availability.length} 个可选时段，包括 `)}${availability
              .slice(0, 2)
              .map((slot) =>
                typeof slot === "object" && slot && "label" in slot ? slot.label : null,
              )
              .filter(Boolean)
              .join(", ")}.`,
          ]
        : [];
    }

    return [];
  });
}

function computeDraftConfidence(input: {
  model: string;
  scenario: LabSimScenario;
  taskDifficulty: "easy" | "medium" | "hard" | undefined;
  followUpCount: number;
  plannedToolCount: number;
  turnNumber: number;
}) {
  const difficultyPenalty =
    input.taskDifficulty === "hard" ? 0.2 : input.taskDifficulty === "medium" ? 0.11 : 0.04;
  const scenarioPenalty =
    input.scenario === "support" ||
    input.scenario === "analysis" ||
    input.scenario === "coding" ||
    input.scenario === "decision"
      ? 0.08
      : 0.03;
  const toolPenalty = Math.min(0.16, input.plannedToolCount * 0.05);
  const followUpPenalty = Math.min(0.14, input.followUpCount * 0.03);
  const fastBias = input.model.includes("fast") ? 0.08 : 0.03;
  const laterTurnBonus = input.turnNumber >= 2 ? 0.09 : 0;

  return clamp(
    0.92 -
      difficultyPenalty -
      scenarioPenalty -
      toolPenalty -
      followUpPenalty +
      fastBias +
      laterTurnBonus,
    0.42,
    0.96,
  );
}

function computeGenerationLatency(input: {
  model: string;
  promptLength: number;
  answerLength: number;
  stage?: "baseline" | "draft" | "verifier";
}) {
  const modelBias = input.model.includes("fast") ? -50 : 35;
  const stageBias = input.stage === "draft" ? -30 : input.stage === "verifier" ? 22 : 40;

  return Math.max(
    120,
    180 +
      modelBias +
      stageBias +
      Math.round(input.promptLength / 4) +
      Math.round(input.answerLength / 5),
  );
}

function computeReviewLatency(input: {
  model: string;
  promptLength: number;
  answerLength: number;
  confidenceScore: number;
}) {
  const modelBias = input.model.includes("fast") ? -25 : 10;
  const confidenceDiscount = Math.round(clamp(input.confidenceScore, 0, 1) * 28);

  return Math.max(
    80,
    100 +
      modelBias +
      Math.round(input.promptLength / 10) +
      Math.round(input.answerLength / 14) -
      confidenceDiscount,
  );
}

function sumToolLatency(toolResults: LabSimToolResult[]) {
  return toolResults.reduce((sum, result) => sum + result.record.latencyMs, 0);
}

function estimateUsage(systemPrompt: string, userPrompt: string, outputText: string) {
  const inputTokens = estimateTokens(`${systemPrompt}\n${userPrompt}`);
  const outputTokens = estimateTokens(outputText);

  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
  };
}

function estimateLocalCost(
  model: string,
  usage: { inputTokens: number; outputTokens: number; totalTokens: number },
) {
  const pricing = LOCAL_MODEL_PRICING[model] ?? { input: 0.05, output: 0.08 };
  const inputCost = (usage.inputTokens / 1_000_000) * pricing.input;
  const outputCost = (usage.outputTokens / 1_000_000) * pricing.output;

  return roundCurrency(inputCost + outputCost);
}

function estimateTokens(text: string) {
  const normalized = text.trim();
  return normalized ? Math.ceil(normalized.length / 4) : 0;
}

function buildSearchQuery(scenario: LabSimScenario, text: string) {
  if (scenario === "travel") {
    return "travel itinerary planning";
  }

  if (scenario === "support") {
    return "support refund policy";
  }

  if (scenario === "prd") {
    return "prd requirements discovery";
  }

  if (scenario === "analysis") {
    return "analysis conversion funnel";
  }

  if (scenario === "coding") {
    return "coding async debugging";
  }

  if (scenario === "meeting") {
    return "meeting summary operations";
  }

  if (scenario === "budget") {
    return "budget planning finance";
  }

  if (scenario === "decision") {
    return "vendor decision constraints";
  }

  if (scenario === "correction") {
    return "agent correction context";
  }

  if (scenario === "product") {
    return text.includes("crm")
      ? "product crm recommendations"
      : "product recommendation constraints";
  }

  return "benchmark evaluation metrics";
}

function inferProductCategory(text: string): ProductCategory | undefined {
  const rules: Array<[ProductCategory, RegExp]> = [
    ["laptop", /(笔记本|电脑|laptop|macbook)/i],
    ["audio", /(耳机|headphone|audio|通话|降噪)/i],
    ["monitor", /(显示器|monitor|4k|高刷)/i],
    ["software", /(crm|软件|saas|salesforce|线索)/i],
    ["air-purifier", /(净化器|air purifier|空气净化)/i],
    ["wearable", /(手表|跑步|马拉松|watch|wearable)/i],
    ["coffee-machine", /(咖啡机|coffee)/i],
    ["stroller", /(婴儿车|stroller)/i],
    ["mattress", /(床垫|mattress)/i],
    ["projector", /(投影|projector)/i],
    ["robot-vacuum", /(扫地机器人|robot vacuum|扫拖)/i],
    ["office-chair", /(办公椅|chair|久坐)/i],
  ];

  return rules.find((rule) => rule[1].test(text))?.[0];
}

function extractBudget(text: string) {
  text = text.replace(/(\d),(?=\d{3}\b)/g, "$1");
  const wanMatch = text.match(/(\d+(?:\.\d+)?)\s*万/);
  if (wanMatch) {
    return Number(wanMatch[1]) * 10_000;
  }

  const budgetMatch = text.match(/(\d+(?:\.\d+)?)\s*(美元|usd|美金|\$|元|rmb|人民币|yuan|cny)/i);
  if (budgetMatch) {
    return Number(budgetMatch[1]);
  }

  // With a leading currency code, "CNY 8,000 to 10,000" caps spending at 10,000.
  const plainNumber = text.match(
    /(?:预算|上限|budget|[$¥￥]|cny|rmb|usd)[^\d]{0,10}(\d{2,7})(?:\s*(?:to|到|至|[-–—~])\s*(?:[$¥￥]|cny|rmb|usd)?\s*(\d{2,7}))?/i,
  );
  if (plainNumber) {
    return Number(plainNumber[2] ?? plainNumber[1]);
  }

  return null;
}

const dayWords = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];

function extractDayCount(text: string) {
  const numeric = text.match(/(\d+)[ -]*(天|日|days?)/i);
  if (numeric) return Number(numeric[1]);

  // An activity on the first two days does not replace the length of the trip.
  const english = text.toLowerCase();
  for (const match of english.matchAll(/\b([a-z]+)[ -]+days?\b/g)) {
    const days = dayWords.indexOf(match[1]) + 1;
    if (!days || /\b(?:first|last|at most|at least)\s+$/.test(english.slice(0, match.index)))
      continue;
    return days;
  }
  return null;
}

function buildNeedSummary(text: string) {
  const keywordGroups = [
    "travel",
    "battery",
    "coding",
    "meetings",
    "budget",
    "pets",
    "baby",
    "running",
    "office",
    "design",
    "calls",
    "quiet",
    "maintenance",
  ];
  const normalized = text.replace(/[^\p{L}\p{N}\s-]+/gu, " ").toLowerCase();
  const found = keywordGroups.filter((keyword) => normalized.includes(keyword));

  if (normalized.includes("出差") || normalized.includes("通勤")) {
    found.push("travel");
  }

  if (normalized.includes("预算")) {
    found.push("budget");
  }

  if (normalized.includes("会议") || normalized.includes("通话")) {
    found.push("calls");
  }

  if (normalized.includes("宝宝")) {
    found.push("baby");
  }

  if (normalized.includes("宠物")) {
    found.push("pets");
  }

  return [...new Set(found)].slice(0, 3).join(" ");
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function roundCurrency(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000;
}
