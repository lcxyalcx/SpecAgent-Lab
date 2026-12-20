import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { expand, scoreOpenAI } from "../scripts/graded/expand";
import { checkedPanel } from "../scripts/graded/manifest";
import { hash } from "../scripts/hidden/plan";
import { extension } from "../scripts/hybrid/openai-plan";
import { analyzeExpandedGraded, analyzeGraded } from "../src/lib/suite/graded-analysis";
import type { GradedRelease } from "../src/lib/suite/graded-types";

const p = checkedPanel();
const plan = extension("graded");
const read = (suffix: string) =>
  JSON.parse(readFileSync("public/benchmark/graded" + suffix + ".json", "utf8"));
const base: GradedRelease = read("");

// Each Luna draft is invalid. Other models always return the reference,
// making every fallback and every disagreement predictable.
function fixture() {
  const decisions = plan.arms.flatMap((arm) =>
    p.tasks.flatMap((task) =>
      [1, 2, 3].map((repeat) => ({
        task: task.id,
        arm: arm.id,
        repeat,
        checkMs: arm.kind === "single" ? 0 : 0.25,
        localMs: 0.75,
        calls: arm.models.map((model) => ({
          model,
          answer: model === "gpt-6-luna" ? null : task.answer,
          finish: "stop",
          ms: 10,
          input: 100,
          output: 20,
        })),
      })),
    ),
  );
  return {
    version: plan.version,
    datasetHash: plan.datasetHash,
    protocolHash: plan.protocolHash,
    arms: plan.arms,
    createdAt: "2026-12-20T10:00:00.000Z",
    interruptions: 1,
    attempts: [{ key: "1/G001/luna+gpt-6.2-sol/1", status: 429 }],
    decisions,
  };
}

test("Graded expansion counts all single-model votes, serial calls and local processing once", () => {
  const raw = fixture();
  const { result, detail, observations } = expand(raw);
  assert.deepEqual(result.roster, [...p.arms, ...plan.arms]);
  assert.deepEqual(result.openai, {
    createdAt: raw.createdAt,
    decisions: 2520,
    calls: 3600,
    interruptions: 1,
    tokens: 432000,
    totalUsd: 1.6128,
    recordHash: hash(raw),
    arms: plan.arms.map((a) => a.id),
  });
  assert.equal(result.createdAt, base.createdAt);
  assert.equal(result.recordHash, hash(observations));
  assert.equal(detail.recordHash, result.recordHash);
  assert.equal(result.calls, base.calls + 3600);
  assert.equal(result.tokens, base.tokens + 432000);
  assert.equal(result.decisions, 5400);
  assert.deepEqual(observations.attempts, raw.attempts);
  assert.deepEqual(result.vendor, base.vendor);
  assert.equal(result.reports.all.all.mixed, 120);
  assert.ok(Object.values(detail.items).every((item) => item.mixed));
  const row = result.reports.all.all.rows.find((r) => r.id === "luna+gpt-6.2-sol")!;
  assert.equal(row.mean, 20.75);
  assert.equal(row.p95, 20.75);
  assert.equal(row.tokens, 240);
  assert.equal(row.escalation, 100);
  assert.deepEqual(row.vsSolo, { id: "gpt-6.2-sol", score: 0, ci: [0, 0], mean: 10, tokens: 120 });
});

test("the expanded roster cannot weaken the original 2×2 requirement or omit a registered pair", () => {
  assert.throws(() => analyzeGraded([], [...p.arms, ...plan.arms]), /2×2/);
  assert.throws(() => analyzeExpandedGraded([], p.arms.slice(1), plan.arms), /2×2/);
  assert.throws(() => analyzeExpandedGraded([], p.arms, plan.arms.slice(1)), /roster/);
  const swapped = plan.arms.map((arm) => ({ ...arm, models: [...arm.models].reverse() }));
  assert.throws(() => analyzeExpandedGraded([], p.arms, swapped), /roster/);
});

test("Graded rejects stale metadata, incomplete panels, mismatched paths and leaked fields", () => {
  const raw = fixture();
  const { decisions } = raw;
  assert.throws(() => scoreOpenAI(p, { ...raw, protocolHash: "other" }), /protocolHash/);
  assert.throws(() => scoreOpenAI(p, { ...raw, datasetHash: "pilot" }), /datasetHash/);
  assert.throws(() => scoreOpenAI(p, { ...raw, arms: raw.arms.slice(1) }), /roster/);
  assert.throws(() => scoreOpenAI(p, { ...raw, decisions: decisions.slice(1) }), /Incomplete/);
  assert.throws(() => scoreOpenAI(p, { ...raw, interruptions: 0 }), /attempt/);
  const [solo] = decisions;
  const team = decisions.find((d) => d.calls.length === 2)!;
  const invalid = (row: typeof solo, patch: object) =>
    scoreOpenAI(p, { ...raw, decisions: decisions.map((d) => d === row ? { ...d, ...patch } : d) });
  assert.throws(() => invalid(solo, { repeat: 2 }), /Duplicate/);
  assert.throws(() => invalid(solo, { checkMs: 0.1 }), /check time/);
  assert.throws(() => invalid(team, { checkMs: 0.8 }), /check time/);
  assert.throws(() => invalid(team, { calls: team.calls.slice(0, 1) }), /fallback/);
  assert.throws(() => invalid(team, { calls: [...team.calls].reverse() }), /mismatch/);
  const call = (patch: object) => invalid(solo, { calls: [{ ...solo.calls[0], ...patch }] });
  assert.throws(() => call({ output: plan.cap + 1 }), /cap/);
  assert.throws(() => call({ request: "private" }), /request/);
});

test("published Graded expansion replays every slice and preserves the original paired estimates", () => {
  const { result, detail, observations } = expand();
  const extra = read("-openai-observations");
  assert.deepEqual(observations, read("-expanded-observations"));
  assert.deepEqual(result, read("-expanded"));
  assert.deepEqual(detail, read("-expanded-items"));
  assert.equal(result.openai.recordHash, hash(extra));
  assert.equal(result.recordHash, hash(observations));
  assert.deepEqual(result.vendor, base.vendor);
  assert.deepEqual(observations.decisions, [...read("-observations").decisions, ...extra.decisions]);
  for (const lang of ["all", "zh", "en"] as const)
    for (const level of ["all", "L1", "L2", "L3"] as const) {
      const { rows, mixed } = result.reports[lang][level];
      assert.equal(rows.filter((r) => !r.team).length, 8);
      assert.equal(rows.filter((r) => r.team).length, 7);
      const tasks = p.tasks.filter(
        (t) => (lang === "all" || t.lang === lang) && (level === "all" || t.level === level),
      );
      assert.equal(mixed, tasks.filter((t) => detail.items[t.id].mixed).length);
      for (const old of base.reports[lang][level].rows) {
        const row = rows.find((r) => r.id === old.id)!;
        assert.deepEqual({ ...row, rank: old.rank }, old);
      }
    }
});
