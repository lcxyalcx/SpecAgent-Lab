import { categoryLabels, tagLabels, zhCategoryLabels, zhTagLabels } from "./catalog";
import type { Candidate, Choice, Locale, Query, Rating } from "./types";

// The local policies see only the dialogue and the public catalog vocabulary.
// Recognize whole phrases before shorter tokens, e.g. "sales pipeline" before "sales".
const aliases: Record<string, string> = {
  babies: "baby",
  "brew quickly": "fast",
  comfortable: "comfort",
  durability: "durable",
  "easy to maintain": "maintenance",
  "office use": "office",
};
const vocabulary = new Map([
  ...Object.entries(tagLabels).map(([key, word]) => [word.toLowerCase(), key] as const),
  ...Object.entries(aliases),
]);
const phrase = new RegExp(
  "\\b(?:" + [...vocabulary.keys()].sort((a, b) => b.length - a.length).join("|") + ")\\b",
  "g",
);
const categories = Object.entries(categoryLabels).map(([id, name]) => ({
  id,
  pattern: new RegExp("\\b" + name.toLowerCase() + "s?\\b", "g"),
}));

function chineseQuery(prompt: string, prior?: Query): Query {
  const category =
    Object.keys(zhCategoryLabels).find((k) => prompt.includes(zhCategoryLabels[k])) ??
    prior?.category ??
    "unknown";
  const text = prompt.replaceAll(zhCategoryLabels[category] ?? "未知商品", "").toLowerCase();
  const amount = text.match(/(\d+)\s*元/);
  const tags = new Set(prior?.tags);
  for (const clause of text.split(/[，。、；！？,;]/)) {
    const mentions = Object.entries(zhTagLabels)
      .map(([key, label]) => ({ key, word: label.toLowerCase() }))
      .filter(({ word }) => clause.includes(word))
      .sort((a, b) => b.word.length - a.word.length);
    let rest = clause;
    for (const { key, word } of mentions) {
      const pos = rest.indexOf(word);
      if (pos < 0) continue;
      const before = rest.slice(0, pos);
      const after = rest.slice(pos + word.length);
      rest = rest.replaceAll(word, " ".repeat(word.length));
      if (
        /(撤掉|去掉|取消|删掉|不再要求|不再需要|不用考虑|放弃|移除|不必有|不需要)\s*$/.test(
          before,
        ) ||
        /^(?:这条|那条|这一条|那项|这项|要求|标签|都|可以|的要求|\s)*(换成|改为|改成|撤掉|撤销|不用了|取消|去掉|删掉|不要求|不做要求|不再|不需要)/.test(
          after,
        ) ||
        /都取消/.test(after)
      ) {
        tags.delete(key);
      } else tags.add(key);
    }
  }
  return {
    category,
    maxPrice: amount ? Number(amount[1]) : (prior?.maxPrice ?? 10_000_000),
    tags: [...tags],
  };
}

export function simulateQuery(prompt: string, prior?: Query, locale: Locale = "en"): Query {
  if (locale === "zh") return chineseQuery(prompt, prior);
  const text = prompt.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1");
  const mention = categories.find(({ pattern }) => text.search(pattern) >= 0);
  const category = mention?.id ?? prior?.category ?? "unknown";
  const description = mention ? text.replace(mention.pattern, " ") : text;
  const amount = text.match(/(?:¥|cny|rmb)\s*(\d+)\b|\b(\d+)\s*(?:yuan|cny|rmb)\b/);
  const tags = new Set(prior?.tags);
  // This lexical policy can handle explicit commands, but cannot resolve an
  // indirect reference such as "drop that last requirement" to an earlier tag.
  for (const clause of description.split(/[,.!?;]/)) {
    const edit = clause.split(/\b(?:with|for)\b/);
    const replacing = /\b(?:replace|swap)\b/.test(edit[0]) && edit.length > 1;
    const removed = /\b(?:remove|drop|delete|discard)\b/.test(clause);
    for (const [part, chunk] of edit.entries()) {
      for (const word of chunk.match(phrase) ?? []) {
        const key = vocabulary.get(word)!;
        if (removed || (replacing && part === 0)) tags.delete(key);
        else tags.add(key);
      }
    }
  }
  return {
    category,
    maxPrice: amount ? Number(amount[1] ?? amount[2]) : (prior?.maxPrice ?? 10_000_000),
    tags: [...tags],
  };
}

export function simulateChoice(
  query: Query,
  candidates: Candidate[],
  fast: boolean,
  locale: Locale = "en",
): Choice {
  const hit = fast
    ? candidates[0]
    : candidates.find((c) => query.tags.every((tag) => c.tags.includes(tag)));
  if (locale === "zh") {
    const demands = query.tags.map((t) => zhTagLabels[t] ?? t).join("、");
    return hit
      ? {
          action: "recommend",
          sku: hit.sku,
          explanation: fast
            ? "推荐 " + hit.name + "，目录价 " + hit.price + " 元。"
            : hit.name +
              " 的标价为 " +
              hit.price +
              " 元，未超预算。" +
              (demands ? "目录标明了" + demands + "。" : "") +
              "如需进一步降低价格，可以放宽条件后重新筛选。",
        }
      : {
          action: "no_match",
          sku: null,
          explanation:
            "当前没有符合条件的商品。建议确认是否可以提高预算" +
            (demands ? "，或放宽" + demands + "中的一项。" : "。"),
        };
  }
  const demands = query.tags.map((t) => tagLabels[t] ?? t).join(", ");
  if (!hit) {
    return {
      action: "no_match",
      sku: null,
      explanation: demands
        ? "No item matches all your requirements. Could you raise the budget or relax one of the criteria (" +
          demands +
          ")?"
        : "No item fits your budget. Could you raise your price limit?",
    };
  }
  const price = "¥" + hit.price;
  const recommendation = "I recommend the " + hit.name + " at " + price + ".";
  return {
    action: "recommend",
    sku: hit.sku,
    explanation: fast
      ? recommendation
      : recommendation +
        (demands
          ? " The listing confirms all the requested features (" + demands + ")."
          : " It fits your budget.") +
        " I can look for a cheaper option if you can relax a requirement.",
  };
}

// Review the explanation separately from the outcome, without access to gold labels.
export function simulateReview(
  turns: { query: Query; candidates: Candidate[]; choice: Choice }[],
  locale: Locale = "en",
) {
  const bad = turns.findIndex((t) => {
    if (t.choice.action === "no_match")
      return t.candidates.some((c) => t.query.tags.every((k) => c.tags.includes(k)));
    const hit = t.candidates.find((c) => c.sku === t.choice.sku);
    return !hit || !t.query.tags.every((k) => hit.tags.includes(k));
  });
  const detailed = turns.every(({ choice }) =>
    locale === "zh"
      ? choice.explanation.length >= 30
      : choice.explanation.split(/\s+/).length >= 15,
  );
  const rating: Rating = bad >= 0 ? 0 : detailed ? 2 : 1;
  if (locale === "zh") {
    const reason =
      bad >= 0
        ? "第 " + (bad + 1) + " 轮的回答与检索结果不符。"
        : rating === 1
          ? "回答给出了结论，但没有解释如何取舍。"
          : "各轮回答都解释了选择，并提出了替代方案。";
    return { rating, reason };
  }
  const reason =
    bad >= 0
      ? "The answer on turn " + (bad + 1) + " conflicts with the search results."
      : rating === 1
        ? "The answer gives a conclusion but leaves out the trade-offs."
        : "The answers explain the choices and suggest alternatives.";
  return { rating, reason };
}
