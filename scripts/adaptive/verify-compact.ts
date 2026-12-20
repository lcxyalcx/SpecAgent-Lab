import assert from "node:assert/strict";
import type { Item, Rules, Task } from "../graded/tasks";

type CompactTask = Task & { compactInput: { role: string; content: string }[] };

// Read only the two messages sent to the model. The reference task enters
// later, to check that compression preserved every selectable option.
function decode(input: CompactTask["compactInput"]) {
  assert.deepEqual(
    input.map((m) => m.role),
    ["system", "user"],
  );
  const lines = input[1].content.split("\n");
  const zh = /^(店运费|编号) /.test(lines[0]);
  const local = (en: string, cn: string) => (zh ? cn : en);
  const fees: Record<string, number> = {};
  const kit = /^(店运费|Shipping) /.test(lines[0]);
  if (kit) {
    const [title, ...rates] = lines.shift()!.split(" ");
    assert.equal(title, local("Shipping", "店运费"));
    assert.equal(rates.length, 4);
    rates.forEach((pair, i) => {
      const match = /^([XYZW])=([1-9]\d*)$/.exec(pair);
      assert.ok(match && match[1] === "XYZW"[i]);
      fees[match[1]] = Number(match[2]);
    });
  }
  const header = lines.shift();
  const simple = header === local("ID price days capacity", "编号 价格 天数 容量");
  assert.equal(
    input[0].content,
    kit
      ? local(
          "Pick one A and one B. Sum capacities and prices. Add shipping once per store. Days=max. Only ID-ID (A then B), or NONE if impossible.",
          "A、B各选一件，容量和价格求和，每店运费只收一次，天数取最大。 只答A组编号-B组编号，无解答NONE。",
        )
      : local(
          "Pick one item. Return ID only, or NONE if impossible.",
          "选一件。 只答编号，无解答NONE。",
        ),
  );
  if (kit) assert.equal(header, local("ID store price days capacity", "编号 店 价格 天数 容量"));
  else if (!simple)
    assert.equal(header, local("ID store total days capacity", "编号 店 总价 天数 容量"));
  const order = lines.pop();
  const costFirst = local(
    "Minimize total price, then days, then ID.",
    "按总价、天数、编号依次从小到大选。",
  );
  const timeFirst = local(
    "Minimize days, then total price, then ID.",
    "按天数、总价、编号依次从小到大选。",
  );
  assert.ok(order === costFirst || order === timeFirst);
  const pattern = simple
    ? zh
      ? /^容量至少 (\d+)$/
      : /^Capacity >= (\d+)$/
    : zh
      ? /^容量至少 (\d+)，总价不超过 (\d+)，天数不超过 (\d+)，排除店铺 ([WXYZ])$/
      : /^Capacity >= (\d+), total <= (\d+), days <= (\d+), exclude store ([WXYZ])$/;
  const match = pattern.exec(lines.pop()!);
  assert.ok(match);
  const rules: Rules = {
    capacity: Number(match[1]),
    budget: simple ? 9999 : Number(match[2]),
    days: simple ? 9999 : Number(match[3]),
    banned: simple ? "" : match[4],
    priority: order === costFirst ? "cost" : "time",
  };
  assert.equal(lines.length, simple ? 5 : kit ? 6 : 8);
  const items: Item[] = lines.map((line, i) => {
    const row = line.split(" ");
    assert.equal(row.length, simple ? 4 : 5);
    const id = row.shift()!;
    assert.equal(id, kit && i >= 3 ? "B" + (i - 2) : "A" + (i + 1));
    const store = simple ? "" : row.shift()!;
    if (!simple) assert.match(store, /^[WXYZ]$/);
    assert.ok(row.every((v) => /^[1-9]\d*$/.test(v)));
    const [price, days, capacity] = row.map(Number);
    return { id, store, price, days, capacity };
  });
  return { lang: zh ? "zh" : "en", level: simple ? "L1" : kit ? "L3" : "L2", rules, fees, items };
}

function winner({ level, rules, fees, items }: ReturnType<typeof decode>) {
  const feasible = [];
  for (const first of items.filter((x) => x.id.startsWith("A"))) {
    const seconds = level === "L3" ? items.filter((x) => x.id.startsWith("B")) : [null];
    for (const second of seconds) {
      if (rules.banned && (first.store === rules.banned || second?.store === rules.banned))
        continue;
      if (first.capacity + (second?.capacity ?? 0) < rules.capacity) continue;
      const days = Math.max(first.days, second?.days ?? 0);
      const cost = second
        ? first.price +
          second.price +
          fees[first.store] +
          (first.store === second.store ? 0 : fees[second.store])
        : first.price;
      if (days > rules.days || cost > rules.budget) continue;
      const id = second ? first.id + "-" + second.id : first.id;
      feasible.push({ id, days, cost });
    }
  }
  const primary = rules.priority === "time" ? "days" : "cost";
  const secondary = primary === "days" ? "cost" : "days";
  feasible.sort(
    (a, b) => a[primary] - b[primary] || a[secondary] - b[secondary] || a.id.localeCompare(b.id),
  );
  return feasible[0]?.id ?? "NONE";
}

export function verifyCompact(tasks: readonly CompactTask[]): void {
  assert.equal(tasks.length, 120);
  assert.equal(new Set(tasks.map((task) => task.id)).size, tasks.length);
  for (const t of tasks) {
    const parsed = decode(t.compactInput);
    assert.equal(parsed.lang, t.lang, t.id);
    assert.equal(parsed.level, t.level, t.id);
    assert.deepEqual(parsed.rules, t.after, t.id);
    if (t.level === "L3") assert.deepEqual(parsed.fees, t.fees, t.id);
    if (t.level === "L1") assert.deepEqual(t.fees, { X: 0, Y: 0, Z: 0, W: 0 }, t.id);
    const expected = t.items.map((item) => ({
      ...item,
      store: t.level === "L1" ? "" : item.store,
      price: item.price + (t.level === "L2" ? t.fees[item.store] : 0),
    }));
    assert.deepEqual(parsed.items, expected, t.id);
    assert.equal(winner(parsed), t.answer, t.id);
  }
}
