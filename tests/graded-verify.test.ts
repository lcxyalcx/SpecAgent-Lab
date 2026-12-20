import assert from "node:assert/strict";
import test from "node:test";
import { generate, messages, prompt, type Task } from "../scripts/graded/tasks";
import { solve, verify } from "../scripts/graded/verify";

test("the 120 prompts and independent seeds agree with both sides of every edit", () => {
  const catalogs = new Set<string>();
  for (const rows of [generate(), generate(901)]) {
    verify(rows);
    for (const row of rows) {
      catalogs.add(JSON.stringify(row.items));
      assert.notEqual(row.previous, row.answer);
      assert.notEqual(row.previous, "NONE");
      assert.equal(messages(row).length - 1, { L1: 3, L2: 6, L3: 8 }[row.level]);
    }
  }
  assert.equal(catalogs.size, 240, "Calibration and evaluation catalogs must stay disjoint");
});

test("bundle shipping is paid once per store and only the last priority changes", () => {
  const before = { priority: "cost", budget: 23, days: 2, capacity: 5, banned: "W" } as const;
  const row: Task = {
    id: "fixture",
    lang: "en",
    level: "L3",
    fees: { W: 1, Z: 2, Y: 5, X: 6 },
    items: [
      { id: "A3", store: "X", price: 5, days: 2, capacity: 2 },
      { id: "A2", store: "Y", price: 5, days: 1, capacity: 2 },
      { id: "A1", store: "X", price: 5, days: 2, capacity: 2 },
      { id: "B1", store: "X", price: 7, days: 1, capacity: 3 },
      ...["B2", "B3"].map((id) => ({
        id,
        store: "W",
        price: 1,
        days: 1,
        capacity: 9,
      })),
    ],
    before,
    change: "priority",
    after: { ...before, priority: "time" },
    previous: "A1-B1", // 18, two days. Tied with A3, preferred by ID.
    answer: "A2-B1", // 23, one day. Meets both budget and capacity exactly.
  };
  for (const lang of ["en", "zh"] as const) {
    const wire = prompt({ ...row, lang });
    const parsed = solve(wire);
    assert.equal(parsed.previous, row.previous);
    assert.equal(parsed.answer, row.answer);
    assert.deepEqual(parsed.before, row.before);
    assert.deepEqual(parsed.after, row.after);
    wire[1].content = wire[1].content.replace(
      /^8\. [^\n]+/m,
      messages({ ...row, lang })[2].content.replace(/^2\./, "8."),
    );
    assert.throws(() => solve(wire), /Last turn/);
  }
});

test("the L1 recap must reflect the latest priority and capacity in both languages", () => {
  const rows = generate();
  for (const lang of ["en", "zh"]) {
    for (const change of ["capacity", "priority"]) {
      const row = rows.find((r) => r.level === "L1" && r.lang === lang && r.change === change)!;
      const wire = prompt(row);
      const [, priority, capacity] = messages(row);
      const prefix = lang === "zh" ? "当前要求为 " : "Current filters: ";
      const stale = prefix + capacity.content.slice(3) + " / " + priority.content.slice(3);
      wire[1].content = wire[1].content.replace(/^(当前要求为 |Current filters: ).+$/m, stale);
      assert.throws(() => solve(wire), /L1 recap/);
    }
  }
});

test("the verifier rejects reordered turns, malformed catalogs and mismatched metadata", () => {
  const rows = generate();
  const task = rows.find((r) => r.level === "L1" && r.lang === "zh")!;
  const wire = prompt(task);
  const [system, one, two, three] = messages(task);
  assert.throws(() => solve(wire, [system, two, one, three]), /displayed turns/);
  assert.throws(() => solve([wire[0], { ...wire[1], role: "assistant" }]));
  wire[1].content = wire[1].content.replace("A2|", "A1|");
  assert.throws(() => solve(wire));
  const replace = (patch: Partial<Task>) => rows.map((r) => (r === task ? { ...r, ...patch } : r));
  assert.throws(() => verify(replace({ answer: task.previous })));
  assert.throws(() => verify(replace({ previous: task.answer })));
  // The structured fields below are absent from the final user turn.
  assert.throws(() => verify(replace({ after: { ...task.after, days: 1 } })));
  assert.throws(() => verify(replace({ before: { ...task.before, budget: 0 } })));
});

test("IDs, catalogs and per-language no-solution quotas are independent checks", () => {
  const rows = generate();
  assert.throws(() => verify(rows.slice(1)));
  const [first, second, ...tail] = rows;
  assert.throws(() => verify([first, { ...second, id: first.id }, ...tail]), /duplicate task ID/);
  assert.throws(() => verify([first, { ...first, id: second.id }, ...tail]), /Duplicate catalog/);
  const donor = generate(901).find((t) => t.answer === "NONE")!;
  const target = rows.find(
    (t) =>
      t.lang === donor.lang &&
      t.level === donor.level &&
      t.change === donor.change &&
      t.answer !== "NONE",
  )!;
  assert.ok(target);
  assert.throws(() => verify(rows.map((t) => (t === target ? { ...donor, id: t.id } : t))));
});
