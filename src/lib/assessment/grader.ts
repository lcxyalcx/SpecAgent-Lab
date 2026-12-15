import { productCatalog } from "../tools/product-db";
import { zhTagLabels } from "./catalog";
import type { Candidate, Choice, Grade, Issue, Locale, Query } from "./types";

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
  const normalized = text.normalize("NFKC").replace(/(\d),(?=\d{3}\b)/g, "$1");
  const amount = String(price) + "(?:\\.0+)?";
  const prefix = new RegExp(
    "(?:^|[^\\w.-])(?:CN¥|¥|CNY|RMB)\\s*" + amount + "(?!\\w|[.,]\\d)",
    "i",
  );
  const suffix = new RegExp("(?:^|[^\\w.,-])" + amount + "\\s*(?:yuan|CNY|RMB)\\b", "i");
  return prefix.test(normalized) || suffix.test(normalized);
}

// Bounded English surface checks. A separate review assesses meaning and fluency.
function statesNoMatch(text: string) {
  const words = text.toLowerCase().replaceAll("’", "'");
  return (
    /\bno (?:exact |valid |suitable |available |matching |eligible |viable |full |perfect )*(?:match(?:es)?|items?|products?|options?|results?|candidates?)\b/.test(
      words,
    ) ||
    /\b(?:none|nothing|no [\w-]+s?)\b[^.!?\n]{0,54}\b(?:match(?:es)?|meets?|fits?|satisf(?:y|ies)|qualif(?:y|ies)|offers?|works?)\b/.test(
      words,
    ) ||
    /\b(?:can't|cannot|couldn't|could not|didn't|did not|unable to) (?:find|recommend|identify|locate)\b/.test(
      words,
    ) ||
    /\bthere (?:isn't|is no|aren't any)\b[^.!?\n]{0,48}\b(?:fits?|matches|meets|satisfies|that|within)\b/.test(
      words,
    )
  );
}

function citesChinesePrice(text: string, price: number) {
  const normalized = text.normalize("NFKC").replace(/(\d),(?=\d{3}(?!\d))/g, "$1");
  return new RegExp(`(?:^|[^0-9.\\-])${price}(?:\\.0+)?\\s*元`).test(normalized);
}

// Deliberately bounded surface check. Fluency and detailed factuality are
// separate review dimensions, not inferred from these phrases.
function statesNoChineseMatch(text: string) {
  return /无解|无货|无匹配|(?:没有|未能?找到|找不到|未检索到|未查询到|未发现|不存在|暂无|无|均不|都不|不完全|无法|未能|不能)[^。！？\n]{0,32}(?:匹配|满足|符合|合适|可选|可推荐|达标)|(?:没有|暂无|无)[任何]*(?:商品|产品|候选|结果)|(?:结果|候选)(?:集)?为空/.test(
    text,
  );
}

export function gradeTurn({
  locale = "en",
  target,
  previous,
  query,
  candidates,
  choice,
}: {
  locale?: Locale;
  target: Query;
  previous?: Query;
  query: Query;
  candidates: Candidate[];
  choice: Choice;
}): Grade {
  const zh = locale === "zh";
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
    report(
      "wrong_query",
      zh
        ? "检索条件与用户当前的要求不符。"
        : "The search criteria differ from the user's current requirements.",
    );
    if (previous && missedUpdate(previous, target, query)) {
      report(
        "missed_update",
        zh ? "检索条件漏掉了本轮的变更。" : "The search missed a change the user just made.",
      );
    }
  }

  const explanation = typeof choice.explanation === "string" ? choice.explanation.trim() : "";
  if (choice.action === "no_match") {
    if (choice.sku !== null)
      report(
        "invalid_output",
        zh ? "没有匹配商品时，SKU 必须为空。" : "A no-match response must have a null SKU.",
      );
    if (expectedSkus.length)
      report(
        "false_refusal",
        zh
          ? `目录中有 ${expectedSkus.length} 款商品符合全部要求。`
          : `The catalog contains ${expectedSkus.length} matching ${expectedSkus.length === 1 ? "item" : "items"}.`,
      );
    if (!(zh ? statesNoChineseMatch(explanation) : statesNoMatch(explanation)))
      report(
        "unsupported",
        zh
          ? "回答没有明确说明没有符合条件的商品。"
          : "The answer does not clearly state that no item meets the requirements.",
      );
  } else if (choice.action === "recommend") {
    if (!expectedSkus.length)
      report(
        "false_recommendation",
        zh
          ? "没有符合条件的商品，助手仍给出了推荐。"
          : "The assistant recommended an item even though none qualified.",
      );
    const product = productCatalog.find((row) => row.sku === choice.sku);
    if (typeof choice.sku !== "string" || !choice.sku.trim()) {
      report(
        "invalid_output",
        zh ? "推荐的商品缺少 SKU。" : "The recommendation is missing its SKU.",
      );
    } else if (!product) {
      report(
        "unsupported",
        zh ? "目录中查不到推荐的 SKU。" : "The recommended SKU is missing from the catalog.",
      );
    } else {
      if (product.category !== target.category)
        report(
          "unsupported",
          zh ? "商品品类与用户的要求不符。" : "The product belongs to the wrong category.",
        );
      if (product.price > target.maxPrice) {
        report(
          "over_budget",
          zh
            ? `售价 ${product.price} 元，超过 ${target.maxPrice} 元的预算。`
            : `The price of ¥${product.price} exceeds the ¥${target.maxPrice} limit.`,
        );
      }
      const missing = target.tags.filter((tag) => !product.tags.includes(tag));
      if (missing.length)
        report(
          "missing_tag",
          zh
            ? `商品信息未标明${missing.map((tag) => zhTagLabels[tag] ?? tag).join("、")}。`
            : `The listing lacks ${missing.join(", ")}.`,
        );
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
        report(
          "unsupported",
          zh
            ? "本轮检索结果中没有与目录信息一致的商品记录。"
            : "The search results do not contain a matching catalog record for this item.",
        );
      }
      if (
        !(zh
          ? citesChinesePrice(explanation, product.price)
          : citesPrice(explanation, product.price))
      )
        report(
          "unsupported",
          zh ? "回答没有正确引用商品价格。" : "The answer does not quote the correct price.",
        );
    }
  } else {
    report("invalid_output", zh ? "无法识别回答中的操作。" : "Unknown action.");
  }

  // Task outcome and process diagnostics use separate denominators.
  const pass = issues.every((issue) => issue === "wrong_query" || issue === "missed_update");
  if (pass)
    reasons.unshift(
      choice.action === "recommend"
        ? zh
          ? "商品符合全部条件，报价与目录一致。"
          : "The item meets all requirements and the quoted price matches the listing."
        : zh
          ? "助手正确指出没有符合条件的商品。"
          : "The assistant correctly reported that no item qualifies.",
    );
  return { pass, issues, expectedSkus, reason: reasons.join(zh ? "" : " ") };
}
