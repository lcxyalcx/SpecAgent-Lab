import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { panel } from "../scripts/adaptive/panel";
import { check, route, air, glm, max, flash, arms } from "../scripts/adaptive/router";
import { price, rescore, replay } from "../scripts/adaptive/score";
import { keep } from "../scripts/graded/tasks";
import { scorePanel } from "../scripts/graded/score";
import { checkedPanel } from "../scripts/graded/manifest";

const p = panel();
const v2 = arms.find((a) => a.id === "adaptive-compact")!;
const v1 = arms.find((a) => a.id === air + "+" + max)!;
const read = (key: string) => JSON.parse(readFileSync("public/benchmark/" + key + ".json", "utf8"));

test("the prompt alone determines model selection and the compact request", () => {
  assert.equal(p.datasetHash, "47422372d63bd1c49a3400c58a0f21132b57a48759e3be1a3574e391e3eef880");
  assert.equal(p.tasks.length, 120);
  assert.equal(arms.length, 15);
  const counts: Record<string, number> = {};
  for (const t of p.tasks) {
    const plan = route(t.input, v2);
    counts[plan.first] = (counts[plan.first] ?? 0) + 1;
    assert.deepEqual(plan.input, t.compactInput);
    assert.equal("answer" in plan.t, false);
    assert.equal("previous" in plan.t, false);
    assert.equal(
      plan.first,
      t.level === "L3" ? glm : t.level === "L1" && t.change === "capacity" ? air : max,
    );
    assert.deepEqual(route(t.input, v1).input, t.input);
    const answers = ["", null, "NONE", "A9", ...t.items.map((x) => x.id), t.answer, t.previous];
    for (const answer of answers) {
      const draft = { model: air, answer, finish: "stop" };
      const old = check(plan.t, v1, draft);
      assert.equal(old.next, keep(t, answer ?? "") ? undefined : max);
      if (plan.first === air) {
        assert.equal(check(plan.t, v2, draft).next, answer === t.answer ? undefined : max);
        assert.equal(check(plan.t, v2, { ...draft, finish: "length" }).next, max);
      } else assert.equal(check(plan.t, v2, { ...draft, model: plan.first }).reason, "terminal");
    }
  }
  assert.deepEqual(counts, { [air]: 20, [max]: 60, [glm]: 40 });
});

test("replay the Graded 120 calibration boundary before using the new sample", () => {
  const old = checkedPanel();
  const raw = read("graded-observations");
  assert.equal(scorePanel(old, raw).result.recordHash, read("graded").recordHash);
  const admissions = { capacity: 0, priority: 0 };
  for (const t of old.tasks) {
    if (t.level !== "L1" || !(t.change === "capacity" || t.change === "priority")) continue;
    const input = route(old.prompt(t), v2);
    for (const d of raw.decisions)
      if (d.task === t.id && d.arm === air) {
        if (check(input.t, v2, d.calls[0]).reason === "kept") admissions[t.change]++;
      }
  }
  assert.deepEqual(admissions, { capacity: 32, priority: 20 });
});
test("fallback, local checks and list prices are counted by stage", () => {
  const t = p.tasks.find(
    (t) => t.level === "L1" && t.change === "capacity" && t.answer !== "NONE",
  )!;
  const d = {
    task: t.id,
    arm: v2.id,
    repeat: 1,
    localMs: 0.25,
    calls: [
      { model: air, answer: "NONE", finish: "stop" as const, ms: 10, input: 100, output: 5 },
      { model: max, answer: t.answer, finish: "stop" as const, ms: 20, input: 80, output: 2 },
    ],
  };
  const r = rescore(t, v2, d);
  assert.equal(r.pass, true);
  assert.equal(r.cost, (110 + 22.5) / 1000 + (132 + 9.902) / 1000);
  assert.equal(r.ms, 30.25);
  assert.equal(r.tokens, 187);
  assert.equal(r.reason, "abstention");
  assert.equal(price({ model: glm, input: 100, output: 10 }), 0.184);
  assert.equal(price({ model: flash, input: 1000, output: 0 }), 0.113);
  assert.throws(() => rescore(t, v2, { ...d, calls: d.calls.slice(0, 1) }), /path/);
  assert.throws(() => rescore(t, v2, { ...d, calls: d.calls.reverse() }), /path/);
});
test("the public recording rebuilds each ranking and paired interval, with complete measurements", () => {
  const data = read("adaptive-observations");
  const { result, records, detail } = replay(p, data);
  assert.equal(result.decisions, 5400);
  assert.equal(result.calls, 5400 + records.filter((r) => r.escalated).length);
  assert.equal(result.interruptions, data.attempts.length);
  assert.throws(() => replay(p, { ...data, interruptions: data.interruptions + 1 }), /attempt/);
  assert.deepEqual(result, read("adaptive"));
  assert.deepEqual(detail, read("adaptive-items"));
  assert.equal(result.reports.all.all.pairs.length, 28);
  for (const t of p.tasks) {
    const item = detail.items[t.id];
    assert.equal(Object.keys(item.hits).length, 15);
    assert.ok(Object.values(item.hits).every((n) => n >= 0 && n <= 3));
  }
  assert.ok(records.filter((d) => d.arm === v2.id && d.reason === "kept").every((d) => d.pass));
  assert.throws(() => replay(p, { ...data, datasetHash: "wrong" }), /mismatch/);
  data.decisions[0].calls[0].request = "private";
  assert.throws(() => replay(p, data), /request/);
});
