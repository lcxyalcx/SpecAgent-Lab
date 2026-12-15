import { tool } from "ai";
import { z } from "zod";
import type { Locale } from "@/lib/locale";

export type SearchDocument = {
  id: string;
  title: string;
  snippet: string;
  tags: string[];
};

type LocalizedDocument = SearchDocument & { zh: Pick<SearchDocument, "title" | "snippet"> };

const corpus: LocalizedDocument[] = [
  {
    id: "doc-prd-speculative",
    zh: {
      title: "草稿校验工作流",
      snippet: "草稿采纳率较高、工具异常后能稳定恢复时，草稿加校验有机会缩短响应时间。",
    },
    title: "Speculative workflow notes",
    snippet:
      "Draft-verifier workflows can improve latency when draft acceptance stays high and tool recovery remains stable.",
    tags: ["agent", "latency", "verifier", "speculative"],
  },
  {
    id: "doc-support-refunds",
    zh: {
      title: "退款政策摘要",
      snippet: "能否批准退款，取决于发货状态、延误时间是否超过规定期限，以及是否需要人工处理。",
    },
    title: "Refund policy summary",
    snippet:
      "Refund approval depends on shipment state, delay threshold, and whether the issue requires manual escalation.",
    tags: ["support", "refund", "policy"],
  },
  {
    id: "doc-benchmark-design",
    zh: {
      title: "多轮评测设计",
      snippet: "多轮评测除了回答质量，还应衡量任务完成情况、时延、费用和工具可靠性。",
    },
    title: "Benchmark design memo",
    snippet:
      "Multi-turn evaluation should measure success, latency, cost, and tool reliability rather than answer quality alone.",
    tags: ["benchmark", "evaluation", "metrics"],
  },
  {
    id: "doc-budget-planning",
    zh: {
      title: "季度预算清单",
      snippet: "分别记录固定成本、可调整的支出以及不同方案的取舍，便于规划预算。",
    },
    title: "Quarterly planning checklist",
    snippet:
      "Budget planning works best when fixed costs, discretionary spend, and scenario tradeoffs are tracked separately.",
    tags: ["budget", "planning", "finance"],
  },
  {
    id: "doc-meeting-ops",
    zh: {
      title: "会议纪要检查项",
      snippet: "纪要应分别列出决议、待办、未决问题和仍需补充的证据。",
    },
    title: "Meeting summary rubric",
    snippet:
      "Strong summaries separate decisions, action items, unresolved questions, and missing evidence.",
    tags: ["meeting", "summary", "operations"],
  },
  {
    id: "doc-product-recommendations",
    zh: {
      title: "商品推荐原则",
      snippet: "用户在对话中补充目标、限制条件或偏好后，推荐方案也应随之调整。",
    },
    title: "Recommendation system guide",
    snippet:
      "Product recommendations should adapt to user goals, constraints, and changing preferences over several turns.",
    tags: ["recommendation", "product", "constraints"],
  },
  {
    id: "doc-travel-itinerary",
    zh: {
      title: "灵活安排行程",
      snippet: "选定一两家酒店作为落脚点，预留机动时间，根据体力调整每天游览的景点数量。",
    },
    title: "Adaptive itinerary playbook",
    snippet:
      "Good travel plans keep one or two anchor hotels, preserve a buffer block, and trade route density against energy level.",
    tags: ["travel", "itinerary", "planning", "budget"],
  },
  {
    id: "doc-prd-discovery",
    zh: {
      title: "产品需求梳理清单",
      snippet: "先明确目标用户、使用场景、范围外事项、决策点、依赖和可衡量的成功标准。",
    },
    title: "PRD discovery checklist",
    snippet:
      "A strong PRD first clarifies users, scenarios, non-goals, decision points, dependencies, and measurable success criteria.",
    tags: ["prd", "requirements", "discovery", "product"],
  },
  {
    id: "doc-async-debugging",
    zh: {
      title: "异步问题排查清单",
      snippet:
        "排查间歇性异步故障时，先核对重试、幂等性、缓存是否过期、竞态条件和持久化边界，再修改代码。",
    },
    title: "Async debugging checklist",
    snippet:
      "When diagnosing flaky async issues, verify retries, idempotency, stale caches, race conditions, and persistence boundaries before patching.",
    tags: ["coding", "debugging", "async", "incident"],
  },
  {
    id: "doc-funnel-diagnosis",
    zh: {
      title: "转化漏斗分析",
      snippet: "判断转化变化的原因前，分别检查流量质量、产品使用障碍、价格变动和埋点调整。",
    },
    title: "Conversion funnel diagnosis",
    snippet:
      "Funnel analysis should separate traffic quality, product friction, pricing shifts, and instrumentation changes before assigning blame.",
    tags: ["analysis", "conversion", "funnel", "pricing"],
  },
  {
    id: "doc-vendor-eval",
    zh: {
      title: "供应商对比表",
      snippet: "选择供应商时，可并排比较各方案的安全性、速度、费用、迁移工作量和供应商锁定风险。",
    },
    title: "Vendor comparison template",
    snippet:
      "Multi-constraint vendor selection works best when security, speed, cost, migration effort, and lock-in risk are scored side by side.",
    tags: ["vendor", "decision", "comparison", "constraints"],
  },
  {
    id: "doc-self-correction",
    zh: { title: "纠正误解", snippet: "承认误解，复述修正后的目标，然后继续完成任务。" },
    title: "Assistant self-correction pattern",
    snippet:
      "A robust assistant acknowledges the misread, restates the corrected goal, and then resumes the task instead of stopping at an apology.",
    tags: ["agent", "correction", "context", "quality"],
  },
];

export const mockSearchInputSchema = z.object({
  query: z.string().min(2).max(120).describe("A search query for the deterministic local corpus."),
});

export type MockSearchInput = z.infer<typeof mockSearchInputSchema>;

function scoreDocument(document: SearchDocument, tokens: string[]) {
  const haystack = `${document.title} ${document.snippet} ${document.tags.join(" ")}`.toLowerCase();

  return tokens.reduce((score, token) => {
    if (document.tags.includes(token)) {
      return score + 4;
    }

    if (document.title.toLowerCase().includes(token)) {
      return score + 3;
    }

    if (haystack.includes(token)) {
      return score + 2;
    }

    return score;
  }, 0);
}

export async function searchMockCorpus({ query }: MockSearchInput, locale: Locale = "en") {
  const normalizedQuery = query.trim().toLowerCase();
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const scored = corpus
    .map((document) => ({
      document,
      score: scoreDocument(document, tokens),
    }))
    .filter((item) => item.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score || left.document.id.localeCompare(right.document.id),
    )
    .slice(0, 4);

  return {
    ok: true,
    tool: "mockSearch" as const,
    query: normalizedQuery,
    latencyMs: deterministicLatency(normalizedQuery, 24),
    resultCount: scored.length,
    results: scored.map(({ document, score }) => ({
      id: document.id,
      // Keep retrieval and rank identical across languages.
      title: locale === "zh" ? document.zh.title : document.title,
      snippet: locale === "zh" ? document.zh.snippet : document.snippet,
      score,
    })),
  };
}

export const mockSearch = tool({
  description:
    "Search a deterministic local corpus for benchmark, product, travel, debugging, and planning context.",
  inputSchema: mockSearchInputSchema,
  execute: async (input) => searchMockCorpus(input),
});

function deterministicLatency(seed: string, minimum: number) {
  return minimum + (seed.length % 9);
}
