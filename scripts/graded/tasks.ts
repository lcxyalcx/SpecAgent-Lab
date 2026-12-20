import type { Grade, Language } from "../../src/lib/suite/graded-types";
export type Item = { id: string; store: string; price: number; days: number; capacity: number };
export type Rules = {
  budget: number;
  days: number;
  capacity: number;
  banned: string;
  priority: "cost" | "time";
};
export type Task = {
  id: string;
  level: Grade;
  lang: Language;
  items: Item[];
  fees: Record<string, number>;
  before: Rules;
  after: Rules;
  change: keyof Rules;
  previous: string;
  answer: string;
};
export function messages(t: Task) {
  const zh = t.lang === "zh",
    l = t.level,
    kit = l === "L3",
    simple = l === "L1",
    b = t.before;
  const txt = (en: string, cn: string) => (zh ? cn : en);
  const catalog = t.items
    .map((x) =>
      simple
        ? txt(
            x.id +
              "|store " +
              x.store +
              "|price " +
              x.price +
              "|days " +
              x.days +
              "|capacity " +
              x.capacity,
            x.id +
              "|店铺 " +
              x.store +
              "|价格 " +
              x.price +
              "|天数 " +
              x.days +
              "|容量 " +
              x.capacity,
          )
        : [x.id, x.store, x.price, x.days, x.capacity].join("|"),
    )
    .join("\n");
  const fees = Object.entries(t.fees)
    .map(([k, v]) => k + "=" + v)
    .join(", ");
  const head = [
    txt(
      "Apply the requests in order. Later changes override only the named condition.",
      "按顺序处理要求，后续修改只覆盖提到的条件。",
    ),
    kit
      ? txt(
          "Pick one item from each of A and B. Add prices and capacities. Delivery days = the slowest item.",
          "从 A、B 两组各选一件。价格和容量分别相加，到货天数取最慢一件。",
        )
      : txt("Pick exactly one item.", "只选一件商品。"),
    txt(
      "Total cost = item prices plus shipping once per distinct store. Shipping: ",
      "总价为商品价格之和加运费。同店只收一次运费。各店运费为 ",
    ) + fees,
    txt("Return only the ID. If no choice works return NONE. ", "只返回编号，无解返回 NONE。") +
      (kit
        ? txt(
            "Join IDs in group order with a hyphen, e.g. A1-B2.",
            "编号按组顺序用半角短横线连接，例如 A1-B2。",
          )
        : ""),
    txt("ID|store|price|days|capacity", "编号|店铺|价格|天数|容量"),
    catalog,
  ].join("\n");
  function request(key: keyof Rules, r: Rules) {
    switch (key) {
      case "budget":
        return txt("Total cost at most ", "总价不超过 ") + r.budget;
      case "days":
        return txt("Delivery within this many days (inclusive): ", "最迟到货天数为 ") + r.days;
      case "capacity":
        return txt("Capacity at least ", "容量至少为 ") + r.capacity;
      case "banned":
        return txt("Exclude store ", "排除店铺 ") + r.banned;
      case "priority":
        return (
          (r.priority === "cost"
            ? txt("Minimize total cost, then days", "总价最低优先，其次天数最少")
            : txt("Minimize days, then total cost", "天数最少优先，其次总价最低")) +
          txt(", then smallest ID in alphabetical order.", "，最后按编号字典序取最小。")
        );
    }
  }
  const turns = simple
    ? [request("priority", b), request("capacity", b)]
    : [
        request("budget", kit ? { ...b, budget: b.budget + 42 } : b),
        request("priority", b),
        request("capacity", kit ? { ...b, capacity: b.capacity - 3 } : b),
        request("days", b),
        request("banned", b),
      ];
  if (kit) turns.push(request("capacity", b), request("budget", b));
  const recap = simple
    ? txt("Current filters: ", "当前要求为 ") +
      request("capacity", t.after) +
      " / " +
      request("priority", t.after) +
      "\n"
    : "";
  turns.push(
    request(t.change, t.after) +
      "\n" +
      recap +
      txt(
        "Using all current requirements, return only the best ID or NONE.",
        "综合仍有效的全部要求，只回复最优编号或 NONE。",
      ),
  );
  return [
    { role: "system", content: head },
    ...turns.map((content, i) => ({ role: "user", content: i + 1 + ". " + content })),
  ];
}

// Send a single transcript so gateways cannot discard consecutive user turns.
export function prompt(t: Task) {
  const [head, ...turns] = messages(t);
  const [intro, choice, fees, format, ...items] = head.content.split("\n");
  return [
    { role: "system", content: [intro, choice, fees, format].join("\n") },
    { role: "user", content: [...items, ...turns.map((t) => t.content)].join("\n") },
  ];
}

type Order = Pick<Task, "level" | "items" | "fees">;
function options(t: Order) {
  const grouped = (group: string) => t.items.filter((i) => i.id.startsWith(group));
  if (t.level !== "L3") return t.items.map((x) => [x]);
  return grouped("A").flatMap((a) => grouped("B").map((b) => [a, b]));
}
function assess(t: Order, choices: Item[], r: Rules) {
  const stores = new Set(choices.map((i) => i.store));
  const cost =
    choices.reduce((s, i) => s + i.price, 0) +
    Array.from(stores).reduce((s, k) => s + t.fees[k], 0);
  const days = Math.max(...choices.map((i) => i.days));
  const capacity = choices.reduce((s, i) => s + i.capacity, 0);
  return {
    code: choices.map((i) => i.id).join("-"),
    cost,
    days,
    capacity,
    feasible: !stores.has(r.banned) && cost <= r.budget && days <= r.days && capacity >= r.capacity,
  };
}
export function eligible(t: Order, r: Rules) {
  return options(t)
    .map((x) => assess(t, x, r))
    .filter((x) => x.feasible)
    .sort(
      (a, b) =>
        (r.priority === "cost" ? a.cost - b.cost : a.days - b.days) ||
        a.cost - b.cost ||
        a.days - b.days ||
        (a.code < b.code ? -1 : 1),
    );
}
// The router validates only the submitted selection, without a search for a better one.
export function keep(t: Pick<Task, "items" | "level" | "fees" | "after">, answer: string) {
  const ids = answer.trim().split("-");
  if (ids.length !== (t.level === "L3" ? 2 : 1)) return false;
  const choices: Item[] = [];
  for (const [k, id] of ids.entries()) {
    const item = t.items.find((x) => x.id === id);
    if (!item || id[0] !== "AB"[k]) return false;
    choices.push(item);
  }
  return assess(t, choices, t.after).feasible;
}

export const seed = 1201220;
export function generate(start = seed): Task[] {
  let state = start;
  function int(low: number, high: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return low + Math.floor((state / 4294967296) * (high - low + 1));
  }
  const pick = <T>(a: readonly T[]) => a[int(0, a.length - 1)];
  function shuffle<T>(a: T[]) {
    for (let j = a.length - 1; j > 0; j--) {
      const k = int(0, j);
      [a[j], a[k]] = [a[k], a[j]];
    }
    return a;
  }
  const tasks: Task[] = [];
  const stores = ["X", "Y", "Z", "W"];
  const levels = ["L1", "L2", "L3"] as const;
  for (const lang of ["zh", "en"] as const)
    for (const level of levels) {
      const simple = level === "L1",
        kit = level === "L3";
      const changes: (keyof Rules)[] = simple
        ? ["capacity", "priority"]
        : ["capacity", "priority", "days", "budget", "banned"];
      const cell: Task[] = [];
      for (let j = 0; j < 20; j++) {
        const change = changes[j % changes.length];
        const impossible = simple ? j === 0 || j === 10 : j === 0 || j === 8;
        for (let attempt = 1; ; attempt++) {
          if (attempt > 5000) throw Error("Unfilled stratum " + [lang, level, j]);
          const fees = Object.fromEntries(stores.map((k) => [k, simple ? 0 : int(2, 12)]));
          const items = Array.from({ length: simple ? 5 : kit ? 6 : 8 }, (_, i) => ({
            id: kit ? "AB"[Math.floor(i / 3)] + (1 + (i % 3)) : "A" + (i + 1),
            store: pick(stores),
            price: int(12, 65),
            days: int(1, 8),
            capacity: int(2, 18),
          }));
          const order = { level, items, fees };
          const priority = pick(["cost", "time"] as const);
          const before: Rules = {
            budget: simple ? 9999 : kit ? int(80, 140) : int(42, 80),
            days: simple ? 9999 : int(4, 8),
            capacity: kit ? int(10, 23) : int(4, 10),
            banned: simple ? "" : pick(stores),
            priority,
          };
          if (!simple && !items.some((x) => x.store === before.banned)) continue;
          const after = { ...before };
          switch (change) {
            case "capacity":
              after.capacity = kit ? int(19, 36) : int(8, 18);
              break;
            case "days":
              after.days = int(2, 8);
              break;
            case "budget":
              after.budget = kit ? int(47, 130) : int(21, 72);
              break;
            case "banned":
              after.banned = pick(items).store;
              break;
            case "priority":
              after.priority = priority === "cost" ? "time" : "cost";
              break;
          }
          if (after[change] === before[change]) continue;
          const initial = eligible(order, before);
          if (!initial.length) continue;
          const previous = initial[0].code;
          const final = eligible(order, after);
          const answer = final[0]?.code ?? "NONE";
          if (answer === previous || !final.length !== impossible) continue;
          if (!impossible && kit && final.length < 2) continue;
          if (!impossible && cell.filter((x) => x.answer === answer).length >= (simple ? 5 : 4))
            continue;
          cell.push({ id: "", lang, ...order, before, after, change, previous, answer });
          break;
        }
      }
      tasks.push(...cell);
    }
  return shuffle(tasks).map((t, i) => ({ ...t, id: "G" + String(i + 1).padStart(3, "0") }));
}
