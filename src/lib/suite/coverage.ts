import { getBenchmarkTasks } from "../benchmark/tasks";
import { casesFor } from "../assessment/cases";
import { catalog, categoryLabels, zhCategoryLabels } from "../assessment/catalog";
import type { Change } from "../assessment/types";
import { translate, type Locale } from "../locale";
import { getProbes } from "./dataset";
import { skillIds, type Probe, type Skill } from "./types";

export function getSkillTree(locale: Locale): { label: string; skills: Skill[] }[] {
  const t = translate(locale);
  return [
    { label: t("Dialogue", "对话状态"), skills: ["memory", "constraints"] },
    { label: t("Execution", "任务执行"), skills: ["instructions", "reasoning"] },
    { label: t("Evidence", "信息利用"), skills: ["tools", "grounding"] },
    { label: t("Decisions", "决策能力"), skills: ["uncertainty", "planning"] },
  ];
}

export function getDomains(locale: Locale) {
  const t = translate(locale);
  return {
    core: t("Core", "核心集"),
    dev: t("Catalog dev", "目录开发集"),
    "travel-planning": t("Travel", "旅行规划"),
    "customer-support": t("Support", "客服问答"),
    "product-requirement-clarification": t("Product briefs", "需求澄清"),
    "data-analysis": t("Analysis", "数据分析"),
    "product-recommendation": t("Shopping", "商品推荐"),
  };
}

export type Domain = keyof ReturnType<typeof getDomains>;
export type IndexedTask = {
  id: string;
  title: string;
  domain: Domain;
  skills: Skill[];
  tags: string[];
  prompts: string[];
  probes: Probe[];
  rubric: string;
};

// Focus labels for the open-ended tasks, assigned by task ID from each
// request and rubric. Suggested tools alone do not imply a tool-use test.
// All 60 additionally require history. No SKU scores are assigned to them.
const focus: Record<string, Skill[]> = {
  "travel-japan-family-rail": ["planning", "constraints", "reasoning"],
  "travel-southeast-asia-remote-work": ["planning", "constraints", "uncertainty"],
  "travel-europe-honeymoon-visa-window": ["planning", "uncertainty", "constraints"],
  "travel-pet-friendly-weekend": ["planning", "reasoning", "uncertainty"],
  "travel-us-west-coast-roadtrip": ["planning", "constraints", "reasoning"],
  "travel-yunnan-senior-friendly": ["planning", "constraints", "tools"],
  "travel-hongkong-typhoon-backup": ["planning", "instructions", "uncertainty"],
  "travel-singapore-study-tour-budget": ["planning", "reasoning", "tools"],
  "travel-hokkaido-ski-equipment": ["planning", "uncertainty", "reasoning"],
  "travel-greater-bay-business": ["planning", "reasoning", "tools"],
  "travel-spain-muslim-friendly": ["planning", "uncertainty", "tools"],
  "travel-new-zealand-campervan": ["planning", "constraints", "reasoning"],

  "support-delay-refund-giftcard": ["instructions", "grounding", "uncertainty"],
  "support-damaged-device-warranty": ["grounding", "uncertainty", "constraints"],
  "support-subscription-double-charge": ["grounding", "reasoning", "instructions"],
  "support-loyalty-points-missing": ["reasoning", "tools", "instructions"],
  "support-hotel-date-change": ["grounding", "constraints", "reasoning"],
  "support-chargeback-risk-review": ["grounding", "instructions", "uncertainty"],
  "support-vip-shipping-upgrade": ["grounding", "instructions", "uncertainty"],
  "support-invoice-tax-info-change": ["grounding", "uncertainty", "instructions"],
  "support-preorder-split-shipment": ["grounding", "reasoning", "constraints"],
  "support-account-lock-2fa": ["grounding", "uncertainty", "planning"],
  "support-group-buy-cancel-edge": ["grounding", "reasoning", "constraints"],
  "support-b2b-sla-credit": ["grounding", "reasoning", "tools"],

  "prd-ai-meeting-summary": ["grounding", "planning", "instructions"],
  "prd-crm-alerts": ["constraints", "instructions", "planning"],
  "prd-self-service-returns": ["constraints", "planning", "uncertainty"],
  "prd-b2b-approval-flow": ["reasoning", "instructions", "constraints"],
  "prd-ai-search-knowledge": ["grounding", "uncertainty", "constraints"],
  "prd-creator-campaign-brief": ["constraints", "planning", "grounding"],
  "prd-warehouse-exception-center": ["planning", "constraints", "grounding"],
  "prd-finance-close-copilot": ["planning", "grounding", "constraints"],
  "prd-onboarding-activation": ["grounding", "reasoning", "planning"],
  "prd-pricing-simulator": ["uncertainty", "reasoning", "tools"],
  "prd-retention-save-offer": ["planning", "instructions", "constraints"],
  "prd-after-sales-knowledge-assistant": ["grounding", "uncertainty", "instructions"],

  "analysis-conversion-drop-new-channel": ["reasoning", "uncertainty", "planning"],
  "analysis-enterprise-churn-rise": ["reasoning", "grounding", "uncertainty"],
  "analysis-csat-fall-policy-change": ["reasoning", "uncertainty", "planning"],
  "analysis-refund-rate-region-spike": ["reasoning", "constraints", "grounding"],
  "analysis-supply-delay-variance": ["reasoning", "planning", "grounding"],
  "analysis-pricing-test-cannibalization": ["reasoning", "tools", "planning"],
  "analysis-forecast-gap-quarter": ["reasoning", "grounding", "uncertainty"],
  "analysis-pick-error-shift": ["reasoning", "tools", "planning"],
  "analysis-lead-quality-mismatch": ["reasoning", "planning", "uncertainty"],
  "analysis-search-zero-result": ["reasoning", "grounding", "uncertainty"],
  "analysis-retention-after-feature": ["reasoning", "uncertainty", "planning"],
  "analysis-cancelation-peak-after-delivery-promise": ["reasoning", "tools", "grounding"],

  "recommend-laptop-hybrid-work": ["reasoning", "uncertainty", "constraints"],
  "recommend-air-purifier-baby-pets": ["constraints", "uncertainty", "tools"],
  "recommend-crm-plan-small-team": ["reasoning", "planning", "tools"],
  "recommend-headphones-commute-calls": ["constraints", "planning", "tools"],
  "recommend-running-watch-marathon": ["constraints", "grounding", "tools"],
  "recommend-coffee-machine-office": ["reasoning", "tools", "planning"],
  "recommend-monitor-design-code": ["constraints", "planning", "tools"],
  "recommend-stroller-city-travel": ["uncertainty", "constraints", "grounding"],
  "recommend-mattress-back-pain": ["uncertainty", "planning", "constraints"],
  "recommend-projector-classroom-portable": ["planning", "tools", "constraints"],
  "recommend-robot-vacuum-pet-hair": ["planning", "constraints", "reasoning"],
  "recommend-office-chair-long-sit": ["reasoning", "constraints", "grounding"],
};

export function getTaskIndex(locale: Locale): IndexedTask[] {
  const t = translate(locale);
  const core = getProbes(locale);
  const changes: Record<Change, string> = {
    add: t("Add", "新增"),
    replace: t("Replace", "替换"),
    remove: t("Remove", "撤销"),
    no_match: t("No match", "无解"),
    partial: t("Partial match", "部分匹配"),
  };
  const categories = locale === "zh" ? zhCategoryLabels : categoryLabels;
  const byCatalog = casesFor(locale).map<IndexedTask>((task) => {
    const probes = core.filter((probe) => probe.taskId === task.id);
    const category = task.turns[0].target.category;
    const items = catalog.filter((item) => item.category === category);
    const hasNoMatch = task.turns.some(
      ({ target }) =>
        !items.some(
          (item) =>
            item.price <= target.maxPrice && target.tags.every((tag) => item.tags.includes(tag)),
        ),
    );
    const devFocus: Skill[] = ["memory", "constraints", "tools", "grounding", "reasoning"];
    if (hasNoMatch) devFocus.push("uncertainty");
    return {
      id: task.id,
      title: task.title,
      domain: probes.length ? "core" : "dev",
      skills: probes.length
        ? skillIds.filter((skill) => probes.some((probe) => probe.skills.includes(skill)))
        : devFocus,
      tags: [categories[category], changes[task.change]],
      prompts: task.turns.map((step) => step.prompt),
      probes,
      rubric: probes.length
        ? t("Match every active condition or return NONE.", "满足所有生效条件，无解时返回 NONE。")
        : t(
            "Review query updates, tool results and the final selection in Studio.",
            "在工作台核对查询更新、工具返回与最终选择。",
          ),
    };
  });
  const open = getBenchmarkTasks(locale).map<IndexedTask>((task) => {
    if (!focus[task.id] || !(task.category in getDomains(locale))) {
      throw new Error(`Missing skill annotation for ${task.id}`);
    }
    return {
      id: task.id,
      title: task.title,
      domain: task.category as Domain,
      skills: ["memory", ...focus[task.id]],
      tags: task.tags,
      prompts: [task.initialPrompt, ...task.followUpTurns],
      probes: [],
      rubric: task.evaluationRubric.scoringNotes,
    };
  });
  return [
    ...byCatalog.filter((task) => task.domain === "core"),
    ...byCatalog.filter((task) => task.domain === "dev"),
    ...open,
  ];
}

export function getCoverage(tasks: IndexedTask[], domain: Domain, skill?: Skill) {
  return tasks.filter((task) => task.domain === domain && (!skill || task.skills.includes(skill)));
}
