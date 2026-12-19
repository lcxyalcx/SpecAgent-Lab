import { checkCandidate } from "./quality-gate";

export const ANSWER_CHECKS_VERSION = "answer-checks-v1";

type Input = Parameters<typeof checkCandidate>[0];
const normalize = (s: string) => s.normalize("NFKC").toLowerCase()
  .replace(/[−–]/g, "-").replace(/(\d),(?=\d{3}(?!\d))/g, "$1").replace(/\*\*/g, "");
const cents = (value: string) => Math.round(Number(value) * 100);

// Compare at the precision actually reported. Exact whole-number sums and
// differences still require equality. Never execute generated expressions.
function agrees(value: number, written: string, rounded: boolean) {
  const decimals = written.split(".")[1]?.length ?? 0;
  const tolerance = rounded ? 0.5 * 10 ** -decimals : 0;
  return Number.isFinite(value) && Math.abs(value - Number(written)) <= tolerance + 1e-9;
}

function equations(text: string, flags: Set<string>) {
  const compact = text.replace(/[ \t]+/g, " ").replace(/ ?([+*/×÷=%≈-]) ?/g, "$1");
  const equality = /(?<![\d.:+*/×÷=%-])(\d+(?:\.\d+)?)(%?)(?:元)?([+*/×÷-])(\d+(?:\.\d+)?)(%?)(?:元)?(?:[×*]100%)?([=≈])(-?\d+(?:\.\d+)?)(%?)(?![\d+*/×÷=%-]|\.\d)/g;
  for (const [, left, lp, op, right, rp, sign, result, pct] of compact.matchAll(equality)) {
    const a = Number(left) / (lp ? 100 : 1);
    const b = Number(right) / (rp ? 100 : 1);
    const value = op === "+" ? a + b : op === "-" ? a - b : /[*×]/.test(op) ? a * b : a / b;
    if (!agrees(value * (pct ? 100 : 1), result, sign === "≈" || !!pct || result.includes("."))) {
      flags.add(pct ? "ratio_mismatch" : "arithmetic_error");
    }
  }
}

// A single explicit fraction or a named numerator/denominator gives a
// checkable reference. Do not infer which cohort or time period to use.
function checkRatio(user: string, answer: string, flags: Set<string>) {
  if (!/比例|百分比|率|占比|percent|ratio|rate/.test(user)) return;
  const fractions = [...user.matchAll(/(?<![\d./-])(\d+)\s*[/÷]\s*(\d+)(?![\d/]|\.\d)/g)];
  const named = (key: RegExp) => [...user.matchAll(key)].map(m => m[1]);
  const numerators = named(/(?:分子|numerator)\s*(?:为|是|is|:|=)?\s*(\d+)(?!\d|\.\d)/g);
  const denominators = named(/(?:分母|denominator)\s*(?:为|是|is|:|=)?\s*(\d+)(?!\d|\.\d)/g);
  const pair = fractions.length === 1 && !numerators.length && !denominators.length
    ? fractions[0].slice(1) : !fractions.length && numerators.length === 1 && denominators.length === 1
      ? [numerators[0], denominators[0]] : null;
  const rates = [...answer.matchAll(/(?<![\d.])(-?\d+(?:\.\d+)?)\s*%/g)];
  if (pair && rates.length === 1 && !/\d+\s*\/\s*\d+\s*(?:日|号)/.test(user) &&
      !agrees(100 * Number(pair[0]) / Number(pair[1]), rates[0][1], true)) {
    flags.add("ratio_mismatch");
  }
}

function checkPayment(users: string[], answer: string, flags: Set<string>) {
  // Only one stated price and one fixed deduction in the same message.
  // Later monetary corrections invalidate the old reference.
  const context = [...users].reverse().find(u => /\d\s*(?:元|折|%)|更正|改为|改成|另加|手续费/.test(u));
  if (context && !/\d\s*(?:%|折)|运费|税费|另加|手续费|每件|单价/.test(context)) {
    const prices = [...context.matchAll(/(?:原价|商品总价|订单总额)\s*[是为:]?\s*(\d+(?:\.\d{1,2})?)\s*元/g)];
    const reductions = [...context.matchAll(/(?:立减|减免|扣减|抵扣|抵|优惠|减去|减了)\s*[了是为:]?\s*(\d+(?:\.\d{1,2})?)\s*元/g)];
    if (prices.length === 1 && reductions.length === 1) {
      const due = cents(prices[0][1]) - cents(reductions[0][1]);
      const paid = /(?<!还需|尚需|无需)(?:实付|实际支付|应付总额|退款总额|全额退款)\s*(?:金额)?\s*[为是:]?\s*(\d+(?:\.\d{1,2})?)\s*元/g;
      for (const [, amount] of answer.matchAll(paid)) {
        if (due >= 0 && cents(amount) !== due) flags.add("amount_mismatch");
      }
    }
  }
  // A labelled sum of exactly two components, with no other amounts.
  const split = /(?:合计|总额|实付|共计)\s*[为是:]?\s*(\d+(?:\.\d{1,2})?)\s*元[, ]*(?:其中|分为|由)([^。;\n]{1,65})(?=[。;\n]|$)/g;
  for (const [, total, parts] of answer.matchAll(split)) {
    const numbers = [...parts.matchAll(/(\d+(?:\.\d{1,2})?)\s*元/g)];
    if (numbers.length === 2 && /和|加|[+、,]/.test(parts) && !/优惠|抵扣|减|剩余|最多|至少|或|含税|等/.test(parts) &&
        cents(numbers[0][1]) + cents(numbers[1][1]) !== cents(total)) flags.add("amount_mismatch");
  }
}

function checkTimes(text: string, flags: Set<string>) {
  // Exact local intervals only. Crossing midnight must be explicit.
  const interval = /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)\s*(?:-|~|至|到|to)\s*(次日|翌日)?\s*([01]?\d|2[0-3]):([0-5]\d)[, (]*(?:共计?|历时|总?时长|用时|合计|duration)?\s*[:为]?\s*(?:(\d+(?:\.\d+)?)\s*(?:小时|hours?))?\s*(?:(\d+)\s*(?:分钟|minutes?))?/g;
  for (const [, h1, m1, next, h2, m2, hours, minutes] of text.replace(/\s+/g, " ").matchAll(interval)) {
    if (!hours && !minutes) continue;
    const elapsed = (Number(h2) - Number(h1)) * 60 + Number(m2) - Number(m1) + (next ? 1440 : 0);
    if (elapsed >= 0 && Math.abs(elapsed - Number(hours ?? 0) * 60 - Number(minutes ?? 0)) > 1e-8) {
      flags.add("duration_mismatch");
    }
  }
}

/** Same bounded, deterministic checks for either model and the final retry.
 * They identify explicit inconsistencies. Passing is not a correctness proof. */
export function checkAnswer(input: Input): string[] {
  const user = normalize(input.user);
  const answer = normalize(input.answer);
  const users = [...input.priorUsers.map(normalize), user];
  const signals = checkCandidate({ ...input, user, answer, priorUsers: users.slice(0, -1) });
  const flags = new Set(signals.filter(s => s !== "unsupported_quantity" && s !== "arithmetic_error"));
  // "42%" or "实付 90 元" may fully answer a short numerical question,
  // even when a word segmenter finds no shared topic.
  if (/算|多少|占比|率|比例|百分比|how much|percent|ratio|calculate/.test(user) &&
      /^(?:实付|结果|答案|约|共计?|约为|应付|合计|比例|总额|总计|总价)?\s*[:是为]?\s*[¥$]?-?\d+(?:\.\d+)?\s*(?:元|%|分钟|小时|usd|cny)?[.!。 ]*$/.test(answer.trim())) {
    flags.delete("weak_relevance");
  }
  equations(answer, flags);
  checkRatio(user, answer, flags);
  checkPayment(users, answer, flags);
  checkTimes(answer, flags);
  // Only flag claimed prices. A new computed total or percentage need not
  // appear verbatim in source data. Previous assistant claims are not sources.
  const evidence = [...users, normalize(input.toolEvidence)].join("\n");
  const known = new Set(evidence.match(/\d+(?:\.\d+)?/g)?.map(Number));
  const quotes = /(?:售价|标价|价格|报价|单价|\bprice)\s*(?:是|为|:|is)?\s*(?:[¥$]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|cny|usd))/g;
  for (const [, prefix, suffix] of answer.matchAll(quotes)) {
    if (!known.has(Number(prefix ?? suffix))) flags.add("unsupported_quantity");
  }
  return Array.from(flags);
}
