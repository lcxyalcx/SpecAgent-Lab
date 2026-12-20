import type { RouteArm, Price } from "../../src/lib/suite/adaptive-types";
import { keep, type Task } from "../graded/tasks";
import { parseRequest } from "../graded/verify";
import { arms as old } from "../graded/panel";

export const air = "GLM-4.5-AirX",
  glm = "GLM-5.2",
  max = "Qwen3.8-Max",
  flash = "Qwen3.8-Flash";
const z = "https://docs.z.ai/guides/overview/pricing";
const q = "https://www.alibabacloud.com/help/en/model-studio/qwen3-8-";
export const prices: Record<string, Price> = {
  [air]: { input: 1.1, output: 4.5, url: z },
  [glm]: { input: 1.4, output: 4.4, url: z },
  [flash]: { input: 0.113, output: 0.382, url: q + "flash" },
  [max]: { input: 1.65, output: 4.951, url: q + "max" },
};
export const arms: RouteArm[] = [
  ...old.map((a) => ({
    ...a,
    kind: a.models.length === 1 ? ("single" as const) : ("v1" as const),
    compact: false,
  })),
  ...[air, glm, max].map((m) => ({
    id: m + "-compact",
    name: m + " · Compact",
    models: [m],
    kind: "single" as const,
    compact: true,
  })),
  ...[false, true].flatMap((compact) => {
    const suffix = compact ? "-compact" : "",
      label = compact ? " · Compact" : "";
    return [
      {
        id: "direct" + suffix,
        name: "Level only" + label,
        models: [max, glm],
        kind: "direct" as const,
        compact,
      },
      {
        id: "adaptive" + suffix,
        name: "Adaptive" + label,
        models: [air, max, glm],
        kind: "v2" as const,
        compact,
      },
    ];
  }),
];

type Wire = { role: string; content: string }[];
type Parsed = ReturnType<typeof parseRequest>;
type Choice = { model: string; finish: string; answer: string | null };
export function compactInput(t: Parsed): Wire {
  const { items, fees, level, after: r } = t;
  const tr = (en: string, zh: string) => (t.lang === "zh" ? zh : en);
  const kit = level === "L3",
    easy = level === "L1";
  const rule = kit
    ? tr(
        "Pick one A and one B. Sum capacities and prices. Add shipping once per store. Days=max.",
        "A、B各选一件，容量和价格求和，每店运费只收一次，天数取最大。",
      )
    : tr("Pick one item.", "选一件。");
  const format = kit
    ? tr("Only ID-ID (A then B), or NONE if impossible.", "只答A组编号-B组编号，无解答NONE。")
    : tr("Return ID only, or NONE if impossible.", "只答编号，无解答NONE。");
  const table = items.map((i) =>
    (easy
      ? [i.id, i.price, i.days, i.capacity]
      : [i.id, i.store, kit ? i.price : i.price + fees[i.store], i.days, i.capacity]
    ).join(" "),
  );
  const header = easy
    ? tr("ID price days capacity", "编号 价格 天数 容量")
    : kit
      ? tr("ID store price days capacity", "编号 店 价格 天数 容量")
      : tr("ID store total days capacity", "编号 店 总价 天数 容量");
  const shipping = kit
    ? [
        tr("Shipping ", "店运费 ") +
          Object.entries(fees)
            .map(([k, v]) => k + "=" + v)
            .join(" "),
      ]
    : [];
  const constraints =
    tr("Capacity >= ", "容量至少 ") +
    r.capacity +
    (easy
      ? ""
      : tr(", total <= ", "，总价不超过 ") +
        r.budget +
        tr(", days <= ", "，天数不超过 ") +
        r.days +
        tr(", exclude store ", "，排除店铺 ") +
        r.banned);
  const rank =
    r.priority === "cost"
      ? tr("Minimize total price, then days, then ID.", "按总价、天数、编号依次从小到大选。")
      : tr("Minimize days, then total price, then ID.", "按天数、总价、编号依次从小到大选。");
  return [
    { role: "system", content: rule + " " + format },
    { role: "user", content: [...shipping, header, ...table, constraints, rank].join("\n") },
  ];
}
export function route(input: Wire, arm: RouteArm) {
  const t = parseRequest(input);
  const first =
    arm.kind === "single" || arm.kind === "v1"
      ? arm.models[0]
      : t.level === "L3"
        ? glm
        : arm.kind === "v2" && t.level === "L1" && t.change === "capacity"
          ? air
          : max;
  return { first, t, input: arm.compact ? compactInput(t) : input };
}
export type Reason = "terminal" | "kept" | "unfinished" | "abstention" | "invalid" | "dominated";
export function check(
  t: Pick<Task, "level" | "items" | "after" | "fees">,
  arm: RouteArm,
  c: Choice,
  capacityPair: readonly [string, string] = [air, max],
): { next?: string; reason: Reason } {
  const next =
    arm.kind === "v1" ? arm.models[1] : arm.kind === "v2" && c.model === capacityPair[0] ? capacityPair[1] : undefined;
  if (!next) return { reason: "terminal" };
  if (c.finish !== "stop") return { next, reason: "unfinished" };
  if (c.answer === "NONE") {
    if (
      arm.kind === "v2" &&
      t.level === "L1" &&
      t.items.every((i) => i.capacity < t.after.capacity)
    )
      return { reason: "kept" };
    return { next, reason: "abstention" };
  }
  if (!c.answer || !keep(t, c.answer)) return { next, reason: "invalid" };
  if (arm.kind === "v2") {
    if (t.level !== "L1") throw Error("Unexpected capacity check");
    const chosen = t.items.find((x) => x.id === c.answer)!;
    // Stop at the first counterexample. Never select or pass an alternative to the fallback.
    for (const item of t.items) {
      if (item.capacity < t.after.capacity) continue;
      const byPrice = item.price - chosen.price,
        byDays = item.days - chosen.days;
      const cmp = (t.after.priority === "cost" ? byPrice : byDays) || byPrice || byDays;
      if (cmp < 0 || (!cmp && item.id < chosen.id)) return { next, reason: "dominated" };
    }
  }
  return { reason: "kept" };
}
