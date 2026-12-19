import assert from "node:assert/strict";
import test from "node:test";
import { arms, blindAnswers, reviewOrder, scoreBlindReview, type BlindTask } from "../src/lib/benchmark/blind-review";

const evidence = (text: string) => ({ answers: [text], tools: [] });
const row: BlindTask = { baseline: evidence("one"), previous: evidence("two"), capability: evidence("three") };

test("hidden labels rotate per task, then map back to the same physical arms", () => {
  const tasks = ["a", "b", "c"].map(id => ({ id, answers: row }));
  const marks = { baseline: "1111111", previous: "1111010", capability: "1111222" };
  const ballots = ([0, 1] as const).map(j => tasks.map(({ id }) => {
    const order = reviewOrder(id, j);
    assert.equal(new Set(order).size, arms.length);
    assert.ok(order.every((arm, i) => arm !== reviewOrder(id, j === 0 ? 1 : 0)[i]));
    const packet = blindAnswers(row, order);
    assert.deepEqual(Object.keys(packet), ["A", "B", "C"]);
    assert.deepEqual(packet.B, row[order[1]]);
    return order.map(a => marks[a]).join(" ");
  }));
  const result = scoreBlindReview(tasks, ballots);
  assert.equal(result.summary.capability.fullByBoth, 6);
  assert.equal(result.summary.previous.fullByBoth, 0);
  assert.deepEqual(result.deltas.baseline.interval, [1, 1]);
  assert.deepEqual(result.deltas.previous.interval, [2, 2]);
  assert.throws(() => scoreBlindReview(tasks, ballots.slice(1)));
});

test("reject impossible scores or different grades for identical evidence", () => {
  const answers = { ...row, previous: row.baseline, capability: row.baseline };
  const packet = blindAnswers(answers, reviewOrder("x", 0));
  assert.equal(packet.C, "与A完全相同");
  for (const codes of ["1111111 1111111 1111100", "3333333 3333333 3333333", "11111 11111 11111"]) {
    assert.throws(() => scoreBlindReview([{ id: "x", answers }], [[codes], [codes]]));
  }
});
