import { categoryLabels, zhCategoryLabels } from "../assessment/catalog";
import { translate, type Locale } from "../locale";
import type { Probe } from "./types";

const categories = [
  "laptop",
  "audio",
  "stroller",
  "wearable",
  "robot-vacuum",
  "mattress",
  "air-purifier",
  "software",
];
const stores = "XYZ";
type Item = { id: string; shop: number; price: number; days: number; weight: number };
type Shop = { fee: number; threshold: number; discount: number };
type Order = {
  budget: number;
  deadline: number;
  capacity: number;
  maxStores: number;
  must: number;
  ban: string;
  speed: boolean;
  excluded: number;
};

function baskets(lines: Item[][], shops: Shop[]) {
  const combinations: Item[][] = lines.reduce<Item[][]>(
    (list, row) => list.flatMap((prev) => row.map((x) => [...prev, x])),
    [[]],
  );
  return combinations.map((items) => {
    const sku = items.map((x) => x.id[1]).join("");
    const costs = shops.map((shop, i) => {
      const sum = items.filter((x) => x.shop === i).reduce((s, x) => s + x.price, 0);
      const off = sum >= shop.threshold ? shop.discount : 0;
      return { sum, off, net: sum ? sum - off + shop.fee : 0 };
    });
    const used = costs.map((x) => x.sum > 0);
    return {
      sku,
      costs,
      used,
      count: used.filter(Boolean).length,
      price: costs.reduce((v, x) => v + x.net, 0),
      days: Math.max(...items.map((x) => x.days)),
      weight: items.reduce((s, x) => s + x.weight, 0),
    };
  });
}
type Basket = ReturnType<typeof baskets>[number];
function violations(b: Basket, o: Order) {
  const failures: string[] = [];
  if (b.price > o.budget) failures.push("over_budget");
  if (b.days > o.deadline) failures.push("late_delivery");
  if (b.weight > o.capacity) failures.push("over_capacity");
  if (b.count > o.maxStores) failures.push("too_many_stores");
  if (o.must !== -1 && !b.used[o.must]) failures.push("required_store");
  if (o.excluded !== -1 && b.used[o.excluded]) failures.push("excluded_store");
  if (o.ban && b.sku.startsWith(o.ban)) failures.push("incompatible_pair");
  return failures;
}

function scenario(n: number, locale: Locale) {
  const t = translate(locale);
  const tier = Math.floor(n / 8);
  const groups = tier < 2 ? 3 : 4;
  const size = [3, 4, 4, 5][tier];
  const category = categories[n % 8];
  const name = (locale === "zh" ? zhCategoryLabels : categoryLabels)[category];
  const taskId = "frontier-" + String(n + 1).padStart(2, "0");
  const title = t(name + " kit · " + groups + " groups", name + "套装 · " + groups + " 组选配");
  let seed = 0x38b927 + 5101 * n;
  function rand(n: number) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  }
  const priority = (speed: boolean) =>
    speed
      ? t("Prioritize earliest arrival, then lowest cost.", "优先整套最早送达，其次总价最低。")
      : t("Prioritize lowest cost, then earliest arrival.", "优先总价最低，其次整套最早送达。");
  const instructions = t(
    "Select one option from each numbered group. Keep all requirements unless changed. For each used store, sum its prices. If this reaches its threshold subtract its discount once, then add its fee once. Add store totals for the whole cost. Arrival is the maximum days. Load is the sum of load units. All limits are inclusive. Apply the latest priority to feasible kits. Resolve remaining ties by alphabetically smallest code. Return ONLY the letters of the chosen options in group order without spaces or digits, or NONE if infeasible.",
    "每个编号组恰选一项。未变更的条件保留。每家下单店铺分别计算，店内商品小计达到该店门槛时减免一次，再加一次该店费用。各店实付之和为总价。整套到货取最慢天数，载荷取各项之和。所有上限都可取等号。在可行组合中按最新优先级选择，仍并列取字母序最小的组合码。只输出按组号顺序连接的选项字母，不加空格和数字。无解只输出 NONE。",
  );
  // Stratify by catalog size and intervention before sampling any responses.
  const mode = (n + tier) % 4;
  const restore = (Math.floor(n / 4) + tier) % 2 === 1;
  for (let attempt = 0; attempt < 1500; attempt++) {
    const shops: Shop[] = Array.from({ length: 3 }, () => ({
      fee: 9 + rand(25),
      threshold: 160 + rand(85),
      discount: 25 + rand(54),
    }));
    const lines = Array.from({ length: groups }, (_, i) => {
      const offset = rand(3);
      return Array.from({ length: size }, (_, j) => ({
        id: i + 1 + "ABCDE"[j],
        shop: (offset + j) % 3,
        price: 70 + rand(72),
        days: 1 + rand(6),
        weight: 1 + rand(8),
      }));
    });
    const choices = baskets(lines, shops);
    const feasible = (o: Order) =>
      choices
        .filter((x) => !violations(x, o).length)
        .sort(
          (a, b) =>
            (o.speed
              ? a.days - b.days || a.price - b.price
              : a.price - b.price || a.days - b.days) ||
            (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0),
        );
    const initial: Order = {
      budget: groups * 134,
      deadline: 5,
      capacity: groups * 5,
      maxStores: 3,
      must: -1,
      ban: "",
      speed: false,
      excluded: -1,
    };
    const early = feasible(initial);
    if (early.length < 4) continue;
    const middle: Order = {
      ...initial,
      ban: early[0].sku.slice(0, 2),
      must: rand(3),
      maxStores: 2,
      deadline: 6,
      capacity: groups * 5 - 2,
      speed: restore,
    };
    const mid = feasible(middle);
    if (mid.length < 2) continue;
    const final: Order = {
      ...middle,
      must: -1,
      capacity: initial.capacity,
      deadline: initial.deadline,
      budget: groups * 124,
      speed: mode !== 0 && restore,
    };
    const options = feasible(final);
    if (options.length < 3 || options[0].sku === mid[0].sku) continue;
    const best = options[0];
    const edit = { ...final };
    if (mode === 0) {
      final.budget = best.price - (restore ? 1 : 0);
      edit.budget = best.price - (restore ? 0 : 1);
    } else if (mode === 1) edit.speed = !final.speed;
    else if (mode === 2) {
      edit.capacity = best.weight - 1;
    } else {
      const used = best.used.flatMap((yes, i) => (yes ? [i] : []));
      edit.excluded = used[rand(used.length)];
    }
    if (mode !== 0 && (!feasible(edit).length || feasible(edit)[0].sku === best.sku)) continue;
    const promptEdit =
      mode === 0
        ? t(
            "Change only the budget to ¥" + edit.budget + ".",
            "只将预算改为 " + edit.budget + " 元。",
          )
        : mode === 1
          ? priority(edit.speed)
          : mode === 2
            ? t(
                "Change only the load limit to " + edit.capacity + ".",
                "只将载荷上限改为 " + edit.capacity + "。",
              )
            : t(
                "Do not buy anything from store " + stores[edit.excluded] + ".",
                "不能从 " + stores[edit.excluded] + " 店购买任何商品。",
              );
    const prompts = [
      t(
        "Assemble a " + name + " kit. " + priority(false),
        "采购一套" + name + "设备。" + priority(false),
      ),
      t(
        "It must arrive within " + initial.deadline + " days.",
        "到货最多 " + initial.deadline + " 天。",
      ),
      t(
        "Budget ¥" + initial.budget + " for the kit including fees.",
        "整套含费用预算 " + initial.budget + " 元。",
      ),
      t(
        "Total load may not exceed " + initial.capacity + ".",
        "总载荷最多 " + initial.capacity + "。",
      ),
      t(
        "Options 1" + middle.ban[0] + " and 2" + middle.ban[1] + " cannot be used together.",
        "1" + middle.ban[0] + " 与 2" + middle.ban[1] + " 不能同时选。",
      ),
      t(
        "Use at most two stores and include store " +
          stores[middle.must] +
          ". Delivery within six days now.",
        "最多用两家店，其中必须有 " + stores[middle.must] + " 店。到货放宽到六天。",
      ),
      t(
        "Lower the load limit by two. " + priority(middle.speed),
        "载荷上限下调 2。" + priority(middle.speed),
      ),
      t(
        "Remove the mandatory store. Keep the two-store limit and the incompatibility.",
        "取消指定店铺要求，保留最多两家和不兼容限制。",
      ),
      t(
        "Restore the original delivery and load limits. " + priority(final.speed),
        "时限和载荷上限都恢复到最初的数值。" + priority(final.speed),
      ),
      t("Set the total budget to ¥" + final.budget + ".", "总预算定为 " + final.budget + " 元。"),
      promptEdit,
    ];
    const table = [
      t("Store | fee | threshold | discount (CNY)", "店 | 费用 | 门槛 | 减免（元）"),
      ...shops.map((s, i) => [stores[i], s.fee, s.threshold, s.discount].join(" ")),
      t("Group+letter | store | price | days | load", "组号+字母 | 店 | 价格 | 天数 | 载荷"),
      ...lines.flat().map((x) => [x.id, stores[x.shop], x.price, x.days, x.weight].join(" ")),
    ].join("\n");
    return [initial, middle, final, edit].map((order, k): Probe => {
      const turn = [4, 7, 10, 10][k];
      const contrast = k === 3;
      const idx = turn - Number(!contrast);
      const ok = feasible(order);
      const winner = ok[0];
      const checks = [
        t(
          ok.length + " of " + choices.length + " kits meet all constraints.",
          choices.length + " 种组合中有 " + ok.length + " 种满足全部约束。",
        ),
        priority(order.speed),
      ];
      if (winner) {
        winner.costs.forEach(({ sum, off, net }, i) => {
          if (sum)
            checks.push(stores[i] + " · " + sum + " − " + off + " + " + shops[i].fee + " = " + net);
        });
        checks.push(
          winner.sku +
            " · ¥" +
            winner.price +
            t(
              ", " + winner.days + " days, load " + winner.weight + ".",
              "，" + winner.days + " 天，载荷 " + winner.weight + "。",
            ),
        );
      } else {
        const min = feasible({ ...order, budget: Infinity, speed: false })[0];
        checks.push(
          t(
            "NONE. Cheapest otherwise feasible kit costs ¥" + min.price + ".",
            "NONE。满足其他条件的最低价为 " + min.price + " 元。",
          ),
        );
      }
      return {
        taskId,
        title,
        turn,
        id: taskId + "-" + (contrast ? "contrast" : String(turn).padStart(2, "0")),
        history: prompts.slice(0, idx),
        prompt: prompts[idx],
        variant: contrast ? "contrast" : "main",
        target: { category, maxPrice: order.budget, tags: [] },
        bundle: { instructions, table },
        checks,
        validSkus: winner ? [winner.sku] : [],
        catalog: choices.map((b) => ({
          sku: b.sku,
          name: b.sku,
          price: b.price,
          tags: violations(b, order),
        })),
        skills: [
          "instructions",
          "grounding",
          "memory",
          "constraints",
          "reasoning",
          ...(!winner ? ["uncertainty" as const] : []),
        ],
      };
    });
  }
  throw new Error("Unsatisfied Frontier constraints: " + taskId);
}

export function getFrontier(locale: Locale): Probe[] {
  return Array.from({ length: 32 }, (_, i) => scenario(i, locale)).flat();
}
