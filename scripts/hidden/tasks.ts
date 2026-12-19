import { randomInt } from "node:crypto";

export const groups = ["budget", "priority", "capacity", "store", "rollback"] as const;
type Item = { shop: number; price: number; days: number; load: number };
type Store = { fee: number; threshold: number; off: number };
type Limits = { budget: number; days: number; load: number; speed: boolean; exclude: number };
type Order = { items: Item[][]; stores: Store[]; ban: string; limits: Limits };
export type Task = {
  id: string;
  lang: "zh" | "en";
  group: (typeof groups)[number];
  size: 625 | 1024;
  order: Order;
  previous: Limits;
  required: number;
  gold: string;
};
const shops = "XYZ",
  letters = "ABCDE";
function assess(order: Order, code: string) {
  const totals = [0, 0, 0];
  let days = 0,
    load = 0;
  if (code.length !== order.items.length || code.startsWith(order.ban)) return;
  for (let i = 0; i < code.length; i++) {
    const x = order.items[i][letters.indexOf(code[i])];
    if (!x || x.shop === order.limits.exclude) return;
    totals[x.shop] += x.price;
    days = Math.max(days, x.days);
    load += x.load;
  }
  if (totals.every(Boolean)) return;
  const price = totals.reduce((s, a, i) => {
    const k = order.stores[i];
    return s + (a === 0 ? 0 : a + k.fee - (a >= k.threshold ? k.off : 0));
  }, 0);
  if (price > order.limits.budget || days > order.limits.days || load > order.limits.load) return;
  return { code, days, price, load, totals };
}
type Choice = NonNullable<ReturnType<typeof assess>>;
function compare(speed: boolean, a: Choice, b: Choice) {
  return (
    (speed ? a.days - b.days || a.price - b.price : a.price - b.price || a.days - b.days) ||
    (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)
  );
}
// This local check sees only the current constraints and neighbours of the draft.
// A cheaper feasible kit two or more edits away can still be missed.
export function acceptDraft(order: Order, answer: string) {
  const code = answer.trim(),
    draft = assess(order, code);
  if (!draft) return false;
  for (let i = 0; i < code.length; i++) {
    for (const c of letters.slice(0, order.items[i].length)) {
      if (c === code[i]) continue;
      const alt = assess(order, code.slice(0, i) + c + code.slice(i + 1));
      if (alt && compare(order.limits.speed, alt, draft) < 0) return false;
    }
  }
  return true;
}

// Classification after collection. The dispatcher only uses acceptDraft.
export function rejectedBecause(order: Order, answer: string, finish: string) {
  if (finish !== "stop") return "incomplete";
  const s = answer.trim();
  if (s === "NONE") return "none";
  if (
    s.length !== order.items.length ||
    Array.from(s).some((c, i) => !letters.slice(0, order.items[i].length).includes(c))
  )
    return "invalid";
  if (!assess(order, s)) return "infeasible";
  if (acceptDraft(order, s)) throw Error("Expected a rejected draft");
  return "improvable";
}

function sample(
  group: Task["group"],
  size: Task["size"],
  lang: Task["lang"],
  infeasible: boolean,
): Omit<Task, "id"> {
  const n = size === 625 ? 4 : 5,
    width = size === 625 ? 5 : 4;
  let codes = [""];
  for (let i = 0; i < n; i++)
    codes = codes.flatMap((s) => Array.from(letters.slice(0, width), (c) => s + c));
  for (let trial = 0; trial < 5000; trial++) {
    const stores = Array.from({ length: 3 }, () => ({
      fee: 8 + randomInt(30),
      threshold: 164 + randomInt(111),
      off: 35 + randomInt(49),
    }));
    const items = Array.from({ length: n }, () => {
      const start = randomInt(3);
      return Array.from({ length: width }, (_, j) => ({
        shop: (start + j) % 3,
        price: 68 + randomInt(75),
        days: 1 + randomInt(6),
        load: 1 + randomInt(8),
      }));
    });
    const base = { budget: n * 130, days: 5, load: n * 5, speed: !!randomInt(2), exclude: -1 };
    const order: Order = { items, stores, ban: "-", limits: base };
    const best = (o: Order) =>
      codes
        .map((c) => assess(o, c))
        .filter((x): x is Choice => !!x)
        .sort((a, b) => compare(o.limits.speed, a, b));
    const all = best(order);
    if (all.length < 10) continue;
    order.ban = all[0].code.slice(0, 2);
    const previous = { ...base };
    if (group === "rollback") {
      previous.days = 6;
      previous.load -= 3;
    }
    if (group === "budget") previous.speed = false;
    const before = best({ ...order, limits: previous });
    if (before.length < 5) continue;
    const first = before[0];
    const limits = { ...previous };
    switch (group) {
      case "priority":
        limits.speed = !previous.speed;
        break;
      case "capacity":
        limits.load = first.load - 1;
        break;
      case "store": {
        const used = [0, 1, 2].filter((i) => first.totals[i] > 0);
        limits.exclude = used[randomInt(used.length)];
        break;
      }
      case "rollback":
        limits.days = 5;
        limits.load = n * 5;
        break;
      case "budget":
        previous.budget = first.price - (infeasible ? 0 : 1);
        limits.budget = first.price - (infeasible ? 1 : 0);
        break;
    }
    order.limits = limits;
    const after = best(order);
    if (group !== "budget" && (after.length < 4 || first.code === after[0].code)) continue;
    const gold = after[0]?.code ?? "NONE";
    return { lang, group, size, order, previous, required: randomInt(3), gold };
  }
  throw Error("No valid instance");
}

export function generate() {
  const rows: Omit<Task, "id">[] = [];
  for (const lang of ["zh", "en"] as const)
    for (const size of [625, 1024] as const)
      for (const group of groups)
        for (let i = 0; i < 5; i++) {
          const none = group === "budget" && i < ((lang === "zh") === (size === 625) ? 3 : 2);
          rows.push(sample(group, size, lang, none));
        }
  for (let i = rows.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
  return rows.map((row, i): Task => ({ ...row, id: "H" + String(i + 1).padStart(3, "0") }));
}

export function messages({ lang, group, order, previous, required }: Task) {
  const { items, stores, limits, ban } = order;
  const t = (en: string, zh: string) => (lang === "zh" ? zh : en);
  const priority = (speed: boolean) =>
    speed
      ? t("Earliest arrival, then lowest cost.", "优先最早送达，其次总价最低。")
      : t("Lowest cost, then earliest arrival.", "优先总价最低，其次最早送达。");
  const budget = (n: number) => t("Budget " + n + ".", "总预算 " + n + " 元。");
  const instructions = t(
    "Choose one option per numbered group. Carry forward all unchanged requirements. For each used store sum its prices, subtract its discount once if the subtotal reaches its threshold, then add its fee once. Total cost sums those payments. Arrival is the maximum days, load is summed. Limits are inclusive. Follow the final priorities among feasible kits, then break ties by alphabetically smallest code. Return only the final letters in group order without spaces, or NONE if infeasible.",
    "每组恰选一项，保留未改的要求。每家下单店铺分别汇总商品价，达到门槛减免一次，最后加一次该店费用。总价为各店实付之和。到货取最大天数，载荷取总和。上限可取等号。在可行组合中按最终优先级选，仍并列取字母序最小者。只输出最终选项字母，按组号顺序连接，不加空格，无解只输出 NONE。",
  );
  const last = {
    budget: budget(limits.budget),
    priority: priority(limits.speed),
    capacity: t("Load limit now " + limits.load + ".", "载荷上限改为 " + limits.load + "。"),
    store: t(
      "Exclude store " + shops[limits.exclude] + ".",
      "禁止从 " + shops[limits.exclude] + " 店购买。",
    ),
    rollback: t(
      "Restore both the original delivery and load limits.",
      "到货时限与载荷上限均恢复到最初的数值。",
    ),
  }[group];
  const turns = [
    priority(!previous.speed),
    t("Delivery within 5 days.", "5 天内送达。"),
    t("Maximum load " + items.length * 5 + ".", "载荷最多 " + items.length * 5 + "。"),
    budget(items.length * 140),
    t(
      "Never combine 1" + ban[0] + " with 2" + ban[1] + ".",
      "1" + ban[0] + " 与 2" + ban[1] + " 不能同时选。",
    ),
    t(
      "At most two stores, including " + shops[required] + ".",
      "最多用两家店，必须包括 " + shops[required] + " 店。",
    ),
    t("Allow 6 days. Reduce load limit by 3.", "时限放宽到 6 天，载荷上限下调 3。"),
    t("Drop the mandatory store. Keep the two-store cap.", "取消指定店铺的要求，仍限两家。") +
      " " +
      priority(previous.speed),
    (group === "rollback"
      ? ""
      : t("Restore the original delivery and load limits. ", "到货时限和载荷上限恢复最初值。")) +
      budget(previous.budget),
    last,
  ];
  const table = [
    t("Store fee threshold discount (CNY)", "店 费用 门槛 减免（元）"),
    ...stores.map((s, i) => [shops[i], s.fee, s.threshold, s.off].join(" ")),
    t("Group+letter store price days load", "组号+字母 店 价格 天数 载荷"),
    ...items.flatMap((row, i) =>
      row.map((x, j) =>
        [String(i + 1) + letters[j], shops[x.shop], x.price, x.days, x.load].join(" "),
      ),
    ),
    "",
    ...turns.map((s, i) => i + 1 + ". " + s),
  ];
  return [
    { role: "system", content: instructions },
    { role: "user", content: table.join("\n") },
  ];
}
