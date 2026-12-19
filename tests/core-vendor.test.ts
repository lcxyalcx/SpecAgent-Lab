import assert from "node:assert/strict";
import test from "node:test";
import { coreVendor, type CoreVendorObservation } from "../src/lib/suite/core-vendor";

const grid = [["AA", "AB"], ["BA", "BB"]] as const;
function fixture() {
  const data: CoreVendorObservation[] = [];
  for (let i = 0; i < 30; i++) {
    for (const lang of ["zh", "en"] as const) {
      for (const [a, arm] of grid.flat().entries()) {
        for (let repeat = 1; repeat <= 3; repeat++) {
          data.push({
            task: "task-" + i,
            lang,
            arm,
            repeat,
            pass: repeat <= [0, 1, 3, 2][a],
            escalated: repeat <= [3, 2, 0, 1][a],
            ms: [120, 90, 110, 180][a] + (lang === "zh" ? 10 : 0),
            tokens: [102, 108, 155, 202][a],
          });
        }
      }
    }
  }
  return data;
}

test("Core averages every decision and compares cross minus same before rounding", () => {
  const data = fixture();
  const result = coreVendor(data, grid);
  assert.deepEqual(coreVendor(data.reverse(), grid), result);
  const { all, en, zh } = result;
  assert.deepEqual([all.n, en.n, zh.n], [30, 30, 30]);
  assert.deepEqual(all.grid, grid);
  assert.deepEqual(all.same, { score: 33.33, escalation: 66.67, mean: 155, tokens: 152 });
  assert.deepEqual(all.cross, { score: 66.67, escalation: 33.33, mean: 105, tokens: 131.5 });
  assert.deepEqual(all.delta, { score: 33.33, escalation: -33.33, mean: -50, tokens: -20.5 });
  assert.equal(en.same.mean, 150);
  assert.equal(zh.same.mean, 160);
  assert.deepEqual(all.ci.score, [33.33, 33.33]);
});

test("opposite translation effects cancel in every paired draw, across all four metrics", () => {
  const data = fixture();
  for (const row of data) {
    const cross = row.arm === "AB" || row.arm === "BA";
    const early = Number(row.task.split("-")[1]) < 15;
    row.pass = (early === cross) === (row.lang === "en");
    row.escalated = row.pass;
    row.ms = 150 + 100 * Number(row.pass);
    row.tokens = 720 + 100 * Number(row.pass);
  }
  const { all, en, zh } = coreVendor(data, grid);
  for (const ci of Object.values(all.ci)) assert.deepEqual(ci, [0, 0]);
  for (const report of [en, zh]) {
    assert.ok(report.ci.score[0] < -25 && report.ci.score[1] > 25);
    for (const ci of Object.values(report.ci)) assert.deepEqual(ci, report.ci.score);
  }
});

test("Core requires complete matched IDs, four distinct arms and three metered repeats", () => {
  const data = fixture();
  assert.throws(() => coreVendor(data.slice(1), grid), /720/);
  assert.throws(() => coreVendor(data, [grid[0], grid[0]]), /distinct/);
  const changed = (patch: Partial<CoreVendorObservation>) =>
    coreVendor([{ ...data[0], ...patch }, ...data.slice(1)], grid);
  assert.throws(() => changed({ task: "unmatched" }), /matched/);
  assert.throws(() => changed({ arm: "other" }), /arm/);
  assert.throws(() => changed({ lang: "en" }), /Duplicate/);
  assert.throws(() => changed({ repeat: 2 }), /Duplicate/);
  assert.throws(() => changed({ repeat: 4 }));
  assert.throws(() => changed({ tokens: undefined }));
  assert.throws(() => changed({ ms: Number.NaN }));
});
