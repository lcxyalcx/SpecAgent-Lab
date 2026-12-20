import assert from "node:assert/strict";
import test from "node:test";
import { analyzeGraded } from "../src/lib/suite/graded-analysis";
import type { Arm, GradeRecord } from "../src/lib/suite/graded-types";

const arms: Arm[] = [
  ["A"],
  ["B"],
  ["C"],
  ["D"],
  ["A", "B"],
  ["A", "D"],
  ["C", "B"],
  ["C", "D"],
].map((models, i) => ({ id: String(i), models, name: models.join(" → ") }));

function fixture() {
  const records: GradeRecord[] = [];
  for (const level of ["L1", "L2", "L3"] as const) {
    for (const lang of ["en", "zh"] as const) {
      for (let k = 0; k < 20; k++) {
        for (const [i, arm] of arms.entries()) {
          for (let repeat = 1; repeat <= 3; repeat++) {
            const escalated = i >= 4 && repeat === 3;
            records.push({
              task: [level, lang, k].join("-"),
              lang,
              level,
              noSolution: k < 2,
              arm: arm.id,
              repeat,
              pass: [
                k < 10,
                k < 10,
                repeat === 1,
                repeat < 3,
                k < 10,
                level === "L1" || lang === "en",
                repeat === 1,
                repeat === 1,
              ][i],
              ms: 100 + k * 3 + repeat + (escalated ? 90 : 0),
              tokens: 500 + k + (escalated ? 100 : 0),
              escalated,
              truncated: i === 7 && repeat === 2,
            });
          }
        }
      }
    }
  }
  return records;
}

test("graded boards rank separately, preserve ties, distinguish solvable items and count fallback usage", () => {
  const data = fixture();
  const result = analyzeGraded(data, arms);
  assert.deepEqual(analyzeGraded(data.reverse(), arms), result);
  const { all, en, zh } = result;
  assert.deepEqual([all.all.n, all.L1.n, en.all.n, zh.L2.n], [120, 40, 60, 20]);
  assert.deepEqual(
    [all.all.noSolution, all.L1.noSolution, en.all.noSolution, zh.L2.noSolution],
    [12, 4, 6, 2],
  );
  const { rows } = all.all;
  assert.deepEqual(
    rows.map((r) => r.rank),
    [1, 2, 2, 4, 1, 2, 3, 3],
  );
  assert.deepEqual(
    rows.map((r) => r.id),
    ["3", "0", "1", "2", "5", "4", "6", "7"],
  );
  assert.deepEqual(
    rows.map((r) => r.score),
    [66.67, 50, 50, 33.33, 66.67, 50, 33.33, 33.33],
  );
  assert.equal(rows[1].correctNone, 36);
  assert.equal(rows[1].feasibleScore, 44.44);
  assert.equal(rows[1].vsSolo, null);
  assert.equal(rows[5].team, true);
  assert.equal(rows[5].mean, 160.5);
  assert.equal(rows[5].p95, 241);
  assert.equal(rows[5].tokens, 542.83);
  assert.equal(rows[5].escalation, 33.33);
  assert.equal(rows[7].truncated, 120);
  assert.deepEqual(rows[4].levels, { L1: 100, L2: 50, L3: 50 });
  assert.deepEqual(zh.L2.rows.find((r) => r.id === "5")!.levels, { L1: 100, L2: 0, L3: 0 });
});

test("graded bootstrap keeps all runs and arms together within language and level", () => {
  const { all, zh } = analyzeGraded(fixture(), arms);
  const { rows } = all.all;
  assert.deepEqual(rows[4].ci, [66.67, 66.67]);
  assert.deepEqual(zh.all.rows.find((r) => r.id === "5")!.ci, [33.33, 33.33]);
  assert.deepEqual(rows[0].ci, [66.67, 66.67]);
  // Half the tasks always pass and half always fail, so the zh L2 draw
  // counts are binomial(20, 0.5). The 95% quantiles are 6 and 14 tasks.
  assert.deepEqual(zh.L2.rows.find((r) => r.id === "4")!.ci, [30, 70]);
  assert.deepEqual(zh.L2.rows.find((r) => r.id === "6")!.vsSolo!.ci, [-36.67, 3.33]);
  assert.deepEqual(rows[5].ci, [40.83, 59.17]);
  // Arm 4 and its own fallback have exactly the same outcomes on every task.
  assert.deepEqual(rows[5].vsSolo, {
    id: "1",
    score: 0,
    ci: [0, 0],
    mean: 30,
    tokens: 33.33,
  });
  // One less hit on each task. Subtracting the rounded scores would give −33.34.
  assert.deepEqual(rows[7].vsSolo, {
    id: "3",
    score: -33.33,
    ci: [-33.33, -33.33],
    mean: 30,
    tokens: 33.33,
  });
});

test("discrimination requires disagreement between single-model majorities, ignoring teams", () => {
  const data = fixture();
  for (const row of data) {
    if (+row.arm >= 4) continue;
    const k = Number(row.task.split("-")[2]);
    const majority = k >= 10 || (k < 5 && row.arm === "3");
    row.pass = majority ? row.repeat !== 3 : row.repeat === 3;
  }
  const { all, en, zh } = analyzeGraded(data, arms);
  assert.deepEqual([all.all.mixed, all.L1.mixed, en.all.mixed, zh.L3.mixed], [30, 10, 15, 5]);
});

test("reject incomplete, imbalanced, inconsistent or malformed graded observations and rosters", () => {
  const data = fixture();
  const changed = (patch: Partial<GradeRecord>) =>
    analyzeGraded([{ ...data[0], ...patch }, ...data.slice(1)], arms);
  assert.throws(() => analyzeGraded(data.slice(1), arms), /Incomplete/);
  assert.throws(() => changed({ task: "extra" }), /distinct/);
  assert.throws(() => changed({ arm: "unknown" }), /arm/);
  assert.throws(() => changed({ repeat: 2 }), /Duplicate/);
  assert.throws(() => changed({ repeat: 4 }));
  assert.throws(() => changed({ level: "L3" }), /metadata/);
  assert.throws(() => changed({ noSolution: false }), /metadata/);
  assert.throws(() => changed({ lang: "zh" }), /metadata/);
  assert.throws(() => changed({ escalated: true }), /status/);
  assert.throws(() => changed({ truncated: true }), /status/);
  assert.throws(() => changed({ tokens: 0.5 }));
  assert.throws(() => changed({ ms: Number.NaN }));
  const roster = (a: Partial<Arm>) =>
    analyzeGraded(data, [...arms.slice(0, 7), { ...arms[7], ...a }]);
  assert.throws(() => roster({ id: arms[5].id }), /roster/);
  assert.throws(() => roster({ models: ["C", "X"] }), /roster/);
  assert.throws(() => roster({ models: ["A", "B"] }), /roster/);
  for (const row of data) if (row.task === data[0].task) row.noSolution = false;
  assert.throws(() => analyzeGraded(data, arms), /infeasible/);
});
