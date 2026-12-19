import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryLabels, zhCategoryLabels } from "../src/lib/assessment/catalog";
import { escalate } from "../src/lib/suite/current";
import { getFrontier } from "../src/lib/suite/frontier";
import { grade, messagesFor } from "../src/lib/suite/protocol";
import type { Probe } from "../src/lib/suite/types";

type Locale = "zh" | "en";
type Option = { id: string; store: string; price: number; days: number; load: number };

function parse(line: string, pattern: RegExp) {
  const match = pattern.exec(line);
  assert.ok(match, "Unexpected frontier input " + line);
  return match.slice(1);
}

// Reconstruct both the catalog and the current constraints from the model's text alone.
function decode(text: string, locale: Locale) {
  const zh = locale === "zh";
  const [table, history, ...rest] = text.split("\n\n");
  assert.equal(rest.length, 0);
  const [header, ...lines] = table.split("\n");
  assert.equal(
    header,
    zh ? "店 | 费用 | 门槛 | 减免（元）" : "Store | fee | threshold | discount (CNY)",
  );
  const stores = new Map<string, { fee: number; threshold: number; discount: number }>();
  for (const line of lines.splice(0, 3)) {
    const [store, fee, threshold, discount] = parse(line, /^([XYZ]) (\d+) (\d+) (\d+)$/);
    stores.set(store, {
      fee: Number(fee),
      threshold: Number(threshold),
      discount: Number(discount),
    });
  }
  assert.equal(stores.size, 3);
  assert.equal(
    lines.shift(),
    zh ? "组号+字母 | 店 | 价格 | 天数 | 载荷" : "Group+letter | store | price | days | load",
  );
  const groups: Option[][] = [];
  for (const line of lines) {
    const [id, store, price, days, load] = parse(line, /^([1-4][A-E]) ([XYZ]) (\d+) (\d+) (\d+)$/);
    const group = (groups[Number(id[0]) - 1] ??= []);
    assert.ok(!group.some((option) => option.id === id));
    group.push({ id, store, price: Number(price), days: Number(days), load: Number(load) });
  }

  const turns = history.split("\n").map((line, i) => {
    assert.ok(line.startsWith(i + 1 + ". "));
    return line.slice(line.indexOf(" ") + 1);
  });
  const read = (n: number, en: RegExp, cn: RegExp) => parse(turns[n - 1], zh ? cn : en);
  function priority(value: string) {
    if (
      value ===
      (zh ? "优先总价最低，其次整套最早送达。" : "Prioritize lowest cost, then earliest arrival.")
    )
      return "cost";
    assert.equal(
      value,
      zh ? "优先整套最早送达，其次总价最低。" : "Prioritize earliest arrival, then lowest cost.",
    );
    return "days";
  }
  const [kit, initial] = read(1, /^Assemble a (.+) kit\. (.+)$/, /^采购一套(.+)设备。(.+)$/);
  const labels = zh ? zhCategoryLabels : categoryLabels;
  const category = Object.keys(labels).find((name) => labels[name] === kit);
  assert.ok(category);
  const deadline = Number(
    read(2, /^It must arrive within (\d+) days\.$/, /^到货最多 (\d+) 天。$/)[0],
  );
  const budget = Number(
    read(3, /^Budget ¥(\d+) for the kit including fees\.$/, /^整套含费用预算 (\d+) 元。$/)[0],
  );
  const capacity = Number(
    read(4, /^Total load may not exceed (\d+)\.$/, /^总载荷最多 (\d+)。$/)[0],
  );
  const order = {
    category,
    deadline,
    capacity,
    budget,
    priority: priority(initial),
    storeLimit: stores.size,
    required: "",
    excluded: "",
    forbidden: [] as string[],
  };
  if (turns.length >= 7) {
    order.forbidden = read(
      5,
      /^Options (1[A-E]) and (2[A-E]) cannot be used together\.$/,
      /^(1[A-E]) 与 (2[A-E]) 不能同时选。$/,
    );
    for (const id of order.forbidden) assert.ok(groups.flat().some((item) => item.id === id));
    order.required = read(
      6,
      /^Use at most two stores and include store ([XYZ])\. Delivery within six days now\.$/,
      /^最多用两家店，其中必须有 ([XYZ]) 店。到货放宽到六天。$/,
    )[0];
    order.storeLimit = 2;
    order.deadline = 6;
    order.priority = priority(
      read(7, /^Lower the load limit by two\. (.+)$/, /^载荷上限下调 2。(.+)$/)[0],
    );
    order.capacity -= 2;
  }
  if (turns.length >= 10) {
    read(
      8,
      /^Remove the mandatory store\. Keep the two-store limit and the incompatibility\.$/,
      /^取消指定店铺要求，保留最多两家和不兼容限制。$/,
    );
    order.required = "";
    order.priority = priority(
      read(
        9,
        /^Restore the original delivery and load limits\. (.+)$/,
        /^时限和载荷上限都恢复到最初的数值。(.+)$/,
      )[0],
    );
    order.deadline = deadline;
    order.capacity = capacity;
    order.budget = Number(
      read(10, /^Set the total budget to ¥(\d+)\.$/, /^总预算定为 (\d+) 元。$/)[0],
    );
  }
  if (turns.length === 11) {
    const edit = turns[10];
    if (/预算|budget/.test(edit)) {
      order.budget = Number(
        read(11, /^Change only the budget to ¥(\d+)\.$/, /^只将预算改为 (\d+) 元。$/)[0],
      );
    } else if (/载荷|load/.test(edit)) {
      order.capacity = Number(
        read(11, /^Change only the load limit to (\d+)\.$/, /^只将载荷上限改为 (\d+)。$/)[0],
      );
    } else if (/店|store/.test(edit)) {
      order.excluded = read(
        11,
        /^Do not buy anything from store ([XYZ])\.$/,
        /^不能从 ([XYZ]) 店购买任何商品。$/,
      )[0];
    } else order.priority = priority(edit);
  }
  return { stores, groups, order, turnCount: turns.length };
}

// Count in mixed radix, with each digit selecting an option from its own group.
function enumerate({ stores, groups, order }: ReturnType<typeof decode>) {
  const count = groups.reduce((product, group) => product * group.length, 1);
  return Array.from({ length: count }, (_, index) => {
    const items = groups.map((group) => {
      const selected = group[index % group.length];
      index = Math.floor(index / group.length);
      return selected;
    });
    const sku = items.map((item) => item.id[1]).join("");
    const subtotals = new Map<string, number>();
    let days = 0;
    let load = 0;
    for (const item of items) {
      subtotals.set(item.store, (subtotals.get(item.store) ?? 0) + item.price);
      if (item.days > days) days = item.days;
      load += item.load;
    }
    const charges: string[] = [];
    let cost = 0;
    for (const [store, subtotal] of subtotals) {
      const { fee, threshold, discount } = stores.get(store)!;
      const saved = subtotal < threshold ? 0 : discount;
      const net = subtotal + fee - saved;
      charges.push([store, "·", subtotal, "−", saved, "+", fee, "=", net].join(" "));
      cost += net;
    }
    const issues: string[] = [];
    if (cost > order.budget) issues.push("over_budget");
    if (days > order.deadline) issues.push("late_delivery");
    if (load > order.capacity) issues.push("over_capacity");
    if (subtotals.size > order.storeLimit) issues.push("too_many_stores");
    if (order.required && !subtotals.has(order.required)) issues.push("required_store");
    if (subtotals.has(order.excluded)) issues.push("excluded_store");
    if (
      order.forbidden.length &&
      order.forbidden.every((id) => items.some((item) => item.id === id))
    )
      issues.push("incompatible_pair");
    return { sku, cost, days, load, charges, issues };
  });
}

function verify(probe: Probe, locale: Locale) {
  const messages = messagesFor(probe, locale);
  // Reference fields and precomputed violations must not leak into either message.
  assert.deepEqual(messagesFor({ ...probe, catalog: [] }, locale), messages);
  assert.match(
    messages[0].content,
    locale === "zh"
      ? /达到该店门槛时减免一次，再加一次该店费用。.*最慢天数.*取字母序最小/
      : /reaches its threshold subtract its discount once, then add its fee once.*maximum days.*alphabetically smallest/,
  );
  const parsed = decode(messages[1].content, locale);
  const { order, turnCount } = parsed;
  assert.equal(turnCount, probe.variant === "main" ? probe.turn : 11);
  assert.equal(order.category, probe.target.category);
  assert.equal(order.budget, probe.target.maxPrice);
  const all = enumerate(parsed);
  const feasible = all.filter((option) => !option.issues.length);
  let best = feasible;
  const fields: ("days" | "cost")[] =
    order.priority === "days" ? ["days", "cost"] : ["cost", "days"];
  for (const field of fields) {
    const minimum = Math.min(...best.map((option) => option[field]));
    best = best.filter((option) => option[field] === minimum);
  }
  const winner = best.map((option) => option.sku).sort()[0] ?? "NONE";
  assert.deepEqual(probe.validSkus, winner === "NONE" ? [] : [winner], probe.id);
  const stored = new Map(probe.catalog.map((offer) => [offer.sku, offer]));
  assert.equal(stored.size, all.length);
  assert.equal(probe.catalog.length, all.length);
  const read = (answer: string) => grade(probe, { answer, ms: 1, inputTokens: 1, outputTokens: 1 });
  assert.equal(read("NONE").pass, winner === "NONE");
  for (const { sku, cost, issues } of all) {
    const item = stored.get(sku)!;
    assert.equal(item.price, cost, probe.id + " " + sku);
    assert.deepEqual([...item.tags].sort(), [...issues].sort(), probe.id + " " + sku);
    assert.equal(escalate(probe, sku), turnCount > 5);
    const result = read(sku);
    assert.equal(result.pass, sku === winner);
    const expected = [...issues];
    if (winner === "NONE") expected.push("false_accept");
    if (!expected.length && sku !== winner) expected.push("suboptimal_choice");
    assert.deepEqual(result.issues.sort(), expected.sort(), probe.id + " " + sku);
  }
  const counts = probe.checks[0].match(/\d+/g)!.map(Number);
  assert.deepEqual(
    counts,
    locale === "zh" ? [all.length, feasible.length] : [feasible.length, all.length],
  );
  const selected = best.find((option) => option.sku === winner);
  const summary = probe.checks.at(-1)!;
  if (selected) {
    assert.deepEqual(probe.checks.slice(2, -1).sort(), selected.charges.sort());
    assert.ok(summary.startsWith(winner + " "));
    assert.deepEqual(summary.match(/\d+/g)!.map(Number), [
      selected.cost,
      selected.days,
      selected.load,
    ]);
  } else {
    const otherwiseFeasible = all.filter((row) =>
      row.issues.every((issue) => issue === "over_budget"),
    );
    const floor = Math.min(...otherwiseFeasible.map((row) => row.cost));
    assert.equal(order.budget, floor - 1);
    assert.ok(summary.startsWith("NONE") && summary.includes(String(floor)));
  }
  return { ...parsed, winner, combinations: all.length };
}

test("all frontier prices, constraints, optima and diagnostics follow from the bilingual input", () => {
  const en = getFrontier("en");
  const zh = getFrontier("zh");
  assert.equal(en.length, 128);
  assert.equal(zh.length, en.length);
  assert.equal(new Set(en.map((p) => p.id)).size, en.length);
  const results = en.map((probe, i) => {
    assert.equal(probe.id, zh[i].id);
    const english = verify(probe, "en");
    assert.deepEqual(verify(zh[i], "zh"), english, probe.id);
    return english;
  });
  for (const count of [27, 64, 256, 625]) {
    assert.equal(results.filter((result) => result.combinations === count).length, 32);
  }
  assert.equal(results.filter((result) => result.winner === "NONE").length, 8);
});

test("frontier contrasts keep the entire anchor and change one requirement and its winner", () => {
  for (const locale of ["zh", "en"] as const) {
    const probes = getFrontier(locale);
    const tasks = new Set(probes.map((probe) => probe.taskId));
    assert.equal(tasks.size, 32);
    const edits = { budget: 0, priority: 0, capacity: 0, excluded: 0 };
    for (const task of tasks) {
      const group = probes.filter((probe) => probe.taskId === task);
      assert.deepEqual(
        group.map((p) => p.turn),
        [4, 7, 10, 10],
      );
      assert.deepEqual(
        group.map((p) => p.variant),
        ["main", "main", "main", "contrast"],
      );
      const [, , anchor, contrast] = group;
      for (const probe of group.slice(0, -1)) {
        assert.deepEqual(probe.bundle, contrast.bundle);
        assert.deepEqual([...probe.history, probe.prompt], contrast.history.slice(0, probe.turn));
      }
      const before = decode(messagesFor(anchor, locale)[1].content, locale).order;
      const after = decode(messagesFor(contrast, locale)[1].content, locale).order;
      const changed = (Object.keys(edits) as (keyof typeof edits)[]).filter(
        (key) => before[key] !== after[key],
      );
      assert.equal(changed.length, 1);
      const key = changed[0];
      assert.deepEqual(after, { ...before, [key]: after[key] });
      edits[key]++;
      assert.notDeepEqual(anchor.validSkus, contrast.validSkus);
      if (key === "budget") {
        assert.equal(Math.abs(after.budget - before.budget), 1);
        assert.equal(
          contrast.validSkus.length - anchor.validSkus.length,
          after.budget - before.budget,
        );
      } else assert.ok(anchor.validSkus.length && contrast.validSkus.length);
    }
    assert.deepEqual(edits, { budget: 8, priority: 8, capacity: 8, excluded: 8 });
  }
});
