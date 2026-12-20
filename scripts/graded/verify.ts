import assert from "node:assert/strict";
import { messages, type Item, type Rules, type Task } from "./tasks";

// This verifier reads the exact input to the model. It never calls the generator's
// scoring or routing functions, including when it reconstructs the earlier answer.
type Prompt = readonly { role: string; content: string }[];
type Field = keyof Rules;
const filters: Field[] = ["budget", "priority", "capacity", "days", "banned"];
const sequence: Record<Task["level"], Field[]> = {
  L1: ["priority", "capacity"],
  L2: filters,
  L3: [...filters, "capacity", "budget"],
};

function best(selections: Item[][], fees: Record<string, number>, limits: Rules) {
  let feasible = [];
  for (const selected of selections) {
    if (selected.some((x) => x.store === limits.banned || x.days > limits.days)) continue;
    let cost = 0,
      capacity = 0,
      days = 0;
    for (const item of selected) {
      cost += item.price;
      capacity += item.capacity;
      days = Math.max(days, item.days);
    }
    for (const [store, fee] of Object.entries(fees)) {
      if (selected.some((x) => x.store === store)) cost += fee;
    }
    if (cost > limits.budget || capacity < limits.capacity) continue;
    feasible.push({ cost, days, id: selected.map((x) => x.id).join("-") });
  }
  const count = feasible.length;
  const metrics =
    limits.priority === "cost" ? (["cost", "days"] as const) : (["days", "cost"] as const);
  for (const key of metrics) {
    const min = Math.min(...feasible.map((x) => x[key]));
    feasible = feasible.filter((x) => x[key] === min);
  }
  return { count, winner: feasible.map((x) => x.id).sort()[0] ?? "NONE" };
}

export function solve(prompt: Prompt): Omit<Task, "id"> {
  const [system, ...requests] = prompt;
  assert.equal(system.role, "system");
  const [intro, choice, shipping, format, columns, ...catalog] = system.content.split("\n");
  const zh = intro === "按顺序处理要求，后续修改只覆盖提到的条件。";
  if (!zh)
    assert.equal(
      intro,
      "Apply the requests in order. Later changes override only the named condition.",
    );
  const level = requests.length === 3 ? "L1" : requests.length === 6 ? "L2" : "L3";
  const kit = level === "L3";
  const fields = sequence[level];
  assert.equal(requests.length, fields.length + 1);
  assert.equal(
    choice,
    kit
      ? zh
        ? "从 A、B 两组各选一件。价格和容量分别相加，到货天数取最慢一件。"
        : "Pick one item from each of A and B. Add prices and capacities. Delivery days = the slowest item."
      : zh
        ? "只选一件商品。"
        : "Pick exactly one item.",
  );
  assert.equal(columns, zh ? "编号|店铺|价格|天数|容量" : "ID|store|price|days|capacity");
  const output = zh
    ? "只返回编号，无解返回 NONE。"
    : "Return only the ID. If no choice works return NONE.";
  const example = zh
    ? "编号按组顺序用半角短横线连接，例如 A1-B2。"
    : " Join IDs in group order with a hyphen, e.g. A1-B2.";
  assert.equal(format.trim(), output + (kit ? example : ""));
  const prefix = zh
    ? "总价为商品价格之和加运费。同店只收一次运费。各店运费为 "
    : "Total cost = item prices plus shipping once per distinct store. Shipping: ";
  assert.ok(shipping.startsWith(prefix));
  const rates = shipping.slice(prefix.length).split(", ");
  assert.equal(rates.length, 4);
  const fees: Record<string, number> = {};
  for (const pair of rates) {
    const rate = /^([WXYZ])=(\d+)$/.exec(pair);
    assert.ok(rate);
    const [, store, fee] = rate;
    assert.ok(!(store in fees));
    fees[store] = Number(fee);
    assert.ok(level === "L1" ? fees[store] === 0 : fees[store] > 0);
  }
  const items = catalog.map((row) => {
    const parsed = /^([AB][1-8])\|([WXYZ])\|(\d+)\|(\d+)\|(\d+)$/.exec(row);
    assert.ok(parsed, row);
    const [, id, store, price, days, capacity] = parsed;
    return { id, store, price: +price, days: +days, capacity: +capacity };
  });
  const width = level === "L1" ? 5 : level === "L2" ? 8 : 3;
  const groups = kit ? ["A", "B"] : ["A"];
  let selections: Item[][] = [[]];
  for (const letter of groups) {
    const options = items.filter((x) => x.id.startsWith(letter));
    assert.deepEqual(
      options.map((x) => x.id).sort(),
      Array.from({ length: width }, (_, i) => letter + (i + 1)),
    );
    selections = selections.flatMap((cart) => options.map((x) => [...cart, x]));
  }
  assert.equal(items.length, groups.length * width);

  const after: Rules = { budget: 9999, days: 9999, banned: "", capacity: 0, priority: "cost" };
  function apply(index: number): Field {
    const line = requests[index];
    assert.equal(line.role, "user");
    const start = index + 1 + ". ";
    assert.ok(line.content.startsWith(start));
    const [text, ...tail] = line.content.slice(start.length).split("\n");
    const reminder = zh
      ? "综合仍有效的全部要求，只回复最优编号或 NONE。"
      : "Using all current requirements, return only the best ID or NONE.";
    assert.deepEqual(tail, index === fields.length ? [reminder] : []);
    const numeric = {
      budget: zh ? /^总价不超过 (\d+)$/ : /^Total cost at most (\d+)$/,
      days: zh ? /^最迟到货天数为 (\d+)$/ : /^Delivery within this many days \(inclusive\): (\d+)$/,
      capacity: zh ? /^容量至少为 (\d+)$/ : /^Capacity at least (\d+)$/,
    };
    for (const key of ["budget", "days", "capacity"] as const) {
      const match = numeric[key].exec(text);
      if (match) {
        after[key] = Number(match[1]);
        return key;
      }
    }
    const banned = (zh ? /^排除店铺 ([WXYZ])$/ : /^Exclude store ([WXYZ])$/).exec(text);
    if (banned) {
      assert.ok(
        items.some((item) => item.store === banned[1]),
        "Excluded store is absent",
      );
      after.banned = banned[1];
      return "banned";
    }
    const suffix = zh ? "，最后按编号字典序取最小。" : ", then smallest ID in alphabetical order.";
    const cheap = (zh ? "总价最低优先，其次天数最少" : "Minimize total cost, then days") + suffix;
    const fast = (zh ? "天数最少优先，其次总价最低" : "Minimize days, then total cost") + suffix;
    assert.ok(text === cheap || text === fast, text);
    after.priority = text === cheap ? "cost" : "time";
    return "priority";
  }
  fields.forEach((field, i) => assert.equal(apply(i), field));
  const before = { ...after };
  const change = apply(fields.length);
  assert.ok(fields.includes(change));
  const { winner: previous } = best(selections, fees, before);
  const { winner: answer, count } = best(selections, fees, after);
  assert.notEqual(previous, "NONE", "No feasible option before last turn");
  assert.notEqual(answer, previous, "Last turn must change the optimal answer");
  if (kit) assert.notEqual(count, 1, "Solvable bundles must have multiple feasible kits");
  return { level, lang: zh ? "zh" : "en", items, fees, before, after, change, previous, answer };
}

export function verify(tasks: readonly Task[]): void {
  assert.equal(tasks.length, 120);
  const ids = new Set<string>();
  const catalogs = new Set<string>();
  for (const task of tasks) {
    assert.ok(task.id.trim() && !ids.has(task.id), "Missing or duplicate task ID");
    ids.add(task.id);
    const parsed = solve(messages(task));
    for (const k of Object.keys(parsed) as (keyof typeof parsed)[]) {
      assert.deepEqual(task[k], parsed[k], task.id + " " + k);
    }
    const catalog = JSON.stringify(parsed.items.sort((a, b) => a.id.localeCompare(b.id)));
    assert.ok(!catalogs.has(catalog), "Duplicate catalog " + task.id);
    catalogs.add(catalog);
  }
  for (const level of ["L1", "L2", "L3"] as const) {
    for (const lang of ["zh", "en"]) {
      const panel = tasks.filter((task) => task.level === level && task.lang === lang);
      assert.equal(panel.length, 20);
      assert.equal(panel.filter((task) => task.answer === "NONE").length, 2);
      const cap = { L1: 5, L2: 4, L3: 4 }[level];
      for (const answer of new Set(panel.map((task) => task.answer)))
        assert.ok(
          panel.filter((task) => task.answer === answer).length <= cap,
          "Answer concentration",
        );
      const edits = new Set(sequence[level]);
      for (const field of edits)
        assert.equal(
          panel.filter((task) => task.change === field).length,
          panel.length / edits.size,
        );
    }
  }
}
