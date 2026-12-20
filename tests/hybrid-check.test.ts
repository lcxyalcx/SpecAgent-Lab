import assert from "node:assert/strict";
import test from "node:test";
import { compactInput } from "../scripts/adaptive/router";
import { generate, prompt, type Task } from "../scripts/graded/tasks";
import { arms, audit, check, retryInput, route } from "../scripts/hybrid/router";

const tasks = generate(28122026);
const hybrid = arms.find((a) => a.id === "hybrid")!;
const mixed = arms.find((a) => a.id === "mixed")!;
const glm = "GLM-5.2";
const max = "Qwen3.8-Max";
const draft = (answer: string | null, finish = "stop") => ({ model: glm, answer, finish });

test("both arms use Max on L1, compact Max on L2 and full GLM on L3, without references", () => {
  for (const arm of [mixed, hybrid]) {
    const counts = { L1: 0, L2: 0, L3: 0 };
    for (const task of tasks) {
      const { t, first, input } = route(prompt(task), arm);
      counts[t.level]++;
      assert.equal(t.level, task.level);
      assert.deepEqual(t.after, task.after);
      assert.equal("answer" in t || "previous" in t, false);
      assert.equal(first, t.level === "L3" ? glm : max);
      assert.deepEqual(input, t.level === "L2" ? compactInput(t) : prompt(task));
      if (t.level !== "L3") assert.throws(() => audit(t, draft(task.answer)), /L3/);
      if (arm === mixed || t.level !== "L3") {
        for (const choice of [draft("bad"), draft(task.answer), draft(null, "length")]) {
          assert.deepEqual(check(t, arm, { ...choice, model: first }), { reason: "terminal" });
        }
      }
    }
    assert.deepEqual(counts, { L1: 40, L2: 40, L3: 40 });
  }
});

test("a retry receives the original task and a fixed reminder per language", () => {
  const reminders = new Map<string, string>();
  for (const task of tasks.filter((x) => x.level === "L3")) {
    const { input, t } = route(prompt(task), hybrid);
    const retry = retryInput(input, t.lang);
    assert.deepEqual(input, prompt(task));
    const reminder = retry[1].content.slice(input[1].content.length + 1);
    assert.ok(reminder && !/A[123]|B[123]/.test(reminder));
    if (!reminders.has(t.lang)) reminders.set(t.lang, reminder);
    assert.deepEqual(retry, [
      input[0],
      { role: "user", content: input[1].content + "\n" + reminders.get(t.lang) },
    ]);
  }
  assert.notEqual(reminders.get("zh"), reminders.get("en"));
});

// Enumerate and rank the 3 × 3 grid independently of the gate and generator.
function reference({ items, fees, after }: Task) {
  const candidates = [];
  for (const a of items.filter((x) => x.id.startsWith("A"))) {
    for (const b of items.filter((x) => x.id.startsWith("B"))) {
      const id = a.id + "-" + b.id;
      const stores = new Set([a.store, b.store]);
      const cost = [...stores].reduce((sum, store) => sum + fees[store], a.price + b.price);
      const days = Math.max(a.days, b.days);
      const valid =
        a.store !== after.banned &&
        b.store !== after.banned &&
        cost <= after.budget &&
        days <= after.days &&
        a.capacity + b.capacity >= after.capacity;
      candidates.push({ id, valid, cost, days });
    }
  }
  assert.equal(candidates.length, 9);
  let best = candidates.filter((x) => x.valid);
  const order: ("cost" | "days")[] =
    after.priority === "time" ? ["days", "cost"] : ["cost", "days"];
  for (const key of order) {
    const minimum = Math.min(...best.map((x) => x[key]));
    best = best.filter((x) => x[key] === minimum);
  }
  return { candidates, winner: best.map((x) => x.id).sort()[0] ?? "NONE" };
}

test("audit accepts exactly the optimum or a justified NONE across all 400 L3 decisions", () => {
  let passed = 0,
    none = 0;
  for (const task of tasks.filter((x) => x.level === "L3")) {
    const { t } = route(prompt(task), hybrid);
    const { candidates, winner } = reference(task);
    assert.equal(winner, task.answer);
    if (winner === "NONE") none++;
    for (const { id, valid } of [...candidates, { id: "NONE", valid: false }]) {
      const reason =
        id === winner ? "pass" : id === "NONE" ? "abstention" : valid ? "dominated" : "infeasible";
      const choice = draft(id);
      assert.equal(audit(t, choice), reason, task.id + " " + id);
      const decision = check(t, hybrid, choice);
      assert.equal(decision.reason, reason);
      assert.equal(decision.next, reason === "pass" ? undefined : max);
      if (decision.reason === "pass") passed++;
      assert.equal(audit(t, draft(id, "length")), "unfinished");
    }
  }
  assert.equal(passed, 40);
  assert.equal(none, 4);
});

test("invalid, truncated and filtered L3 drafts never bypass fallback", () => {
  const task = tasks.find((x) => x.level === "L3" && x.answer !== "NONE")!;
  const { t } = route(prompt(task), hybrid);
  for (const answer of [
    null,
    "",
    "A1",
    "A1 B2",
    "A1-A2",
    "B1-A2",
    "A9-B3",
    "a1-b1",
    "NONE.",
    task.answer + " because",
  ]) {
    assert.equal(audit(t, draft(answer)), "invalid");
    assert.deepEqual(check(t, hybrid, draft(answer)), { next: max, reason: "invalid" });
  }
  for (const choice of [draft(task.answer, "length"), draft(null, "content_filter")]) {
    assert.equal(audit(t, choice), "unfinished");
    assert.deepEqual(check(t, hybrid, choice), { next: max, reason: "unfinished" });
  }
});

test("the gate compares across both slots, charges shipping once and breaks ties by ID", () => {
  const { t } = route(prompt(tasks.find((x) => x.level === "L3")!), hybrid);
  const order = {
    ...t,
    fees: { X: 6, Y: 6, W: 5, Z: 3 },
    after: { priority: "cost" as const, banned: "W", days: 2, capacity: 10, budget: 22 },
    items: [
      { id: "A3", store: "Y", price: 7, days: 2, capacity: 5 },
      { id: "A2", store: "Y", price: 7, days: 2, capacity: 5 },
      { id: "A1", store: "X", price: 8, days: 1, capacity: 5 },
      { id: "B1", store: "X", price: 8, days: 1, capacity: 5 },
      { id: "B2", store: "Y", price: 7, days: 1, capacity: 5 },
      { id: "B3", store: "W", price: 1, days: 1, capacity: 20 },
    ],
  };
  // Neither one-slot change improves A1-B1. Changing both cuts cost from 22 to 20.
  assert.equal(audit(order, draft("A1-B2")), "infeasible");
  assert.equal(audit(order, draft("A2-B1")), "infeasible");
  assert.equal(audit(order, draft("A1-B3")), "infeasible");
  assert.equal(audit(order, draft("A1-B1")), "dominated");
  assert.equal(audit(order, draft("A3-B2")), "dominated");
  assert.equal(audit(order, draft("A2-B2")), "pass");
  const fast = { ...order, after: { ...order.after, priority: "time" as const } };
  assert.equal(audit(fast, draft("A1-B1")), "pass");
  assert.equal(audit(fast, draft("A2-B2")), "dominated");
});
