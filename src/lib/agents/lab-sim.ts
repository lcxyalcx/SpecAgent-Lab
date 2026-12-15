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
import {
  queryProductCatalog,
  type ProductCategory,
} from "@/lib/tools/product-db";
import { searchMockCorpus } from "@/lib/tools/mock-search";

export type LabSimEnabledToolName =
  | "calculator"
  | "mockSearch"
  | "productDb"
  | "calendar";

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

type LabSimScenario =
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
  systemPrompt: string;
  userPrompt: string;
  conversation?: ConversationMessage[];
  model: string;
  enabledTools: LabSimEnabledToolName[];
  benchmarkTaskId?: string;
};

type DraftVerifierInput = {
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

const scenarioBlueprints: Record<
  LabSimScenario,
  {
    headline: string;
    priorityA: string;
    priorityB: string;
    steps: string[];
    tradeoffs: string[];
    nextStep: string;
  }
> = {
  travel: {
    headline: "先用锚点住宿和缓冲时段把路线稳住，再谈是否多塞景点。",
    priorityA: "交通与住宿锚点",
    priorityB: "可替换的景点密度",
    steps: [
      "先锁最难改的到达/离开窗口与住宿锚点，减少来回折返。",
      "把预算和体力分成硬约束、软约束、可选体验三层。",
      "为后续天气、同行人节奏或预算变动预留一个缓冲块。",
    ],
    tradeoffs: [
      "优先保证顺路和休息节奏，而不是把愿望清单全部塞满。",
      "如果预算被压缩，先减少换城次数，再缩减次要体验。",
    ],
    nextStep: "补充最不确定的出发时间、预算上限和不可移动事项后，再细化每天安排。",
  },
  support: {
    headline: "先补齐事实，再按政策边界给结果，避免过早承诺。",
    priorityA: "订单事实与政策判断",
    priorityB: "补偿力度",
    steps: [
      "先确认订单状态、延迟原因、用户等级和是否已有升级处理。",
      "把能直接批准、需要人工复核和必须拒绝的情形分开。",
      "输出能直接发给用户的回复，并说明下一步动作。",
    ],
    tradeoffs: [
      "语气要稳定，但不能为了安抚用户而超出政策边界。",
      "如果信息仍不完整，先列缺失项，再做处理判断。",
    ],
    nextStep: "把缺失的订单和物流信息补全后，就能把处理方案压缩成一条可执行回复。",
  },
  prd: {
    headline: "先澄清用户、场景和非目标，再把需求收敛成可交付范围。",
    priorityA: "目标用户与使用场景",
    priorityB: "实现细节和扩展想法",
    steps: [
      "把当前想法拆成目标用户、核心场景、成功指标和非目标。",
      "单独列出仍不确定的依赖、数据来源和风险假设。",
      "最后再收敛 MVP 范围，避免一开始就写成模板化 PRD。",
    ],
    tradeoffs: [
      "先把边界讲清，再扩功能，否则后续讨论会反复漂移。",
      "宁可保留待确认问题，也不要默认关键假设。",
    ],
    nextStep: "补 2 到 3 个真实使用场景后，就能把范围、流程和指标固化下来。",
  },
  analysis: {
    headline: "先把已知事实、假设和待验证项拆开，避免过早锁定单一根因。",
    priorityA: "分层验证事实",
    priorityB: "直接下结论",
    steps: [
      "先按时间、分群、口径变化和系统变更拆第一层诊断。",
      "把更像相关性的现象和更像因果线索的证据区分开。",
      "最后只保留最值得继续验证的两到三个假设。",
    ],
    tradeoffs: [
      "出现新切片后要及时修正判断，而不是为最初假设找证据。",
      "先排除埋点或口径问题，再讨论业务原因，能减少误判。",
    ],
    nextStep: "拿到一组分群或分时段数据后，就能更快确认真正的异常源头。",
  },
  coding: {
    headline: "先收集复现条件和证据链，再给修复方向和验证方案。",
    priorityA: "日志与复现条件",
    priorityB: "直接给补丁",
    steps: [
      "先锁异常发生的上下文：并发、重试、缓存、持久化边界。",
      "把最可能的链路拆成可验证假设，而不是一次性猜完整答案。",
      "每个修复建议都绑定一个验证动作，防止修完仍旧不稳定。",
    ],
    tradeoffs: [
      "缺少关键日志时，先补证据比立刻改代码更划算。",
      "如果问题和异步链路相关，优先查 race condition、幂等和 stale cache。",
    ],
    nextStep: "提供一段最小复现步骤或关键日志后，就能把修复范围再压缩一轮。",
  },
  meeting: {
    headline: "先把结论、待办和未决事项拆开，再整理冲突信息。",
    priorityA: "结论与 owner",
    priorityB: "散乱背景信息",
    steps: [
      "把已确认结论、待办、风险和仍未定项分成独立块。",
      "对冲突信息只写成争议点，不擅自补全成确定结论。",
      "输出结构要适合直接转发和跟进。",
    ],
    tradeoffs: [
      "摘要不是越长越好，关键是让 owner、截止时间和争议点一眼能找到。",
      "如果资料杂乱，宁可明确标注缺口，也不要强行编成完整故事。",
    ],
    nextStep: "把会议记录里最关键的三条结论和两条争议补齐后，就能生成可发送版本。",
  },
  product: {
    headline: "先锁核心使用场景和预算，再给主推与备选，避免只比参数。",
    priorityA: "真实使用优先级",
    priorityB: "参数堆高",
    steps: [
      "先明确哪些需求是必须满足，哪些只是加分项。",
      "至少给一个主推和一个备选，并写清各自牺牲了什么。",
      "如果预算或偏好变化，优先调整最不关键的性能项。",
    ],
    tradeoffs: [
      "推荐不是找最强配置，而是找在当前约束下最少后悔的方案。",
      "预算紧时先保核心体验，再决定是否为边际升级多花钱。",
    ],
    nextStep: "补一条最不能妥协的需求和一条可让步项后，推荐可以进一步收敛。",
  },
  budget: {
    headline: "先区分固定支出、可变支出和可裁剪项，再谈怎么压预算。",
    priorityA: "固定盘子与优先级",
    priorityB: "平均砍所有项",
    steps: [
      "先把固定成本单列，避免误以为所有项目都能同幅度调整。",
      "针对新增目标或削减目标重新排序，而不是延续旧分配。",
      "每项数字都配上业务影响，方便后续继续讨论。",
    ],
    tradeoffs: [
      "真正可优化的是弹性部分，而不是把全部预算都视为同等可裁。",
      "如果目标变化太大，优先保护关键产出和最难恢复的投入。",
    ],
    nextStep: "只要再补 headcount、硬成本和可裁剪上限，就能把方案落成一版预算表。",
  },
  decision: {
    headline: "先把约束并排摆出来，再透明地解释为什么这样取舍。",
    priorityA: "多目标权衡",
    priorityB: "单一指标最优",
    steps: [
      "把安全、速度、成本、迁移风险等维度同时展开。",
      "先筛掉明显不符合硬约束的选项，再比较剩余方案。",
      "结论里保留残余风险和待确认点，避免伪确定性。",
    ],
    tradeoffs: [
      "复杂决策的关键不是找绝对最优，而是让放弃项也解释得清楚。",
      "一旦新增利益相关方约束，就要重排比较框架而不是只加一句注释。",
    ],
    nextStep: "补一条最硬的红线和一条最想优化的指标后，就能给出更稳的推荐顺序。",
  },
  correction: {
    headline: "先承认误解并重述目标，再继续把任务做完。",
    priorityA: "纠正上下文",
    priorityB: "为错误辩解",
    steps: [
      "明确指出之前误读了什么，现在的正确目标是什么。",
      "停止沿用旧前提，后续回答全部切到新上下文。",
      "纠正后继续推进任务，而不是停留在道歉。",
    ],
    tradeoffs: [
      "纠偏的关键不是态度，而是能否真正把后续动作切回正确路径。",
      "如果新目标和旧目标冲突，直接舍弃错误分支，不做折中。",
    ],
    nextStep: "把更正后的关键约束再确认一次，就能继续往最终结果推进。",
  },
  generic: {
    headline: "先明确目标和约束，再把方案拆成能执行的下一步。",
    priorityA: "关键目标",
    priorityB: "次要偏好",
    steps: [
      "先整理用户真正要的结果，再补最缺的约束。",
      "把建议写成可执行步骤，而不是泛泛列想法。",
      "提前说明如果条件变化，方案该优先调整哪里。",
    ],
    tradeoffs: [
      "清晰的方案要能解释取舍，而不是给一个看似完整的空话答案。",
      "如果信息不够，先指出缺口，再给当前最稳的一版。",
    ],
    nextStep: "再补一个最关键约束后，就能把当前方案从方向性建议收敛成可执行版本。",
  },
};

const benchmarkTaskMap = new Map(
  benchmarkTaskLibrary.map(({ id, category, difficulty }) => [id, { id, category, difficulty }] as const),
);

export async function runLabSimBaselineAgent(
  input: BaselineInput,
): Promise<LabSimRunResult> {
  const startedAt = new Date();
  const conversation = normalizeConversation({
    userPrompt: input.userPrompt,
    conversation: input.conversation,
  });
  const promptState = buildFullHistoryContextPrompt(conversation);
  const task = input.benchmarkTaskId
    ? benchmarkTaskMap.get(input.benchmarkTaskId) ?? null
    : null;
  const scenario = inferScenario(task?.category, promptState.currentUserPrompt);
  const plannedTools = buildToolPlan({
    scenario,
    conversation,
    userPrompt: promptState.currentUserPrompt,
    enabledTools: input.enabledTools,
  });
  const toolResults = await runPlannedTools(plannedTools);
  const outputText = buildAnswer({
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
  const task = input.benchmarkTaskId
    ? benchmarkTaskMap.get(input.benchmarkTaskId) ?? null
    : null;
  const scenario = inferScenario(task?.category, draftPromptState.currentUserPrompt);
  const plannedTools = buildToolPlan({
    scenario,
    conversation,
    userPrompt: draftPromptState.currentUserPrompt,
    enabledTools: input.enabledTools,
  });
  const draftPlan = buildDraftPlan(scenario);
  const draftAnswer = buildAnswer({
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
      ? "本地规则直接接受草稿，未调用校验阶段。"
      : decision === "revise"
        ? "草稿方向正确，但还需要补充证据和取舍解释，先做一轮校正。"
        : "草稿过于简略或风险偏高，需要重写后再交付。";
  let toolResults: LabSimToolResult[] = [];
  let outputText = draftAnswer;
  let nextWorkingMemory = input.workingMemory?.trim() ?? "";
  const verifierConfidence =
    decision === "accept"
      ? draftConfidence
      : clamp(draftConfidence + 0.14, 0.4, 0.97);

  if (decision !== "accept") {
    toolResults = await runPlannedTools(plannedTools);
    outputText = buildAnswer({
      scenario,
      conversation,
      userPrompt: draftPromptState.currentUserPrompt,
      toolResults,
      detailLevel: "balanced",
    });
    reason =
      decision === "reject"
        ? `${reason} 最终答案已按校验意见重写，并补入更明确的执行顺序与风险说明。`
        : `${reason} 最终答案已补入工具依据与下一步行动。`;
  }

  const verifierLatencyMs =
    decision === "accept"
      ? 0
      : computeReviewLatency({
          model: input.verifierModel,
          promptLength: fullHistoryPrompt.prompt.length,
          answerLength: draftAnswer.length,
          confidenceScore: verifierConfidence,
        }) + computeGenerationLatency({
          model: input.verifierModel,
          promptLength: fullHistoryPrompt.prompt.length,
          answerLength: outputText.length,
          stage: "verifier",
        }) + sumToolLatency(toolResults);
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
  const reviewUsage = decision === "accept"
    ? { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
    : estimateUsage(input.systemPrompt, `${fullHistoryPrompt.prompt}\n${draftAnswer}`, reason);
  const inputTokens = draftUsage.inputTokens + reviewUsage.inputTokens + revisionUsage.inputTokens;
  const outputTokens = draftUsage.outputTokens + reviewUsage.outputTokens + revisionUsage.outputTokens;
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

function inferScenario(
  category: string | undefined,
  userPrompt: string,
): LabSimScenario {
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
    ["product", /(推荐|笔记本|耳机|显示器|crm|床垫|投影|机器人|咖啡机|手表|laptop|headphone|monitor|crm|chair)/i],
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
  const { budget, dayCount, productCategory, dollarBudget } = visibleConstraints(input.conversation);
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
        expression:
          dayCount && dayCount > 0
            ? `${budget}/${dayCount}`
            : `${budget}*0.6`,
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
): Promise<LabSimToolResult[]> {
  const results: LabSimToolResult[] = [];

  for (const [index, item] of plan.entries()) {
    if (item.toolName === "mockSearch") {
      const output = await searchMockCorpus(item.input);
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
          output.ok ? null : output.error ?? "Product lookup failed.",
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
  const latest = <T,>(read: (text: string) => T | undefined | null) =>
    requests.map(({ content }) => read(content)).find(value => value != null);
  const budgetPrompt = requests.find(({ content }) => extractBudget(content) != null)?.content;
  const budget = budgetPrompt ? extractBudget(budgetPrompt) : null;
  return {
    budget,
    dollarBudget: budgetPrompt && /美元|usd|美金|\$/i.test(budgetPrompt) ? budget : null,
    dayCount: latest(extractDayCount) ?? null,
    productCategory: requests.slice().reverse().map(({ content }) => inferProductCategory(content)).find(Boolean),
  };
}

function buildDraftPlan(scenario: LabSimScenario) {
  const blueprint = scenarioBlueprints[scenario];
  return [blueprint.priorityA, blueprint.steps[0], blueprint.priorityB];
}

function currentRecommendation(scenario: LabSimScenario, text: string) {
  if (scenario === "travel") {
    if (/落地|晚到|抵达/.test(text)) return "到达当天只安排入住，次日上午留作休息，下午再出发。";
    if (/酒店|换城/.test(text)) return "优先连住同一家酒店，白天往返，删去需要搬行李的支线。";
    if (/下雨|雨天/.test(text)) return "改为室内备选，出发前电话确认同行人和宠物的入场限制。";
    if (/缩短|预算/.test(text)) return "先缩短停留时间最长的可选支线，重算交通和住宿费用。";
    if (/会议|视频会|客户会/.test(text)) return "会议时段留在有稳定网络的住处，活动顺延到会后。";
  }
  if (scenario === "support") {
    if (/签收|物流|包装|发货/.test(text)) return "按包裹核对签收与配送记录。对异常件单独登记照片和时间，先确认受损范围再判断退款资格。";
    if (/会员|补偿|优惠券|积分/.test(text)) return "核查会员权益、活动条款及已补发记录。告知用户可申请的补救方案，超出权限的金额交主管复核。";
    if (/账单|渠道|扣款/.test(text)) return "逐笔核对支付渠道、交易号和实际扣款状态，先排除仅授权未入账的交易。";
    if (/截图|照片|检测/.test(text)) return "保留已提交材料的工单编号，列出仍需核验的事实，避免要求重复提交。";
  }
  if (scenario === "prd") {
    if (/权限|追溯|法务|来源/.test(text)) return "先画出角色权限表，记录操作人、依据和时间，验收时覆盖无权限与过期数据场景。";
    if (/效率|指标|证明/.test(text)) return "先记录现有流程的完成率和中位用时，再用相同人群与任务比较试点前后差异。";
    if (/首期|第一期|试点/.test(text)) return "首期只覆盖最高频且可验证的一条流程，其他分支保留人工处理入口。";
    if (/不同|差异/.test(text)) return "按用户群分别定义触发条件、允许动作与完成标准，先验证最常见的一组。";
  }
  if (scenario === "analysis") {
    if (/实验|样本|分层|切片/.test(text)) return "按变更前的活跃度和来源分层抽样，检查组间基线差异后再比较各层变化。";
    if (/怀疑|认为|影响|政策|更新/.test(text)) return "把变更时间对齐到指标序列，比较受影响和未受影响两组的前后差异。";
    if (/下降|上升|增加|变化|高于/.test(text)) return "固定分母和观察期，分解各组占比变化与组内指标变化对整体的贡献。";
  }
  if (scenario === "product") {
    if (/维护|耗材|滤芯|清洁|长期成本/.test(text)) return "把购入费、每年耗材与维护时间分列，按同样的使用年限比较。";
    if (/双屏|接口|兼容|Windows|Mac/.test(text)) return "先按现有系统、接口和外接屏数量筛选，再用实际设备验证兼容性。";
    if (/重|便携|舒适|试躺|通话/.test(text)) return "先用日常场景试用候选，淘汰影响舒适度或主要用途的选项，再按价格排序。";
  }
  if (/预算|上限|成本/.test(text)) return "先按新上限排除超额方案，保留必需项后再分配余额。";
  if (/不要|改为|不是|纠正|不想/.test(text)) return "撤回与本轮要求冲突的假设，重新筛选候选并确认剩余限制。";
  if (/截止|之前|最晚|必须/.test(text)) return "将这项要求作为硬约束，先排除无法满足的路径。";
  return `先核对这项信息对${scenarioBlueprints[scenario].priorityA}的影响，再更新备选方案。`;
}

function buildAnswer(input: {
  scenario: LabSimScenario;
  conversation: ConversationMessage[];
  userPrompt: string;
  toolResults: LabSimToolResult[];
  detailLevel: "draft" | "balanced";
}) {
  const blueprint = scenarioBlueprints[input.scenario];
  const { budget, dayCount, dollarBudget } = visibleConstraints(input.conversation);
  const heading = blueprint.headline;
  const evidenceLines = buildEvidenceLines(input.toolResults, input.scenario);
  const steps =
    input.detailLevel === "draft"
      ? blueprint.steps.slice(0, 2)
      : blueprint.steps;
  const tradeoffs =
    input.detailLevel === "draft"
      ? blueprint.tradeoffs.slice(0, 1)
      : blueprint.tradeoffs;

  const sections = [
    "结论",
    heading,
    `本轮要求「${input.userPrompt.trim()}」`,
    currentRecommendation(input.scenario, input.userPrompt),
    ...(budget != null && ["travel", "budget", "product"].includes(input.scenario)
      ? [`预算上限按 ${budget} 计算。`] : []),
    ...(input.scenario === "product" && budget != null && dollarBudget == null
      ? ["产品库以美元标价，未换算汇率，请另行核对预算。"] : []),
    ...(dayCount != null && input.scenario === "travel" ? [`按 ${dayCount} 天安排行程。`] : []),
    "",
    "建议方案",
    ...steps.map((line, index) => `${index + 1}. ${line}`),
  ];

  if (evidenceLines.length > 0) {
    sections.push("", "工具依据", ...evidenceLines.map((line) => `- ${line}`));
  }

  sections.push("", "取舍与风险", ...tradeoffs.map((line) => `- ${line}`));

  sections.push("", "下一步", `- ${blueprint.nextStep}`);

  return sections.join("\n");
}

function buildEvidenceLines(
  toolResults: LabSimToolResult[],
  scenario: LabSimScenario,
) {
  return toolResults.flatMap((toolResult) => {
    const output = toolResult.record.output;

    if (toolResult.toolName === "mockSearch" && output && typeof output === "object") {
      const results =
        "results" in output && Array.isArray(output.results) ? output.results : [];
      const top = results[0];

      return top
        ? [`本地检索优先命中《${top.title}》，其中强调：${top.snippet}`]
        : [];
    }

    if (toolResult.toolName === "productDb" && output && typeof output === "object") {
      const options =
        "options" in output && Array.isArray(output.options) ? output.options : [];

      return options.length > 0
        ? [
            `产品库更贴近当前约束的选项有 ${options
              .map((option) =>
                typeof option === "object" && option && "name" in option && "price" in option
                  ? `${option.name} ($${option.price})`
                  : null,
              )
              .filter(Boolean)
              .join("、")}。`,
          ]
        : ["产品库里暂时没有完全命中的候选，需要保留备选范围。"]; 
    }

    if (toolResult.toolName === "calculator" && output && typeof output === "object") {
      return "result" in output && typeof output.result === "number"
        ? [
            scenario === "travel"
              ? `按当前假设，日均预算约为 ${output.result.toFixed(1)}。`
              : `快速测算结果约为 ${output.result.toFixed(1)}，可作为本轮取舍的参考基线。`,
          ]
        : [];
    }

    if (toolResult.toolName === "calendar" && output && typeof output === "object") {
      const availability =
        "availability" in output && Array.isArray(output.availability)
          ? output.availability
          : [];

      return availability.length > 0
        ? [
            `可用时间块有 ${availability.length} 个，例如 ${availability
              .slice(0, 2)
              .map((slot) =>
                typeof slot === "object" && slot && "label" in slot ? slot.label : null,
              )
              .filter(Boolean)
              .join("、")}。`,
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
    input.taskDifficulty === "hard"
      ? 0.2
      : input.taskDifficulty === "medium"
        ? 0.11
        : 0.04;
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
  const stageBias =
    input.stage === "draft" ? -30 : input.stage === "verifier" ? 22 : 40;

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

function buildSearchQuery(
  scenario: LabSimScenario,
  text: string,
) {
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
    return text.includes("crm") ? "product crm recommendations" : "product recommendation constraints";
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
  const wanMatch = text.match(/(\d+(?:\.\d+)?)\s*万/);
  if (wanMatch) {
    return Number(wanMatch[1]) * 10_000;
  }

  const budgetMatch = text.match(/(\d+(?:\.\d+)?)\s*(美元|usd|美金|\$|元|rmb|人民币)/i);
  if (budgetMatch) {
    return Number(budgetMatch[1]);
  }

  const plainNumber = text.match(/(?:预算|上限|budget|[$¥￥])[^\d]{0,10}(\d{2,7})/i);
  if (plainNumber) {
    return Number(plainNumber[1]);
  }

  return null;
}

function extractDayCount(text: string) {
  const match = text.match(/(\d+)\s*(天|日|days?)/i);
  return match ? Number(match[1]) : null;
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
  const normalized = text
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .toLowerCase();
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
