import type { Locale } from "@/lib/locale";
import { getBenchmarkTasks, type BenchmarkTaskCategory } from "./tasks";

// One full category can be evaluated under a single benchmark ID.
export const MAX_BENCHMARK_TASKS = 12;

const labels: Record<BenchmarkTaskCategory, Record<Locale, string>> = {
  "travel-planning": { en: "Travel planning", zh: "旅行规划" },
  "customer-support": { en: "Customer support", zh: "客户服务" },
  "product-requirement-clarification": { en: "Product requirements", zh: "产品需求" },
  "data-analysis": { en: "Data analysis", zh: "数据分析" },
  "product-recommendation": { en: "Product advice", zh: "商品推荐" },
  "coding-assistant": { en: "Coding assistance", zh: "编程协作" },
  "meeting-summarization": { en: "Meeting summaries", zh: "会议总结" },
  "budget-planning": { en: "Budget planning", zh: "预算规划" },
  "multi-constraint-decision-making": { en: "Decisions under constraints", zh: "多约束决策" },
  "agent-self-correction": { en: "Self-correction", zh: "自我纠偏" },
};

export function formatCategory(category: string, locale: Locale = "en") {
  return Object.hasOwn(labels, category)
    ? labels[category as BenchmarkTaskCategory][locale]
    : category.replaceAll("-", " ");
}

function groupTasks(locale: Locale) {
  const tasks = getBenchmarkTasks(locale);
  return [...new Set(tasks.map((task) => task.category))].map((id) => ({
    id,
    label: formatCategory(id, locale),
    tasks: tasks.filter((task) => task.category === id),
  }));
}

export const benchmarkCategories = groupTasks("en");
const chineseCategories = groupTasks("zh");

export function getBenchmarkCategories(locale: Locale = "en") {
  return locale === "zh" ? chineseCategories : benchmarkCategories;
}
