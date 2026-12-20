import type { RouteArm } from "../../src/lib/suite/adaptive-types";
import {
  arms as prior,
  check as oldCheck,
  route as oldRoute,
  max,
  glm,
  air,
  compactInput,
} from "../adaptive/router";
import { parseRequest } from "../graded/verify";

export const arms: RouteArm[] = [
  ...prior.filter((a) => a.kind !== "v1" && !(a.compact && a.id === air + "-compact")),
  { id: "mixed", kind: "mixed", name: "Mixed input", models: [max, glm], compact: false },
  { id: "hybrid", kind: "hybrid", name: "Hybrid", models: [max, glm], compact: false },
];
export const reminders = {
  en: "Check all nine pairs against the latest limits. Count shipping once per store. Compare feasible pairs in the requested order, including ties. Return only the ID pair or NONE.",
  zh: "按最新条件逐一核对九种组合，同一店铺只收一次运费。比较合格组合时注意优先顺序和并列规则。只返回组合编号或 NONE。",
};
type Input = Parameters<typeof oldRoute>[0];
type Parsed = ReturnType<typeof parseRequest>;
type Choice = Parameters<typeof oldCheck>[2];

export function route(input: Input, arm: RouteArm) {
  if (arm.kind !== "mixed" && arm.kind !== "hybrid") return oldRoute(input, arm);
  const t = parseRequest(input);
  return {
    t,
    first: t.level === "L3" ? glm : max,
    input: t.level === "L2" ? compactInput(t) : input,
  };
}

// Verify only the submission. No reference, alternative ID or computed total
// is exposed to the retry. A witness of a better choice suffices to reject.
export function audit(t: Parsed, draft: Choice) {
  if (t.level !== "L3") throw Error("Bundle check requires L3");
  if (draft.finish !== "stop") return "unfinished";
  const answer = draft.answer;
  if (!answer || !/^(?:A[1-3]-B[1-3]|NONE)$/.test(answer)) return "invalid";
  const { items, fees, after: r } = t;
  const left = items.filter((i) => i.id.startsWith("A")),
    right = items.filter((i) => i.id.startsWith("B"));
  function assess(a: Parsed["items"][number], b: Parsed["items"][number]) {
    if (a.store === r.banned || b.store === r.banned || a.capacity + b.capacity < r.capacity)
      return;
    const days = Math.max(a.days, b.days);
    const total = a.price + b.price + fees[a.store] + (a.store === b.store ? 0 : fees[b.store]);
    if (days > r.days || total > r.budget) return;
    const [primary, secondary] = r.priority === "cost" ? [total, days] : [days, total];
    return { primary, secondary, id: a.id + "-" + b.id };
  }
  let selected;
  if (answer !== "NONE") {
    const [x, y] = answer.split("-");
    const a = left.find((i) => i.id === x),
      b = right.find((i) => i.id === y);
    if (!a || !b) return "invalid";
    selected = assess(a, b);
    if (!selected) return "infeasible";
  }
  for (const a of left)
    for (const b of right) {
      const other = assess(a, b);
      if (!other) continue;
      if (!selected) return "abstention";
      const diff = other.primary - selected.primary || other.secondary - selected.secondary;
      if (diff < 0 || (diff === 0 && other.id < selected.id)) return "dominated";
    }
  return "pass";
}
export function check(t: Parsed, arm: RouteArm, c: Choice) {
  if (arm.kind !== "hybrid" || t.level !== "L3") return oldCheck(t, arm, c);
  const reason = audit(t, c);
  return { reason, next: reason === "pass" ? undefined : max };
}
export function retryInput(input: Input, lang: Parsed["lang"]) {
  const [system, user] = input;
  return [system, { ...user, content: user.content + "\n" + reminders[lang] }];
}
