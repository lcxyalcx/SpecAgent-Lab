export const QUALITY_GATE_VERSION = "candidate-rules-v1";

type Candidate = {
  user: string;
  priorUsers: readonly string[];
  priorAnswers: readonly string[];
  answer: string;
  toolEvidence: string;
};

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().trim();
const compact = (text: string) => normalize(text).replace(/[\p{P}\p{Z}\s]+/gu, "");
const words = new Intl.Segmenter("zh", { granularity: "word" });
const filler = /^(?:请问|帮我|可以|能否|如何|什么|怎么|是否|需要|希望|还是|如果|这个|那个|我们|你们|一下|建议|请给|给我|关于|一个|一些|please|could|would|should|what|when|which|where|about|does|can|how|the|you|and|for|are|your|with|that|this|my|is|to|it|of|in|do|me)$/;
const acknowledgement = /^(?:好的?|可以|明白了?|知道了|收到|没问题|谢谢|ok(?:ay)?|sure|understood|gotit|thanks)$/;

function missesTopic(user: string, answer: string) {
  const topics = new Set<string>();
  for (const { segment, isWordLike } of words.segment(user)) {
    if (isWordLike && segment.length >= 2 && !filler.test(segment)) topics.add(segment);
  }
  // A short preference or a yes/no question can have a useful one-word reply.
  return topics.size >= 2 && !/^(?:是|否|能|不能|yes|no)$/.test(compact(answer)) &&
    !Array.from(topics).some(term => answer.includes(term));
}

function exceedsBudget(users: string[], answer: string) {
  // Compare only explicitly labelled totals in the same currency.
  const limits = new Map<string, number>();
  const unit = (value: string) => /^(?:元|¥|cny)$/.test(value) ? "cny" : "usd";
  for (const user of users) {
    for (const [, prefix, amount, suffix] of user.matchAll(
      /(?:预算(?:上限)?|限额|最多|不超过|\bbudget(?: of| is)?|\bat most)\s*[:为]?\s*([$¥])?(\d+(?:\.\d+)?)\s*(元|usd|cny)?(?![\d.,]\d|\d|万)/g,
    )) {
      if (prefix || suffix) limits.set(unit(prefix ?? suffix), Number(amount));
    }
  }
  for (const [, prefix, amount, suffix] of answer.matchAll(
    /(?:合计|总价|总计|总费用|\btotal(?: cost)?(?: is)?)\s*[:约为]*\s*([$¥])?(\d+(?:\.\d+)?)\s*(元|usd|cny)?(?![\d.,]\d|\d|万)/g,
  )) {
    if ((prefix || suffix) && Number(amount) > (limits.get(unit(prefix ?? suffix)) ?? Infinity)) return true;
  }
  return false;
}

function contradictsConstraint(users: string[], answer: string) {
  // Check explicit recommendations against short prohibitions. A later explicit
  // opt-in for the same activity supersedes that prohibition.
  const excluded = new Set<string>();
  for (const user of users) {
    for (const [, verb, activity] of user.matchAll(/(不要|避免|禁止|不想|改为|改成|allow |avoid |no )([\p{L}]{2,12})(?=$|[\p{P}\s])/gu)) {
      if (/^(改为|改成|allow )$/.test(verb)) excluded.delete(activity);
      else excluded.add(activity);
    }
  }
  for (const [, action] of answer.matchAll(/(?<!不|不要|不应|never |not )(?:建议|推荐|可以|应该|recommend |choose |take )([\p{L}]{2,24})/gu)) {
    if (Array.from(excluded).some(term => action.startsWith(term))) return true;
  }
  return exceedsBudget(users, answer);
}

// Evaluate only complete binary equalities. Never execute model-supplied text.
function incorrectEquation(answer: string) {
  const text = answer.replace(/\s*([+*/×÷=−-])\s*/g, "$1");
  for (const [, left, op, right, result] of text.matchAll(
    /(?<![\d.+*/×÷=−%-])(\d+(?:\.\d+)?)([+*/×÷−-])(\d+(?:\.\d+)?)=(-?\d+(?:\.\d+)?)(?![\d+*/×÷=−%-]|\.\d)/g,
  )) {
    const a = Number(left), b = Number(right);
    const expected = op === "+" ? a + b : /[-−]/.test(op) ? a - b : /[*×]/.test(op) ? a * b : a / b;
    if (!Number.isFinite(expected) || Math.abs(expected - Number(result)) > 1e-8 * Math.max(1, Math.abs(expected))) return true;
  }
  return false;
}

/** Local risk signals only. A pass does not certify correctness. */
export function checkCandidate(input: Candidate): string[] {
  const user = normalize(input.user);
  const answer = normalize(input.answer);
  const body = compact(answer);
  if (!body) return ["empty_answer"];
  if ([input.user, ...input.priorUsers].some(turn => body === compact(turn))) return ["user_echo"];
  const repeatsAnswer = input.priorAnswers.some(turn => body === compact(turn));
  if (repeatsAnswer && !/^(?:请|麻烦)?(?:重复|再说一遍|原样)|^(?:please )?repeat\b/.test(user)) {
    return ["repeated_answer"];
  }

  const reasons: string[] = [];
  if (acknowledgement.test(body) && /[?？]|请|如何|怎么|为什么|\b(please|why|how|what)\b/.test(user)) {
    reasons.push("insufficient_reply");
  } else if (!repeatsAnswer && !acknowledgement.test(body) && missesTopic(user, answer)) {
    reasons.push("weak_relevance");
  }

  const users = [...input.priorUsers.map(normalize), user];
  const evidence = [...users, normalize(input.toolEvidence)].join("\n");
  if (contradictsConstraint(users, answer)) reasons.push("constraint_conflict");
  if (incorrectEquation(answer)) reasons.push("arithmetic_error");
  const numbers = new Set(evidence.match(/\d+(?:\.\d+)?/g)?.map(Number));
  // Amounts and percentages carry more risk than e.g. a numbered list.
  for (const [, prefix, suffix] of answer.matchAll(/[$¥]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|%|\b(?:usd|cny)\b)/g)) {
    if (!numbers.has(Number(prefix ?? suffix))) {
      reasons.push("unsupported_quantity");
      break;
    }
  }
  return reasons;
}
