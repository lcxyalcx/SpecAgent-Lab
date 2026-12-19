import assert from "node:assert/strict";
import { messages, type Task } from "./tasks";

// Rebuild the two optima from the rendered catalog and numbered requests.
// Independent mixed-radix enumeration. No access to reference constraints.
export function solve(content: string, edit = true) {
  const [catalog, history] = content.split("\n\n");
  const lines = catalog.split("\n"),
    turns = history.split("\n").map((s) => s.replace(/^\d+\. /, ""));
  assert.equal(turns.length, 10);
  const stores = lines.slice(1, 4).map((s) => s.split(" ").slice(1).map(Number));
  const entries = lines.slice(5).map((s) => s.split(" "));
  const width = entries.filter((r) => r[0][0] === "1").length;
  const length = entries.length / width;
  const num = (s: string) => Number(s.match(/\d+/)?.[0]);
  const initialDays = num(turns[1]),
    initialLoad = num(turns[2]);
  const restored = /Restore|恢复/.test(turns[8]) || (edit && /Restore|恢复/.test(turns[9]));
  const deadline = restored ? initialDays : num(turns[6]);
  let load = restored ? initialLoad : initialLoad - Number(turns[6].match(/\d+/g)?.[1]);
  let budget = num(turns[8]);
  let priority = turns[7];
  let excluded = "";
  if (edit) {
    const last = turns[9];
    if (/Budget|预算/.test(last)) budget = num(last);
    else if (/Load limit|上限改为/.test(last)) load = num(last);
    else if (/Exclude|禁止/.test(last)) excluded = last.match(/[XYZ]/)![0];
    else if (!/Restore|恢复/.test(last)) priority = last;
  }
  const fast = /Earliest|优先最早/.test(priority);
  const forbidden = turns[4].match(/\d[A-E]/g)!;
  assert.equal(forbidden.length, 2);
  const ok: { key: string; price: number; days: number }[] = [];
  for (let idx = 0; idx < width ** length; idx++) {
    const selected = Array.from(
      { length },
      (_, i) => entries[i * width + (Math.floor(idx / width ** i) % width)],
    );
    if (forbidden.every((id) => selected.some((v) => v[0] === id))) continue;
    const used = new Set(selected.map((v) => v[1]));
    if (used.size > 2 || used.has(excluded)) continue;
    const days = Math.max(...selected.map((v) => +v[3]));
    if (days > deadline || selected.reduce((sum, v) => sum + +v[4], 0) > load) continue;
    let price = 0;
    for (const shop of used) {
      const [fee, minimum, off] = stores["XYZ".indexOf(shop)];
      const subtotal = selected.filter((x) => x[1] === shop).reduce((s, v) => s + Number(v[2]), 0);
      price += subtotal + fee - (subtotal < minimum ? 0 : off);
    }
    if (price <= budget) ok.push({ key: selected.map((x) => x[0][1]).join(""), days, price });
  }
  ok.sort(
    (a, b) =>
      (fast ? a.days - b.days : a.price - b.price) ||
      a.price - b.price ||
      a.days - b.days ||
      a.key.localeCompare(b.key),
  );
  return ok[0]?.key ?? "NONE";
}
export function verify(tasks: Task[]) {
  assert.equal(tasks.length, 100);
  const seen = new Set<string>(),
    strata = new Map<string, number>();
  for (const t of tasks) {
    const prompt = messages(t)[1].content;
    const cell = [t.lang, t.size, t.group].join("/");
    strata.set(cell, (strata.get(cell) ?? 0) + 1);
    assert.equal(t.order.items[0].length ** t.order.items.length, t.size);
    assert.ok(!seen.has(prompt));
    seen.add(prompt);
    assert.equal(solve(prompt), t.gold, t.id);
    assert.notEqual(solve(prompt, false), t.gold, t.id);
  }
  assert.equal(strata.size, 20);
  assert.ok(Array.from(strata.values()).every((n) => n === 5));
  assert.equal(tasks.filter((t) => t.gold === "NONE").length, 10);
}
