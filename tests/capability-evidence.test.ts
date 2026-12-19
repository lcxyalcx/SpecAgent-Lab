import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { arms, scoreBlindReview, type BlindTask } from "../src/lib/benchmark/blind-review";
import { gpuEnergy, type InferenceWindow } from "../src/lib/benchmark/gpu-energy";
import { parseHoldout } from "../src/lib/benchmark/holdout";
import { percentile } from "../src/lib/paired-stats";

type Timing = {
  ms: number; wh: number; weighted: number | null;
  turns: { ms: number; calls: [string, number, number, number, number, boolean, boolean][];
    check?: { escalated: boolean; reasons: string[]; finalReasons?: string[] } }[];
};
type Arm = typeof arms[number];
type Audit = {
  datasetSha256: string;
  windows: InferenceWindow[]; power: [number, number][];
  tasks: { id: string; answers: BlindTask; timing: Record<Arm, Timing> }[];
  metrics: Record<Arm, {
    latencyMs: number; p95TurnMs: number; wh: number; weighted: number | null;
    largeTurns: number; qualityGate: { escalatedTurns: number; checkedTurns: number };
  }>;
  review: ReturnType<typeof scoreBlindReview>;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const read = (name: string) => readFileSync("docs/zh/capability-" + name + ".json", "utf8").replaceAll("\r\n", "\n");
const mode = { baseline: "baseline", previous: "difficulty", capability: "quality" };

for (const name of ["holdout", "light"]) {
  test(name + " data reconcile across all three arms, including rejected generations", () => {
    const audit: Audit = JSON.parse(read(name + "-audit"));
    const source = read(name);
    assert.equal(createHash("sha256").update(source).digest("hex"), audit.datasetSha256);
    const cases = parseHoldout(JSON.parse(source), audit.datasetSha256.slice(0, 12));
    assert.deepEqual(cases.map(t => t.id), audit.tasks.map(t => t.id));
    assert.deepEqual(scoreBlindReview(audit.tasks, JSON.parse(read(name + "-ballots"))), audit.review);
    const energy = gpuEnergy(audit.windows, audit.power.map(([at, watts]) => ({ at, watts })));
    assert.equal(energy.tasks.length, 3 * cases.length);
    for (const arm of arms) {
      const rows = audit.tasks.map(t => t.timing[arm]);
      const turns = rows.flatMap(r => r.turns);
      const totals = audit.metrics[arm];
      assert.equal(turns.length, cases.length * 10);
      const times = turns.map(t => t.ms).sort((a, b) => a - b);
      assert.equal(sum(times), totals.latencyMs);
      assert.equal(percentile(times, 0.95), totals.p95TurnMs);
      assert.equal(totals.qualityGate.checkedTurns, turns.filter(t => t.check).length);
      assert.equal(totals.qualityGate.escalatedTurns, turns.filter(t => t.check?.escalated).length);
      const small = new Set(["draft", "small_direct"]);
      assert.equal(turns.filter(t => t.calls.some(c => !small.has(c[0]))).length, totals.largeTurns);
      for (const turn of turns) {
        if (arm === "capability") assert.ok(Array.isArray(turn.check?.finalReasons));
        assert.equal(turn.calls.filter(c => c[0] === "large_fallback").length, Number(!!turn.check?.escalated));
        if (turn.check?.escalated) {
          assert.ok(turn.calls.length > 1 && turn.check.reasons.length);
          assert.equal(turn.calls.at(-1)?.[0], "large_fallback");
        }
      }
      const weighted = sum(turns.flatMap(t => t.calls.map(([role, , input, output]) =>
        (small.has(role) ? 0.2 : 1) * (input + 4 * output))));
      if (totals.weighted !== null) assert.ok(Math.abs(weighted - totals.weighted) < 1e-6);
      assert.equal(sum(rows.map(r => r.wh)), totals.wh);
      for (const item of audit.tasks) {
        const row = energy.tasks.find(w => w.taskId === item.id && w.mode === mode[arm]);
        assert.equal(row?.wh, item.timing[arm].wh);
        assert.equal(item.answers[arm].answers.length, 10);
      }
    }
  });
}
