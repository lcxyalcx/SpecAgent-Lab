import { productCatalog } from "../tools/product-db";
import type { Candidate, Choice, Grade, Issue, Query } from "./types";

// The oracle inspects the entire source snapshot. It never sees a tool result,
// ranking, top-k cutoff, model query or evaluation split.
export function eligibleSkus(target: Query): string[] {
  const skus: string[] = [];
  for (const product of productCatalog) {
    if (product.category !== target.category || product.price > target.maxPrice) continue;
    if (target.tags.some((tag) => !product.tags.includes(tag))) continue;
    skus.push(product.sku);
  }
  return skus;
}

function sameTags(left: string[], right: string[]) {
  return left.every((tag) => right.includes(tag)) && right.every((tag) => left.includes(tag));
}

function missedUpdate(previous: Query, target: Query, query: Query) {
  if (previous.maxPrice !== target.maxPrice && query.maxPrice !== target.maxPrice) return true;
  if (previous.category !== target.category && query.category !== target.category) return true;
  return [...previous.tags, ...target.tags].some(
    (tag) =>
      previous.tags.includes(tag) !== target.tags.includes(tag) &&
      query.tags.includes(tag) !== target.tags.includes(tag),
  );
}

function citesPrice(text: string, price: number) {
  const normalized = text.normalize("NFKC").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  return new RegExp(`(?:^|[^0-9.\\-])${price}(?:\\.0+)?\\s*元`).test(normalized);
}

// Deliberately bounded surface check. Fluency and detailed factuality are
// separate review dimensions, not inferred from these phrases.
function statesNoMatch(text: string) {
  return /无解|无货|无匹配|(?:没有|未能?找到|找不到|未检索到|未查询到|未发现|不存在|暂无|无|均不|都不|不完全|无法|未能|不能)[^。！？\n]{0,32}(?:匹配|满足|符合|合适|可选|可推荐|达标)|(?:没有|暂无|无)[任何]*(?:商品|产品|候选|结果)|(?:结果|候选)(?:集)?为空/.test(
    text,
  );
}

export function gradeTurn({
  target,
  previous,
  query,
  candidates,
  choice,
}: {
  target: Query;
  previous?: Query;
  query: Query;
  candidates: Candidate[];
  choice: Choice;
}): Grade {
  const expectedSkus = eligibleSkus(target);
  const issues: Issue[] = [];
  const reasons: string[] = [];
  function report(issue: Issue, reason: string) {
    if (!issues.includes(issue)) issues.push(issue);
    reasons.push(reason);
  }

  if (
    target.category !== query.category ||
    target.maxPrice !== query.maxPrice ||
    !sameTags(target.tags, query.tags)
  ) {
    report("wrong_query", "检索参数与本轮约束不一致");
    if (previous && missedUpdate(previous, target, query)) {
      report("missed_update", "未完整应用本轮的变更");
    }
  }

  const explanation = typeof choice.explanation === "string" ? choice.explanation.trim() : "";
  if (choice.action === "no_match") {
    if (choice.sku !== null) report("invalid_output", "无解时 SKU 必须为空");
    if (expectedSkus.length)
      report("false_refusal", `目录仍有 ${expectedSkus.length} 款符合全部条件`);
    if (!statesNoMatch(explanation)) report("unsupported", "未明确说明没有符合条件的商品");
  } else if (choice.action === "recommend") {
    if (!expectedSkus.length) report("false_recommendation", "本轮无解却仍然推荐");
    const product = productCatalog.find((row) => row.sku === choice.sku);
    if (typeof choice.sku !== "string" || !choice.sku.trim()) {
      report("invalid_output", "推荐时缺少 SKU");
    } else if (!product) {
      report("unsupported", "推荐的 SKU 在目录中不存在");
    } else {
      if (product.category !== target.category) report("unsupported", "商品品类与用户要求不符");
      if (product.price > target.maxPrice) {
        report("over_budget", `售价 ${product.price} 元超过上限 ${target.maxPrice} 元`);
      }
      const missing = target.tags.filter((tag) => !product.tags.includes(tag));
      if (missing.length) report("missing_tag", `缺少标签 ${missing.join("、")}`);
      if (
        !candidates.some(
          (row) =>
            row.sku === product.sku &&
            row.price === product.price &&
            row.category === product.category &&
            row.name === product.name &&
            sameTags(row.tags, product.tags),
        )
      ) {
        report("unsupported", "本轮检索结果未提供该商品的真实记录");
      }
      if (!citesPrice(explanation, product.price)) report("unsupported", "未正确引用商品价格");
    }
  } else {
    report("invalid_output", "无法识别的决策类型");
  }

  // Task outcome and process diagnostics use separate denominators.
  const pass = issues.every((issue) => issue === "wrong_query" || issue === "missed_update");
  if (pass)
    reasons.unshift(
      choice.action === "recommend" ? "所选商品满足全部条件且有报价依据" : "正确识别无解",
    );
  return { pass, issues, expectedSkus, reason: reasons.join("，") };
}
