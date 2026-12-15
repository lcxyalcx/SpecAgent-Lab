import { categoryLabels, tagLabels } from "./catalog";
import type { Candidate, Choice, Query, Rating } from "./types";

// Local policies have access to user text and the public tool vocabulary only.
// The fast policy trusts the first hit. The balanced one rechecks all tags.
export function simulateQuery(prompt: string, prior?: Query): Query {
  const category =
    Object.keys(categoryLabels).find((k) => prompt.includes(categoryLabels[k])) ??
    prior?.category ??
    "unknown";
  const text = prompt.replaceAll(categoryLabels[category] ?? "未知商品", "").toLowerCase();
  const amount = text.match(/(\d+)\s*元/);
  const tags = new Set(prior?.tags);
  for (const clause of text.split(/[，。、；！？,;]/)) {
    const mentions = Object.entries(tagLabels)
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

export function simulateChoice(query: Query, candidates: Candidate[], fast: boolean): Choice {
  const hit = fast
    ? candidates[0]
    : candidates.find((c) => query.tags.every((tag) => c.tags.includes(tag)));
  const demands = query.tags.map((t) => tagLabels[t] ?? t).join("、");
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

// A visibly separate rule-based stand-in for exercising review UX. Never
// participates in the task pass flag or reads the answer key.
export function simulateReview(turns: { query: Query; candidates: Candidate[]; choice: Choice }[]) {
  const bad = turns.findIndex((t) => {
    if (t.choice.action === "no_match")
      return t.candidates.some((c) => t.query.tags.every((k) => c.tags.includes(k)));
    const hit = t.candidates.find((c) => c.sku === t.choice.sku);
    return !hit || !t.query.tags.every((k) => hit.tags.includes(k));
  });
  const rating: Rating =
    bad >= 0 ? 0 : turns.every((t) => t.choice.explanation.length >= 30) ? 2 : 1;
  const reason =
    bad >= 0
      ? "第 " + (bad + 1) + " 轮的回答与工具证据冲突。"
      : rating === 1
        ? "有简短结论，缺少具体的取舍说明。"
        : "各轮都有较完整说明。";
  return { rating, reason: "本地规则模拟 · " + reason };
}
