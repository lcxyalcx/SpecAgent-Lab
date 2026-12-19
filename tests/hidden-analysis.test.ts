import assert from "node:assert/strict";
import test from "node:test";
import { arms } from "../src/lib/suite/current";
import { analyzeHidden, swapTail, type Observation } from "../src/lib/suite/hidden-analysis";

test("whole-task label swaps agree with exhaustive paired permutations", () => {
  for (const diff of [
    [0, 0],
    [3, -3],
    [1, 1, 1],
    [0, -1, 2, 3, -1, 3],
    [1, -1, 3, 1, 1, 2, 3],
  ]) {
    const observed = Math.abs(diff.reduce((s, x) => s + x, 0));
    const possibilities = diff.reduce((all, x) => all.flatMap((s) => [s - x, s + x]), [0]);
    const extreme = possibilities.filter((s) => Math.abs(s) >= observed).length;
    assert.equal(swapTail(diff), extreme / possibilities.length);
  }
  assert.equal(swapTail(Array(100).fill(3)), 2 ** -99);
});

function fixture(repeats = 3) {
  const observations: Observation[] = [];
  const groups = ["budget", "priority", "capacity", "store", "rollback"] as const;
  let id = 0;
  for (const lang of ["en", "zh"] as const) {
    for (const group of groups) {
      for (const size of [625, 1024] as const) {
        for (let k = 0; k < 5; k++, id++) {
          for (const [i, arm] of arms.entries()) {
            for (let repeat = 1; repeat <= repeats; repeat++) {
              const escalated = arm.models.length === 2 && repeat === repeats;
              observations.push({
                task: String(id).padStart(3, "0"),
                lang,
                group,
                size,
                arm: arm.id,
                repeat,
                pass: [repeat === 1, repeat <= 2, k < 4, k < 4, lang === "en", k < 3, k >= 2][i],
                ms: id * repeats + repeat,
                cost: 0.00002 * (i + 1) + (escalated ? 0.001 : 0),
                escalated,
                truncated: i === 0 && k === 4 && repeat === repeats,
              });
            }
          }
        }
      }
    }
  }
  return observations;
}

test("balanced reports rank within boards and pool measured decisions across all repeats", () => {
  const { all, en, zh } = analyzeHidden(fixture(), 3);
  assert.deepEqual([all.n, en.n, zh.n], [100, 50, 50]);
  assert.deepEqual(
    all.rows.map((r) => r.rank),
    [1, 1, 3, 4, 1, 1, 3],
  );
  assert.deepEqual(
    all.rows.map((r) => r.score),
    [80, 80, 66.67, 33.33, 60, 60, 50],
  );
  assert.deepEqual(
    all.rows.map((r) => r.team),
    [false, false, false, false, true, true, true],
  );
  assert.equal(all.rows[4].name, "GPT-6 Luna → GPT-6.2 Sol");
  assert.equal(all.rows[4].cost, 0.453333);
  assert.equal(all.rows[4].escalation, 33.33);
  assert.equal(all.rows[4].mean, 150.5);
  assert.equal(all.rows[4].p95, 285);
  assert.equal(all.rows[3].truncated, 20);
  assert.equal(zh.rows[3].truncated, 10);
  assert.equal(en.rows[4].score, 100);
  assert.equal(zh.rows[6].score, 0);
  assert.equal(all.rows[0].stable, 80);
  assert.equal(all.rows[0].variable, 0);
  assert.equal(all.rows[3].stable, 0);
  assert.equal(all.rows[3].variable, 100);
  assert.deepEqual(all.rows[3].rounds, [100, 0, 0]);
  assert.deepEqual(en.rows[0].sizes, [
    { name: "625", score: 80, n: 25 },
    { name: "1024", score: 80, n: 25 },
  ]);
  assert.deepEqual(
    all.rows[2].groups,
    ["budget", "priority", "capacity", "store", "rollback"].map((name) => ({
      name,
      score: 66.67,
      n: 20,
    })),
  );
});

test("paired draws keep tasks, strata and arms together, including every tied pair", () => {
  const observations = fixture();
  const result = analyzeHidden(observations, 3);
  assert.deepEqual(analyzeHidden(observations.reverse(), 3), result);
  const { all } = result;
  // Luna is correct on the first repeat of every task. The last team in the
  // combined ranking passes every English task and no Chinese task.
  assert.deepEqual(all.rows[3].ci, [33.33, 33.33]);
  assert.deepEqual(all.rows[6].ci, [50, 50]);
  // Sol and Astra have identical outcomes, with uncertainty in each marginal.
  assert.ok(all.rows[0].ci[0] < 80 && all.rows[0].ci[1] > 80);
  assert.deepEqual(all.pairs[0], {
    a: arms[2].id,
    b: arms[3].id,
    gap: 0,
    ci: [0, 0],
    adjusted: [0, 0],
    wins: 0,
    losses: 0,
    ties: 100,
    omitGroup: ["budget", "priority", "capacity", "store", "rollback"].map((name) => ({
      name,
      score: 0,
      n: 80,
    })),
    permutationP: 1,
    adjustedP: 1,
  });
  // Terra minus Luna is one of three repeats, not the subtraction of rounded scores.
  assert.equal(all.pairs[5].gap, 33.33);
  assert.equal(all.pairs[5].adjustedP, 9 * 2 ** -99);
  assert.deepEqual(all.pairs[5].ci, [33.33, 33.33]);
  const teamTie = all.pairs[6];
  assert.deepEqual([teamTie.wins, teamTie.losses, teamTie.ties], [40, 40, 20]);
  // For the pinned seed, ordinary bounds use ranks 500 and 19,500.
  // Dividing each tail by nine moves those to ranks 56 and 19,945.
  assert.deepEqual(teamTie.ci, [-17, 18]);
  assert.deepEqual(teamTie.adjusted, [-25, 24]);
  for (const report of Object.values(result)) {
    assert.equal(report.pairs.length, 9);
    for (const pair of report.pairs) {
      const a = report.rows.find((r) => r.id === pair.a)!;
      const b = report.rows.find((r) => r.id === pair.b)!;
      assert.equal(a.team, b.team);
      assert.ok(a.rank <= b.rank);
      assert.equal(pair.wins + pair.losses + pair.ties, report.n);
      assert.ok(pair.adjusted[0] <= pair.ci[0] && pair.adjusted[1] >= pair.ci[1]);
    }
  }
});

test("two complete repeats are supported, truncated or selectively repeated panels are rejected", () => {
  const observations = fixture(2);
  const { all } = analyzeHidden(observations, 2);
  assert.deepEqual(all.rows[0].rounds, [100, 100]);
  assert.equal(all.rows[0].stable, 100);
  for (const repeats of [1, 2.5, 3, 4]) assert.throws(() => analyzeHidden(observations, repeats));
  assert.throws(() => analyzeHidden(observations.slice(1), 2), /Incomplete/);
  const changed = (patch: Partial<Observation>) =>
    analyzeHidden([{ ...observations[0], ...patch }, ...observations.slice(1)], 2);
  assert.throws(() => changed({ repeat: 2 }), /Duplicate/);
  assert.throws(() => changed({ repeat: 3 }), /repeat/);
  assert.throws(() => changed({ arm: "unknown" }), /arm/);
  assert.throws(() => changed({ task: "extra" }), /distinct/);
  assert.throws(() => changed({ size: 1024 }), /metadata/);
  assert.throws(() => changed({ lang: "zh" }), /metadata/);
  assert.throws(() => changed({ group: "store" }), /metadata/);
  assert.throws(() => changed({ escalated: true }), /status/);
  assert.throws(() => changed({ truncated: true }), /status/);
  assert.throws(() => changed({ cost: -1 }));
  assert.throws(() => changed({ ms: Number.NaN }));
  for (const row of observations) if (row.task === "000") row.size = 1024;
  assert.throws(() => analyzeHidden(observations, 2), /stratum/);
});
