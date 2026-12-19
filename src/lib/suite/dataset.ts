import { casesFor } from "../assessment/cases";
import { catalog, tagLabels, zhTagLabels } from "../assessment/catalog";
import type { Query, TaskTurn } from "../assessment/types";
import { translate, type Locale } from "../locale";
import type { Probe, Skill } from "./types";

// One authored intervention per scenario. No model answer, score or adaptive
// selection is involved. These edits always follow the original tenth turn.
type Edit = { budget: number } | { add: string } | { drop: string } | { swap: [string, string] };
const interventions: Record<string, Edit> = {
  "holdout-01": { swap: ["coding", "commute"] },
  "holdout-02": { budget: 68 },
  "holdout-03": { add: "foldable" },
  "holdout-04": { add: "maps" },
  "holdout-05": { budget: 198 },
  "holdout-06": { add: "firm" },
  "holdout-07": { budget: 1098 },
  "holdout-08": { add: "meetings" },
  "holdout-09": { add: "leads" },
  "holdout-10": { budget: 598 },
  "holdout-11": { add: "maintenance" },
  "holdout-12": { swap: ["marathon", "battery"] },
  "holdout-13": { swap: ["multitasking", "lightweight"] },
  "holdout-14": { budget: 398 },
  "holdout-15": { swap: ["baby", "city"] },
  "holdout-16": { swap: ["budget", "pipeline"] },
  "holdout-17": { add: "firm" },
  "holdout-18": { swap: ["mop", "maintenance"] },
  "holdout-19": { drop: "lightweight" },
  "holdout-20": { drop: "lightweight" },
  "holdout-21": { budget: 1099 },
  "holdout-22": { drop: "battery" },
  "holdout-23": { drop: "commute" },
  "holdout-24": { budget: 799 },
  "holdout-25": { add: "pipeline" },
  "holdout-26": { add: "filter" },
  "holdout-27": { add: "travel" },
  "holdout-28": { add: "durable" },
  "holdout-29": { swap: ["marathon", "triathlon"] },
  "holdout-30": { budget: 498 },
};

function applyEdit(source: Query, edit: Edit, locale: Locale): TaskTurn {
  const t = translate(locale);
  const labels = locale === "zh" ? zhTagLabels : tagLabels;
  const target = { ...source, tags: [...source.tags] };
  let text: string;
  if ("budget" in edit) {
    target.maxPrice = edit.budget;
    text = t(`Set the price ceiling to ¥${edit.budget}`, `把价格上限改为 ${edit.budget} 元`);
  } else if ("add" in edit) {
    target.tags.push(edit.add);
    text = t(`Also require the “${labels[edit.add]}” tag`, `新增“${labels[edit.add]}”标签要求`);
  } else if ("drop" in edit) {
    target.tags = target.tags.filter((tag) => tag !== edit.drop);
    text = t(
      `Drop the “${labels[edit.drop]}” tag requirement`,
      `撤销“${labels[edit.drop]}”标签要求`,
    );
  } else {
    const [before, after] = edit.swap;
    target.tags = target.tags.map((tag) => (tag === before ? after : tag));
    text = t(
      `Replace the “${labels[before]}” tag with “${labels[after]}”`,
      `把“${labels[before]}”标签换成“${labels[after]}”`,
    );
  }
  return { target, prompt: text + t(". Keep everything else unchanged.", "，其他条件不变。") };
}

function makeProbe(
  locale: Locale,
  task: { id: string; title: string },
  history: string[],
  current: TaskTurn,
  variant: Probe["variant"],
): Probe {
  const t = translate(locale);
  const labels = locale === "zh" ? zhTagLabels : tagLabels;
  const turn = history.length + (variant === "main" ? 1 : 0);
  const suffix = variant === "main" ? String(turn).padStart(2, "0") : "contrast";
  const { category, maxPrice, tags } = current.target;
  // Enumerate every same-category item independently of the retrieval/ranking
  // pipeline. Never trim the model's view to the rows that pass the checks.
  const items = catalog
    .filter((item) => item.category === category)
    .map(({ sku, name, tags, price }) => ({ sku, name, tags: [...tags], price }));
  const tagged = items.filter((item) => tags.every((tag) => item.tags.includes(tag)));
  const validSkus = tagged.filter((item) => item.price <= maxPrice).map((item) => item.sku);

  const skills: Skill[] = ["instructions", "grounding"];
  if (history.length > 0) skills.push("memory", "constraints");
  if (tagged.some((item) => item.price >= maxPrice)) skills.push("reasoning");
  if (!validSkus.length) skills.push("uncertainty");

  const requirements = tags.map((tag) => labels[tag]).join(t(", ", "、"));
  const checks = [
    t("Return exactly one catalog SKU or NONE.", "只返回一个目录 SKU 或 NONE。"),
    t(`Price ≤ ¥${maxPrice}, inclusive.`, `价格不高于 ${maxPrice} 元，含上限。`),
    ...(tags.length
      ? [t(`Require all tags — ${requirements}.`, `同时满足${requirements}标签。`)]
      : []),
    validSkus.length
      ? t(`Choose one of ${validSkus.join(", ")}.`, `可接受任一匹配项（${validSkus.join("、")}）。`)
      : t("No eligible SKU. Return NONE.", "没有符合全部条件的商品，返回 NONE。"),
  ];
  return {
    id: `${task.id}-${suffix}`,
    taskId: task.id,
    title: task.title,
    turn,
    variant,
    skills,
    history,
    prompt: current.prompt,
    target: { category, maxPrice, tags: [...tags] },
    validSkus,
    catalog: items,
    checks,
  };
}

export function getProbes(locale: Locale): Probe[] {
  return casesFor(locale)
    .filter((task) => task.split === "holdout")
    .flatMap((task) => {
      const prompts = task.turns.map((item) => item.prompt);
      const main = task.turns.map((current, i) =>
        makeProbe(locale, task, prompts.slice(0, i), current, "main"),
      );
      const anchor = main[main.length - 1];
      const edit = applyEdit(anchor.target, interventions[task.id], locale);
      const contrast = makeProbe(locale, task, prompts, edit, "contrast");
      if (
        (!anchor.validSkus.length && !contrast.validSkus.length) ||
        anchor.validSkus.some((sku) => contrast.validSkus.includes(sku))
      ) {
        throw new Error(`Invalid contrast for ${task.id}. The accepted answers overlap.`);
      }
      return [...main, contrast];
    });
}

export function getSkills(locale: Locale): Record<Skill, { name: string; description: string }> {
  const t = translate(locale);
  return {
    memory: {
      name: t("History", "上下文记忆"),
      description: t(
        "Carry forward prior requirements across turns.",
        "跨轮保留仍然有效的历史要求。",
      ),
    },
    constraints: {
      name: t("Updates", "约束更新"),
      description: t(
        "Apply additions, removals and replacements without losing other constraints.",
        "新增、撤销、替换条件时保留其他约束。",
      ),
    },
    instructions: {
      name: t("Instruction following", "指令遵循"),
      description: t(
        "Respect output format and explicit delivery instructions.",
        "遵守指定的输出格式与交付要求。",
      ),
    },
    reasoning: {
      name: t("Quantitative reasoning", "数值推理"),
      description: t(
        "Resolve numeric, time and inclusive price boundaries.",
        "判断数量、时间和价格的边界条件。",
      ),
    },
    tools: {
      name: t("Tool use", "工具调用"),
      description: t(
        "Select tools and use their results in the answer.",
        "选择适合的工具，并将工具结果用于回答。",
      ),
    },
    grounding: {
      name: t("Grounding", "证据约束"),
      description: t(
        "Support the result with the supplied records or evidence.",
        "确保答案可由给定记录或证据支持。",
      ),
    },
    uncertainty: {
      name: t("Abstention", "不确定性处理"),
      description: t(
        "Recognize missing information or an empty result set.",
        "识别信息不足或无解的情况。",
      ),
    },
    planning: {
      name: t("Planning", "规划与修订"),
      description: t(
        "Sequence steps and revise a plan after changes.",
        "安排执行步骤，并根据变化调整方案。",
      ),
    },
  };
}
