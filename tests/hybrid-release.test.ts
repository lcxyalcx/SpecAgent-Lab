import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { panel } from "../scripts/hybrid/panel";
import { replay, price, rescore } from "../scripts/adaptive/score";

const p = panel();
const read = (key: string) =>
  JSON.parse(readFileSync("public/benchmark/hybrid" + key + ".json", "utf8"));

test("Hybrid 120 reproduces the two boards, retry decisions and reported token usage", () => {
  const raw = read("-observations");
  assert.equal(p.datasetHash, "d1c969d9dba690fe5954526631d42c5504db839319493541d854355143a67841");
  const { result, detail, records } = replay(p, raw);
  assert.deepEqual(result, read(""));
  assert.deepEqual(detail, read("-items"));
  assert.equal(records.length, 4320);
  assert.equal(result.calls, records.length + records.filter((d) => d.escalated).length);
  const main = result.reports.all.all;
  assert.equal(main.pairs.length, 11);
  assert.equal(main.pairs.filter((a) => p.settings.primary.includes(a.b)).length, 3);
  const l3 = records.filter((r) => r.arm === "hybrid" && r.level === "L3");
  assert.equal(l3.length, 120);
  assert.equal(l3.filter((r) => r.finalReview === "pass").length, l3.filter((r) => r.pass).length);
  const retries = l3.filter((r) => r.escalated);
  const row = main.rows.find((r) => r.kind === "hybrid")!;
  assert.equal(row.fallbackPass, retries.filter((r) => r.pass).length);
  assert.equal(row.fallbackFalseNone, retries.filter((r) => r.finalReview === "abstention").length);
  assert.equal(row.fallbackMs, +(retries.reduce((s, r) => s + r.fallbackMs!, 0) / 360).toFixed(2));
  assert.equal(
    row.fallbackCost,
    +(retries.reduce((s, r) => s + r.fallbackCost!, 0) / 360).toFixed(6),
  );
  assert.equal(row.checkMs, +(l3.reduce((s, r) => s + r.checkMs!, 0) / 360).toFixed(4));
  assert.ok(
    records
      .filter((d) => d.level !== "L3" && d.arm === "hybrid")
      .every((d) => !d.escalated && d.checkMs === 0),
  );
});

test("retry time and usage are included once and unanswered failures remain failures", () => {
  const t = p.tasks.find((t) => t.level === "L3" && t.answer !== "NONE")!;
  const a = p.settings.arms.find((a) => a.id === "hybrid")!;
  const first = {
    model: "GLM-5.2",
    ms: 309,
    input: 333,
    output: 2,
    finish: "stop" as const,
    answer: "NONE",
  };
  const retry = { ...first, model: "Qwen3.8-Max", ms: 412, input: 405 };
  const d = {
    task: t.id,
    arm: a.id,
    repeat: 1,
    localMs: 0.25,
    checkMs: 0.13,
    calls: [first, retry],
  };
  const s = rescore(t, a, d);
  assert.equal(s.pass, false);
  assert.equal(s.fallbackFalseNone, true);
  assert.equal(s.ms, 721.25);
  assert.equal(s.cost, price(first) + price(retry));
  assert.equal(s.tokens, 742);
  assert.throws(() => rescore(t, a, { ...d, calls: [first] }), /path/);
  assert.throws(
    () => rescore(t, a, { ...d, calls: [{ ...first, answer: t.answer }, retry] }),
    /path/,
  );
  const raw = read("-observations");
  delete raw.decisions[0].checkMs;
  assert.throws(() => replay(p, raw), /checkMs/);
});
