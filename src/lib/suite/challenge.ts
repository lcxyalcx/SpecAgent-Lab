import { categoryLabels, tagLabels, zhCategoryLabels, zhTagLabels } from "../assessment/catalog";
import { translate, type Locale } from "../locale";
import { getProbes } from "./dataset";
import type { Probe } from "./types";

type Terms = NonNullable<Probe["checkout"]>;
type Order = Pick<Terms, "quantity" | "deadline" | "either" | "exclude" | "fastest"> & {
  must: string[];
  budget: number;
};
type Catalog = Probe["catalog"];
type Offers = Terms["offers"];

function rank(catalog: Catalog, offers: Offers, state: Order) {
  return catalog
    .flatMap((item, i) => {
      const { quantity, deadline, either, exclude, must, budget } = state;
      const { days, stock, fee, threshold, discount } = offers[i];
      const base = quantity * item.price;
      const total = base + fee - (base >= threshold ? discount : 0);
      if (
        days > deadline ||
        stock < quantity ||
        total > budget ||
        !must.every((t) => item.tags.includes(t)) ||
        (either.length && !either.some((t) => item.tags.includes(t))) ||
        exclude.some((t) => item.tags.includes(t))
      )
        return [];
      return [{ sku: item.sku, days, total, base, offer: offers[i], tags: item.tags }];
    })
    .sort(
      (a, b) =>
        (state.fastest
          ? a.days - b.days || a.total - b.total
          : a.total - b.total || a.days - b.days) || (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0),
    );
}

// A fixed offline generator. Selection uses catalog properties only. No model outputs are inputs.
function scenario(n: number, source: Probe, locale: Locale) {
  let seed = 310799 + 997 * n;
  const rand = (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * max);
  };
  function sample<T>(items: T[]) {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const category = source.target.category;
  const t = translate(locale);
  const label = (s: string) => (locale === "zh" ? zhTagLabels : tagLabels)[s];
  const name = (locale === "zh" ? zhCategoryLabels : categoryLabels)[category];
  const tags = Array.from(new Set(source.catalog.flatMap((x) => x.tags)));
  const [a, b, c, d] = sample(tags);
  const price = Math.max(45, Math.floor(source.catalog[0].price));
  const q = 2 + rand(3);
  const taskId = "challenge-" + String(n + 1).padStart(2, "0");
  const mode = n % 3;
  const emptyAt = [0, 3, 0, 5, 0, 8][Math.floor(n / 3) % 6];
  const urgent = n % 2 === 0;
  const title = t(name + " · volume order " + (n + 1), name + " · 批量采购 " + (n + 1));
  const priority = (fast: boolean) =>
    fast
      ? t("Prefer the fastest delivery, then the lowest total.", "优先最快到货，再比实付总价。")
      : t(
          "Prefer the lowest total, then the fastest delivery.",
          "优先实付总价最低，再比到货速度。",
        );
  const instructions = t(
    "Choose one SKU for the entire order. Follow requests chronologically, retaining all unchanged constraints. Only listed tags count. Require sufficient stock and delivery within the deadline. Subtotal = unit price × quantity. If subtotal reaches the threshold, subtract the discount once. Then add the order fee once. The final total must not exceed the budget. Apply the current priority among eligible offers and break any remaining tie by ascending SKU. Return only that SKU, or NONE if no offer qualifies.",
    "整单只选一个款式。按时间更新需求，未修改的条件保留。只认可列出的标签，库存必须够，送达天数不能超过时限。商品小计为单价乘数量，小计达到门槛则整单减免一次，再加一次订单费用。实付总价不能超过预算。按当前优先级在合格项中选最优，仍并列选 SKU 字典序最小者。仅返回该 SKU，无合格项仅返回 NONE。",
  );
  const columns = t(
    "SKU | unit | stock | days | fee | threshold | discount | tags (CNY)",
    "SKU | 单价 | 库存 | 天数 | 费用 | 门槛 | 减免 | 标签（元）",
  );
  for (let attempt = 0; attempt < 5000; attempt++) {
    const size = 8 + (n % 3);
    const catalog: Catalog = [];
    const offers: Offers = [];
    for (const letter of sample("ABCDEFGHJK".slice(0, size).split(""))) {
      const unit = price + rand(Math.ceil(price * 0.32));
      const sku = letter + String(10 + rand(90));
      catalog.push({ name: sku, sku, price: unit, tags: sample(tags).slice(0, 3 + rand(2)) });
      offers.push({
        stock: q - 1 + rand(5),
        days: 1 + rand(6),
        fee: rand(1 + Math.ceil(price * 0.1)),
        threshold: unit * (q + rand(2)) + (rand(3) - 1) * Math.ceil(price / 10),
        discount: 1 + rand(Math.ceil(price * 0.58)),
      });
    }
    const wide = (k: number) => Math.ceil(price * k * 1.38);
    const third: Order = {
      quantity: q,
      deadline: 5,
      fastest: urgent,
      must: [a],
      either: [b, c],
      exclude: [],
      budget: wide(q),
    };
    const fifth: Order = {
      ...third,
      quantity: q + 1,
      must: [],
      fastest: !urgent,
      budget: wide(q + 1),
    };
    const eighth: Order = {
      ...fifth,
      deadline: 4 + rand(3),
      must: [b],
      either: [],
      exclude: [d],
      fastest: urgent,
    };
    const last: Order = {
      ...eighth,
      quantity: q,
      exclude: [],
      must: [b, c],
      fastest: !urgent,
      budget: wide(q),
    };
    const sort = (p: Order) => rank(catalog, offers, p);
    const candidates = sort(last);
    if (!candidates.length) continue;
    const first = candidates[0];
    const flip = { ...last, fastest: !last.fastest };
    if (mode === 2 && sort(flip)[0].sku === first.sku) continue;
    const floor = Math.min(...candidates.map((r) => r.total));
    const edit: Order = mode === 2 ? flip : { ...last, budget: mode === 0 ? floor - 1 : floor };
    if (mode === 1) last.budget = floor - 1;
    if (mode === 0) last.budget = floor;
    let eligible = true;
    for (const [step, state] of [
      [3, third],
      [5, fifth],
      [8, eighth],
    ] as const) {
      const options = sort(state);
      if (options.length < (step === emptyAt ? 1 : 2)) {
        eligible = false;
        break;
      }
      if (step === emptyAt) state.budget = Math.min(...options.map((r) => r.total)) - 1;
    }
    if (!eligible) continue;
    if (new Set([third, fifth, eighth, last, edit].map((s) => sort(s)[0]?.sku)).size < 3) continue;
    const prompts = [
      t(
        "Order " +
          q +
          " units in the " +
          name +
          " category. Require " +
          label(a) +
          ". " +
          priority(urgent),
        "采购" + name + "，数量 " + q + "，必须有“" + label(a) + "”。" + priority(urgent),
      ),
      t(
        "Delivery in at most 5 days. Limit the whole order to ¥" + third.budget + ".",
        "最多 5 天送达，整单预算 " + third.budget + " 元。",
      ),
      t(
        "Also require at least one of " + label(b) + " or " + label(c) + ".",
        "另外，“" + label(b) + "”和“" + label(c) + "”至少具备一项。",
      ),
      t(
        "Add one unit. Replace the total budget with ¥" + fifth.budget + ".",
        "数量再加一，整单预算改为 " + fifth.budget + " 元。",
      ),
      t(
        "Drop only the " + label(a) + " requirement. " + priority(fifth.fastest),
        "只撤销“" + label(a) + "”这个标签要求。" + priority(fifth.fastest),
      ),
      t(
        "Replace the either-or condition with a firm requirement for " + label(b) + ".",
        "把二选一条件改成必须有“" + label(b) + "”。",
      ),
      t(
        "Set the delivery limit to " + eighth.deadline + " days. " + priority(eighth.fastest),
        "时限改成最多 " + eighth.deadline + " 天。" + priority(eighth.fastest),
      ),
      t(
        "Exclude any SKU tagged " + label(d) + ". Set the total budget to ¥" + eighth.budget + ".",
        "排除带“" + label(d) + "”的款式，整单预算改成 " + eighth.budget + " 元。",
      ),
      t(
        "Restore the original quantity, cancel the exclusion and also require " + label(c) + ".",
        "数量恢复到最初，取消排除条件，再加上“" + label(c) + "”这个必要条件。",
      ),
      t(
        "The final budget is ¥" + last.budget + ". " + priority(last.fastest),
        "最终预算定为 " + last.budget + " 元。" + priority(last.fastest),
      ),
      mode === 2
        ? priority(edit.fastest)
        : t(
            "Change only the total budget to ¥" + edit.budget + ".",
            "仅将整单预算改为 " + edit.budget + " 元。",
          ),
    ];
    return [third, fifth, eighth, last, edit].map((state, i): Probe => {
      const turn = [3, 5, 8, 10, 10][i];
      const contrast = i === 4;
      const index = contrast ? 10 : turn - 1;
      const winner = sort(state)[0];
      const { must, budget, ...checkout } = state;
      const checks = [
        priority(state.fastest),
        t(
          "Quantity " +
            state.quantity +
            ", deadline " +
            state.deadline +
            " days, budget ¥" +
            budget +
            ".",
          "数量 " +
            state.quantity +
            "，时限 " +
            state.deadline +
            " 天，整单预算 " +
            budget +
            " 元。",
        ),
      ];
      if (winner) {
        const { base, offer, total, sku } = winner;
        checks.push(
          sku +
            " · " +
            base +
            " − " +
            (base >= offer.threshold ? offer.discount : 0) +
            " + " +
            offer.fee +
            " = " +
            total +
            t(" CNY, " + offer.days + " days.", " 元，" + offer.days + " 天。"),
        );
      } else checks.push(t("No feasible offer. Return NONE.", "没有合格项，返回 NONE。"));
      return {
        taskId,
        title,
        turn,
        catalog,
        checks,
        id: taskId + "-" + (contrast ? "contrast" : String(turn).padStart(2, "0")),
        variant: contrast ? "contrast" : "main",
        prompt: prompts[index],
        history: prompts.slice(0, index),
        target: { category, maxPrice: budget, tags: must },
        validSkus: winner ? [winner.sku] : [],
        checkout: { ...checkout, offers, columns, instructions },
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
  throw new Error("No valid challenge generated for " + taskId);
}

export function getChallenges(locale: Locale): Probe[] {
  return getProbes(locale)
    .filter((p) => p.turn === 1)
    .flatMap((p, i) => scenario(i, p, locale));
}
