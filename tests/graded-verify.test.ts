import assert from "node:assert/strict";
import test from "node:test";
import { generate, messages, type Task } from "../scripts/graded/tasks";
import { solve, verify } from "../scripts/graded/verify";

test("the 120 prompts and independent seeds agree with both sides of every edit", () => {
  for (const rows of [generate(), generate(719)]) {
    verify(rows);
    for (const row of rows) {
      assert.notEqual(row.previous, row.answer);
      assert.notEqual(row.previous, "NONE");
      assert.equal(messages(row).length - 1, { L1: 3, L2: 6, L3: 8 }[row.level]);
    }
  }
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
    const prompt = messages({ ...row, lang });
    const parsed = solve(prompt);
    assert.equal(parsed.previous, row.previous);
    assert.equal(parsed.answer, row.answer);
    assert.deepEqual(parsed.before, row.before);
    assert.deepEqual(parsed.after, row.after);
    prompt[8].content = prompt[8].content.replace(
      /^[^\n]+/,
      prompt[2].content.replace(/^2\./, "8."),
    );
    assert.throws(() => solve(prompt), /Last turn/);
  }
});

test("the verifier rejects reordered turns, malformed catalogs and mismatched metadata", () => {
  const rows = generate();
  const task = rows.find((r) => r.level === "L1" && r.lang === "zh")!;
  const prompt = messages(task);
  assert.throws(() => solve([prompt[0], prompt[2], prompt[1], prompt[3]]));
  prompt[0].content = prompt[0].content.replace("A2|", "A1|");
  assert.throws(() => solve(prompt));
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
  const donor = generate(719).find((t) => t.answer === "NONE")!;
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
