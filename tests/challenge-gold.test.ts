import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryLabels, tagLabels, zhCategoryLabels, zhTagLabels } from "../src/lib/assessment/catalog";
import { getChallenges } from "../src/lib/suite/challenge";
import { grade, messagesFor } from "../src/lib/suite/protocol";
import type { Probe } from "../src/lib/suite/types";

type Locale = "en" | "zh";

function keyFor(labels: Record<string, string>, value: string) {
  const matches = Object.keys(labels).filter((key) => labels[key] === value);
  assert.equal(matches.length, 1, "Unknown or ambiguous label " + value);
  return matches[0];
}

// Decode only text visible to a model. No generator state or expected answer is used here.
function decode(text: string, locale: Locale) {
  const zh = locale === "zh";
  const tag = (value: string) => keyFor(zh ? zhTagLabels : tagLabels, value);
  const [table, requests, ...rest] = text.split("\n\n");
  assert.equal(rest.length, 0);
  const [columns, ...lines] = table.split("\n");
  assert.equal(columns, zh
    ? "SKU | 单价 | 库存 | 天数 | 费用 | 门槛 | 减免 | 标签（元）"
    : "SKU | unit | stock | days | fee | threshold | discount | tags (CNY)");
  const offers = lines.map((line) => {
    const fields = line.split(" | ");
    assert.equal(fields.length, 8);
    assert.match(fields[0], /^[A-Z]\d{2}$/);
    const numbers = fields.slice(1, 7).map(Number);
    assert.ok(numbers.every((n) => Number.isSafeInteger(n) && n >= 0));
    const [price, stock, days, fee, threshold, discount] = numbers;
    return { sku: fields[0], tags: fields[7].split(", ").map(tag), price, stock, days, fee, threshold, discount };
  });
  assert.equal(new Set(offers.map((o) => o.sku)).size, offers.length);

  const turns = requests.split("\n").map((line, i) => {
    assert.ok(line.startsWith(i + 1 + ". "));
    return line.slice(line.indexOf(" ") + 1);
  });
  function read(n: number, en: RegExp, cn: RegExp) {
    const parts = (zh ? cn : en).exec(turns[n - 1]);
    assert.ok(parts, "Unrecognized instruction " + turns[n - 1]);
    return parts.slice(1);
  }
  function fastest(value: string) {
    const speed = zh ? "优先最快到货，再比实付总价。" : "Prefer the fastest delivery, then the lowest total.";
    const price = zh ? "优先实付总价最低，再比到货速度。" : "Prefer the lowest total, then the fastest delivery.";
    assert.ok(value === speed || value === price, value);
    return value === speed;
  }

  const [first, second, required, priority] = read(1,
    /^Order (\d+) units in the (.+) category\. Require (.+)\. (.+)$/,
    /^采购(.+?)，数量 (\d+)，必须有“(.+)”。(.+)$/);
  const category = keyFor(zh ? zhCategoryLabels : categoryLabels, zh ? first : second);
  const quantity = Number(zh ? second : first);
  const [days, budget] = read(2,
    /^Delivery in at most (\d+) days\. Limit the whole order to ¥(\d+)\.$/,
    /^最多 (\d+) 天送达，整单预算 (\d+) 元。$/);
  const either = read(3,
    /^Also require at least one of (.+) or (.+)\.$/,
    /^另外，“(.+)”和“(.+)”至少具备一项。$/).map(tag);
  const state = {
    category, quantity, deadline: Number(days), budget: Number(budget), fastest: fastest(priority),
    must: [tag(required)], either, exclude: [] as string[],
  };
  if (turns.length >= 5) {
    state.quantity++;
    state.budget = Number(read(4,
      /^Add one unit\. Replace the total budget with ¥(\d+)\.$/,
      /^数量再加一，整单预算改为 (\d+) 元。$/)[0]);
    const [dropped, preference] = read(5,
      /^Drop only the (.+) requirement\. (.+)$/, /^只撤销“(.+)”这个标签要求。(.+)$/);
    assert.equal(state.must.pop(), tag(dropped));
    state.fastest = fastest(preference);
  }
  if (turns.length >= 8) {
    state.must.push(tag(read(6,
      /^Replace the either-or condition with a firm requirement for (.+)\.$/,
      /^把二选一条件改成必须有“(.+)”。$/)[0]));
    state.either = [];
    const [limit, preference] = read(7,
      /^Set the delivery limit to (\d+) days\. (.+)$/, /^时限改成最多 (\d+) 天。(.+)$/);
    state.deadline = Number(limit);
    state.fastest = fastest(preference);
    const [excluded, price] = read(8,
      /^Exclude any SKU tagged (.+)\. Set the total budget to ¥(\d+)\.$/,
      /^排除带“(.+)”的款式，整单预算改成 (\d+) 元。$/);
    state.exclude.push(tag(excluded));
    state.budget = Number(price);
  }
  if (turns.length >= 10) {
    state.quantity = quantity;
    state.exclude = [];
    state.must.push(tag(read(9,
      /^Restore the original quantity, cancel the exclusion and also require (.+)\.$/,
      /^数量恢复到最初，取消排除条件，再加上“(.+)”这个必要条件。$/)[0]));
    const [price, preference] = read(10,
      /^The final budget is ¥(\d+)\. (.+)$/, /^最终预算定为 (\d+) 元。(.+)$/);
    state.budget = Number(price);
    state.fastest = fastest(preference);
  }
  if (turns.length === 11) {
    if (/\d/.test(turns[10])) {
      state.budget = Number(read(11,
        /^Change only the total budget to ¥(\d+)\.$/, /^仅将整单预算改为 (\d+) 元。$/)[0]);
    } else state.fastest = fastest(turns[10]);
  }
  return { state, offers, turnCount: turns.length };
}

function verify(probe: Probe, locale: Locale) {
  const [system, user] = messagesFor(probe, locale);
  assert.match(system.content, locale === "zh"
    ? /小计达到门槛则整单减免一次，再加一次订单费用。.*SKU 字典序最小者/
    : /If subtotal reaches the threshold, subtract the discount once\. Then add the order fee once\..*ascending SKU/);
  const parsed = decode(user.content, locale);
  const { state, offers, turnCount } = parsed;
  assert.equal(turnCount, probe.variant === "main" ? probe.turn : 11);
  const { must, budget, category, ...rules } = state;
  assert.deepEqual(probe.target, { tags: must, maxPrice: budget, category }, probe.id);
  assert.ok(probe.checkout);
  const { offers: terms, columns, instructions, ...checkout } = probe.checkout;
  assert.ok(columns && instructions);
  assert.deepEqual(checkout, rules, probe.id);
  assert.deepEqual(offers, probe.catalog.map(({ sku, price, tags }, i) => ({
    sku, price, tags, ...terms[i],
  })), probe.id);

  // Enumerate every candidate, then minimize one criterion at a time.
  const evaluated = offers.map((o) => {
    const subtotal = o.price * state.quantity;
    const saved = subtotal < o.threshold ? 0 : o.discount;
    const total = subtotal - saved + o.fee;
    const issues: string[] = [];
    if (state.quantity > o.stock) issues.push("insufficient_stock");
    if (o.days > state.deadline) issues.push("late_delivery");
    if (total > budget) issues.push("over_budget");
    if (must.some((t) => !o.tags.includes(t))) issues.push("missing_tag");
    if (state.either.length && !o.tags.some((t) => state.either.includes(t))) issues.push("missing_alternative");
    if (o.tags.some((t) => state.exclude.includes(t))) issues.push("excluded_tag");
    return { ...o, subtotal, saved, total, issues };
  });
  let eligible = evaluated.filter((o) => !o.issues.length);
  const priorities: ("days" | "total")[] = state.fastest ? ["days", "total"] : ["total", "days"];
  for (const field of priorities) {
    const best = Math.min(...eligible.map((o) => o[field]));
    eligible = eligible.filter((o) => o[field] === best);
  }
  const winner = eligible.map((o) => o.sku).sort()[0] ?? "NONE";
  assert.deepEqual(probe.validSkus, winner === "NONE" ? [] : [winner], probe.id);
  function check(answer: string, issues: string[]) {
    const result = grade(probe, { answer, ms: 1, inputTokens: 1, outputTokens: 1 });
    assert.equal(result.pass, answer === winner, probe.id);
    assert.deepEqual(result.issues.sort(), issues.sort(), probe.id + " " + answer);
  }
  check("NONE", winner === "NONE" ? [] : ["false_refusal"]);
  for (const row of evaluated) {
    const issues = [...row.issues];
    if (winner === "NONE") issues.push("false_accept");
    if (row.sku !== winner && !issues.length) issues.push("suboptimal_choice");
    check(row.sku, issues);
  }
  const best = evaluated.find((o) => o.sku === winner);
  if (best) {
    const { sku, subtotal, saved, fee, total } = best;
    assert.ok(probe.checks.at(-1)?.includes([sku, "·", subtotal, "−", saved, "+", fee, "=", total].join(" ")));
  } else assert.match(probe.checks.at(-1)!, /NONE/);
  return { ...parsed, evaluated, winner };
}

test("bilingual checkout prompts independently yield the same gold and per-offer diagnostics", () => {
  const en = getChallenges("en");
  const zh = getChallenges("zh");
  assert.equal(en.length, 150);
  assert.equal(new Set(en.map((p) => p.id)).size, 150);
  assert.equal(zh.length, en.length);
  const verified = en.map((probe, i) => {
    assert.equal(probe.id, zh[i].id);
    const english = verify(probe, "en");
    assert.deepEqual(verify(zh[i], "zh"), english, probe.id);
    return english;
  });
  const empty = verified.filter((p) => p.winner === "NONE");
  assert.equal(empty.filter((p) => p.turnCount <= 10).length, 25);
  assert.equal(empty.filter((p) => p.turnCount === 11).length, 10);
  // Require inclusive boundaries to occur in real winning decisions.
  for (const condition of ["threshold", "stock", "budget", "deadline"]) {
    assert.ok(verified.some(({ winner, evaluated, state }) => {
      const row = evaluated.find((o) => o.sku === winner);
      if (!row) return false;
      if (condition === "threshold") return row.subtotal === row.threshold && row.saved > 0;
      if (condition === "stock") return row.stock === state.quantity;
      if (condition === "budget") return row.total === state.budget;
      return row.days === state.deadline;
    }), condition);
  }
});

test("all 30 contrasts in each language append one edit that reverses the decision", () => {
  for (const locale of ["zh", "en"] as const) {
    const probes = getChallenges(locale);
    const edits = { raise: 0, lower: 0, priority: 0 };
    const tasks = new Set(probes.map((p) => p.taskId));
    assert.equal(tasks.size, 30);
    for (const id of tasks) {
      const group = probes.filter((p) => p.taskId === id);
      assert.deepEqual(group.map((p) => p.turn), [3, 5, 8, 10, 10]);
      assert.deepEqual(group.map((p) => p.variant), ["main", "main", "main", "main", "contrast"]);
      const [anchor, contrast] = group.slice(-2);
      for (const probe of group.slice(0, -1)) {
        assert.deepEqual([...probe.history, probe.prompt], contrast.history.slice(0, probe.turn));
        assert.deepEqual(probe.catalog, contrast.catalog);
        assert.deepEqual(probe.checkout?.offers, contrast.checkout?.offers);
      }
      const before = decode(messagesFor(anchor, locale)[1].content, locale).state;
      const after = decode(messagesFor(contrast, locale)[1].content, locale).state;
      assert.notDeepEqual(anchor.validSkus, contrast.validSkus);
      if (before.fastest !== after.fastest) {
        assert.deepEqual(after, { ...before, fastest: !before.fastest });
        assert.ok(anchor.validSkus.length && contrast.validSkus.length);
        edits.priority++;
      } else {
        const change = after.budget - before.budget;
        assert.equal(Math.abs(change), 1);
        assert.deepEqual(after, { ...before, budget: before.budget + change });
        assert.equal(contrast.validSkus.length - anchor.validSkus.length, change);
        edits[change > 0 ? "raise" : "lower"]++;
      }
    }
    assert.deepEqual(edits, { raise: 10, lower: 10, priority: 10 });
  }
});
