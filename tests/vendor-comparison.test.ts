import assert from "node:assert/strict";
import test from "node:test";
import type { Observation } from "../src/lib/suite/hidden-analysis";
import { vendorComparison } from "../src/lib/suite/vendor-comparison";

const grid = [["AA", "AB"], ["BA", "BB"]] as const;
function panel() {
  const observations: Observation[] = [];
  const groups = ["budget", "priority", "capacity", "store", "rollback"] as const;
  let task = 0;
  for (const lang of ["en", "zh"] as const) {
    for (const group of groups) {
      for (const size of [625, 1024] as const) {
        for (let k = 0; k < 5; k++, task++) {
          for (const [i, arm] of grid.flat().entries()) {
            for (let repeat = 1; repeat <= 3; repeat++) {
              observations.push({
                task: String(task).padStart(3, "0"),
                lang,
                group,
                size,
                arm,
                repeat,
                pass: repeat <= [0, 1, 3, 2][i],
                escalated: repeat <= [3, 2, 0, 1][i],
                truncated: false,
                ms: [120, 90, 110, 180][i] + (lang === "zh" ? [25, 45, 45, 25][i] : 0),
                tokens: [102, 108, 155, 202][i],
                cost: null,
              });
            }
          }
        }
      }
    }
  }
  return observations;
}

test("compare both diagonals on paired tasks and subtract before rounding", () => {
  const observations = panel();
  const results = vendorComparison(observations, grid);
  const { all, en, zh } = results;
  assert.deepEqual([all.n, en.n, zh.n], [100, 50, 50]);
  assert.deepEqual(all.grid, grid);
  assert.deepEqual(all.same, { score: 33.33, escalation: 66.67, mean: 162.5, tokens: 152 });
  assert.deepEqual(all.cross, { score: 66.67, escalation: 33.33, mean: 122.5, tokens: 131.5 });
  assert.deepEqual(all.delta, { score: 33.33, escalation: -33.33, mean: -40, tokens: -20.5 });
  assert.deepEqual(all.ci, {
    score: [33.33, 33.33],
    escalation: [-33.33, -33.33],
    mean: [-40, -40],
    tokens: [-20.5, -20.5],
  });
  assert.deepEqual(en.ci.mean, [-50, -50]);
  assert.deepEqual(zh.ci.mean, [-30, -30]);
  observations.push({ ...observations[0], arm: "not-selected", tokens: undefined, repeat: 99 });
  assert.deepEqual(vendorComparison(observations.reverse(), grid), results);
});

test("paired uncertainty vanishes for equal configurations even with task and repeat variation", () => {
  const observations = panel().map((o) => ({
    ...o,
    pass: Number(o.task) % 2 === 0 && o.repeat === 1,
    escalated: o.group === "budget",
    ms: Number(o.task) + 10,
    tokens: 100 + o.repeat,
  }));
  for (const result of Object.values(vendorComparison(observations, grid))) {
    assert.deepEqual(result.same, result.cross);
    assert.deepEqual(result.delta, { score: 0, escalation: 0, mean: 0, tokens: 0 });
    for (const ci of Object.values(result.ci)) assert.deepEqual(ci, [0, 0]);
  }
});

test("the same whole-task draws apply to all four descriptive intervals", () => {
  const data = panel();
  for (const o of data) {
    const k = Number(o.task) % 5;
    const cross = o.arm === "AB" || o.arm === "BA";
    o.pass = cross ? k < 2 : k >= 3;
    o.escalated = o.pass;
    o.ms = 500 + 100 * Number(o.pass);
    o.tokens = 1000 + 100 * Number(o.pass);
  }
  const { all } = vendorComparison(data, grid);
  assert.equal(all.delta.score, 0);
  // Every stratum has two positive task differences, two negative and one tie.
  for (const ci of Object.values(all.ci)) assert.deepEqual(ci, [-17, 18]);
});

test("invalid grids, incomplete panels, conflicting metadata and missing usage fail closed", () => {
  const data = panel();
  assert.throws(() => vendorComparison(data, [grid[0], grid[0]]), /distinct/);
  assert.throws(() => vendorComparison(data.slice(1), grid), /Incomplete/);
  assert.throws(() => vendorComparison(data.slice(12), grid), /100 tasks/);
  const changed = (patch: Partial<Observation>) =>
    vendorComparison([{ ...data[0], ...patch }, ...data.slice(1)], grid);
  assert.throws(() => changed({ repeat: 2 }), /Duplicate/);
  assert.throws(() => changed({ repeat: 4 }));
  assert.throws(() => changed({ lang: "zh" }), /metadata/);
  assert.throws(() => changed({ pass: true, truncated: true }), /Truncated/);
  assert.throws(() => changed({ tokens: undefined }));
  assert.throws(() => changed({ ms: Number.NaN }));
  for (const o of data) if (o.task === "000") o.size = 1024;
  assert.throws(() => vendorComparison(data, grid), /stratum/);
});
