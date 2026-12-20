import assert from "node:assert/strict";
import test from "node:test";
import { analyzeRoutes } from "../src/lib/suite/adaptive-stats";
import type { RouteArm, RouteRecord } from "../src/lib/suite/adaptive-types";

const arms: RouteArm[] = [
  { id: "A", name: "A", models: ["A"], kind: "single", compact: false },
  { id: "B", name: "B", models: ["B"], kind: "single", compact: false },
  { id: "old", name: "A then B", models: ["A", "B"], kind: "v1", compact: false },
  { id: "direct", name: "Direct", models: ["A", "B"], kind: "direct", compact: false },
  { id: "adaptive", name: "Adaptive", models: ["A", "B"], kind: "v2", compact: false },
  { id: "adaptive-compact", name: "Compact", models: ["A", "B"], kind: "v2", compact: true },
];

function fixture() {
  const records: RouteRecord[] = [];
  for (const level of ["L1", "L2", "L3"] as const) {
    for (const lang of ["en", "zh"] as const) {
      for (let k = 0; k < 20; k++) {
        for (let repeat = 1; repeat <= 3; repeat++) {
          for (const [i, a] of arms.entries()) {
            const first =
              a.kind === "single" || a.kind === "v1" || level === "L1" ? a.models[0] : a.models[1];
            const extra = a.kind === "v1" && repeat === 2;
            records.push({
              task: [level, lang, k].join("-"),
              level,
              lang,
              repeat,
              first,
              arm: a.id,
              noSolution: k < 2,
              pass: [
                k < 10,
                k >= 10,
                repeat === 1,
                level === "L1" || lang === "en",
                k < 10,
                repeat < 3,
              ][i],
              ms: 100 + 10 * k + repeat + i + 0.1234 + (extra ? 90 : 0),
              localMs: 0.1234,
              tokens: 1000 + k + repeat - i + (extra ? 60 : 0),
              cost: k * 0.01 + 0.04 + i * 0.0000001 + (extra ? 0.003 : 0),
              escalated: extra,
              truncated: a.kind === "v1" && repeat === 3,
            });
          }
        }
      }
    }
  }
  return records;
}

test("adaptive reports use all records, keep independent rankings and enumerate each directional comparison", () => {
  const data = fixture();
  const result = analyzeRoutes(data, arms);
  assert.deepEqual(result, analyzeRoutes(data.reverse(), arms));
  const { all, zh, en } = result;
  assert.deepEqual([all.all.n, all.L1.n, zh.all.n, en.L3.n], [120, 40, 60, 20]);
  const { rows, pairs } = all.all;
  assert.ok(rows.every((r) => !("checkMs" in r) && !("fallbackCost" in r)));
  assert.ok(pairs.every((p) => !("joint" in p)));
  assert.deepEqual(
    rows.map((r) => [r.id, r.rank]),
    [
      ["A", 1],
      ["B", 1],
      ["direct", 1],
      ["adaptive-compact", 1],
      ["adaptive", 3],
      ["old", 4],
    ],
  );
  assert.equal(pairs.length, 2 * (arms.length - 1));
  assert.ok(pairs.every((p) => p.a.startsWith("adaptive") && p.a !== p.b));
  for (const a of ["adaptive", "adaptive-compact"]) {
    assert.deepEqual(
      pairs.filter((p) => p.a === a).map((p) => p.b),
      arms.map((r) => r.id).filter((b) => b !== a),
    );
  }
  assert.deepEqual(rows[2].first, { A: 120, B: 240 });
  assert.deepEqual(rows[5].first, { A: 360, B: 0 });
  assert.equal(rows[5].truncated, 120);
  assert.equal(rows[5].escalation, 33.33);
  assert.equal(rows[5].localMs, 0.1234);
  assert.equal(rows[5].mean, 229.12); // Includes fallback. Local work already in ms.
  assert.equal(rows[5].tokens, 1029.5);
  assert.equal(rows[5].cost, 0.136);
  assert.equal(rows[0].p95, 283.1234);
  assert.deepEqual(zh.L3.rows.find((r) => r.id === "direct")!.levels, { L1: 100, L2: 0, L3: 0 });
});

test("every bootstrap draw pairs complete tasks and all metrics within language and level", () => {
  const { all, zh } = analyzeRoutes(fixture(), arms);
  const { rows, pairs } = all.all;
  // The direct route's hit count is constant within each stratum.
  assert.deepEqual(rows[2].ci, [66.67, 66.67]);
  // Each of the 20 tasks in a cell passes three times or never.
  // The number of passing tasks is binomial(20,0.5) with endpoints 6 and 14.
  assert.deepEqual(zh.L2.rows.find((r) => r.id === "adaptive")!.ci, [30, 70]);
  const versusB = zh.L2.pairs.find((p) => p.a === "adaptive" && p.b === "B")!;
  assert.deepEqual(versusB.score, { gap: 0, ci: [-40, 40] });
  // Identical pass flags across arms and a constant difference per task,
  // including a cost gap smaller than the normal rounding precision.
  const versusA = pairs.find((p) => p.a === "adaptive" && p.b === "A")!;
  assert.deepEqual(versusA.score, { gap: 0, ci: [0, 0] });
  assert.deepEqual(versusA.mean, { gap: 4, ci: [4, 4] });
  assert.deepEqual(versusA.tokens, { gap: -4, ci: [-4, -4] });
  assert.deepEqual(versusA.cost, { gap: 4e-7, ci: [4e-7, 4e-7] });
  const tiny = pairs.find((p) => p.a === "adaptive" && p.b === "adaptive-compact")!;
  assert.deepEqual(tiny.cost, { gap: -1e-7, ci: [-1e-7, -1e-7] });
  const versusOld = pairs.find((p) => p.a === "adaptive-compact" && p.b === "old")!;
  // Two hits vs one on each task. Rounded score subtraction would give 33.34.
  assert.deepEqual(versusOld.score, { gap: 33.33, ci: [33.33, 33.33] });
  assert.deepEqual(versusOld.mean, { gap: -27, ci: [-27, -27] });
  assert.deepEqual(versusOld.tokens, { gap: -23, ci: [-23, -23] });
});

test("route analysis rejects missing, duplicate, inconsistent or unpriced decisions", () => {
  const data = fixture();
  const change = (patch: Partial<RouteRecord>) =>
    analyzeRoutes([{ ...data[0], ...patch }, ...data.slice(1)], arms);
  assert.throws(() => analyzeRoutes(data.slice(1), arms), /Incomplete/);
  assert.throws(() => analyzeRoutes(data, [...arms, arms[0]]), /duplicate/);
  assert.throws(() => change({ task: "extra" }), /distinct/);
  assert.throws(() => change({ arm: "bad" }), /arm/);
  assert.throws(() => change({ lang: "zh" }), /metadata/);
  assert.throws(() => change({ level: "L2" }), /metadata/);
  assert.throws(() => change({ repeat: 2 }), /Duplicate/);
  assert.throws(() => change({ repeat: 4 }));
  assert.throws(() => change({ first: "B" }), /outcome/);
  assert.throws(() => change({ truncated: true }), /outcome/);
  assert.throws(() => change({ escalated: true }), /outcome/);
  assert.throws(() => change({ ms: 0, localMs: 1 }), /outcome/);
  assert.throws(() => change({ tokens: 1.5 }));
  assert.throws(() => change({ cost: Number.NaN }));
  assert.throws(() => change({ cost: undefined }));
  for (const d of data) if (d.task === data[0].task) d.noSolution = false;
  assert.throws(() => analyzeRoutes(data, arms), /infeasible/);
});

const hybridArms: RouteArm[] = [
  ...arms,
  ...["time-tie", "cost-tie", "dearer", "uncertain"].map((id) => ({
    id,
    name: id,
    models: [id],
    kind: "single" as const,
    compact: false,
  })),
  { id: "mixed", name: "Mixed input", models: ["A", "B"], kind: "mixed", compact: false },
  { id: "hybrid", name: "Hybrid", models: ["A", "B"], kind: "hybrid", compact: false },
];

function hybridFixture(): RouteRecord[] {
  const old = fixture();
  const data = old.map((t) => {
    const escalated = t.escalated || (t.arm === "adaptive" && t.level === "L1" && t.repeat === 2);
    return {
      ...t,
      escalated,
      checkMs: 0.015,
      fallbackMs: escalated ? 90 : 0,
      fallbackCost: escalated ? 0.003 : 0,
      fallbackPass: escalated && t.pass,
    };
  });
  for (const t of old.filter((r) => r.arm === "A")) {
    for (const { id } of hybridArms.slice(arms.length)) {
      const hybrid = id === "hybrid";
      const bundle = t.level === "L3";
      const escalated = hybrid && bundle && t.lang === "en" && t.repeat === 1;
      data.push({
        ...t,
        arm: id,
        first: hybrid || id === "mixed" ? (bundle ? "B" : "A") : id,
        pass: id === "uncertain" ? Number(t.task.split("-")[2]) > 10 : t.pass,
        ms: hybrid || id === "time-tie" ? 130 : 130.00001,
        cost: hybrid || id === "cost-tie" ? 0.2 : id === "dearer" ? 0.1999999 : 0.2000001,
        escalated,
        checkMs: hybrid && bundle ? 0.075 : 0,
        fallbackMs: escalated ? 90 : 0,
        fallbackCost: escalated ? 0.003 : 0,
        fallbackPass: escalated && t.pass,
      });
    }
  }
  return data;
}

test("Hybrid 120 reports all-arm overhead per decision and applies the three paired criteria before display rounding", () => {
  const { all, en, zh } = analyzeRoutes(hybridFixture(), hybridArms);
  const { pairs, rows } = all.all;
  assert.equal(rows.length, 12);
  assert.equal(pairs.length, 11);
  assert.ok(pairs.every((p) => p.a === "hybrid" && p.b !== "hybrid"));
  assert.deepEqual(
    pairs.map((p) => p.b),
    hybridArms.slice(0, -1).map((a) => a.id),
  );
  for (const report of [all, en, zh]) {
    for (const slice of Object.values(report)) {
      assert.ok(
        slice.rows.every(
          (r) =>
            r.fallbackMs !== undefined &&
            r.checkMs !== undefined &&
            r.fallbackPass !== undefined &&
            r.fallbackCost !== undefined,
        ),
      );
    }
  }
  const h = rows.find((r) => r.id === "hybrid")!;
  assert.deepEqual([h.mean, h.cost, h.localMs, h.checkMs], [130, 0.2, 0.1234, 0.025]);
  assert.deepEqual([h.fallbackMs, h.fallbackCost, h.fallbackPass], [5, 0.000167, 10]);
  assert.deepEqual(h.first, { A: 240, B: 120 });
  const en3 = en.L3.rows.find((r) => r.id === "hybrid")!;
  assert.deepEqual(
    [en3.fallbackMs, en3.fallbackCost, en3.fallbackPass, en3.checkMs],
    [30, 0.001, 10, 0.075],
  );
  assert.equal(zh.L3.rows.find((r) => r.id === "hybrid")!.fallbackMs, 0);
  assert.equal(en.L1.rows.find((r) => r.id === "hybrid")!.checkMs, 0);
  const v2 = all.L1.rows.find((r) => r.id === "adaptive")!;
  assert.deepEqual([v2.fallbackMs, v2.fallbackCost, v2.fallbackPass], [30, 0.001, 20]);
  const pair = (b: string) => pairs.find((p) => p.b === b)!;
  // The two reported means round to the same value. The paired deltas do not.
  const matched = pair("mixed");
  assert.deepEqual(matched.score.ci, [0, 0]);
  assert.deepEqual(matched.mean.ci, [-0.00001, -0.00001]);
  assert.deepEqual(matched.cost.ci, [-1e-7, -1e-7]);
  assert.equal(matched.joint, true);
  for (const b of ["time-tie", "cost-tie", "dearer", "uncertain"])
    assert.equal(pair(b).joint, false);
  assert.equal(pair("dearer").cost.ci[1], 1e-7);
  assert.equal(pair("uncertain").score.gap, 5);
  assert.ok(pair("uncertain").score.ci[0] < 0);
});

test("Hybrid 120 requires complete, consistent timings and fallback costs, even for baseline arms", () => {
  const data = hybridFixture();
  const change = (arm: string, patch: Partial<RouteRecord>) => {
    const i = data.findIndex((r) => r.arm === arm && (arm !== "hybrid" || r.escalated));
    const records = data.slice();
    records[i] = { ...data[i], ...patch };
    return () => analyzeRoutes(records, hybridArms);
  };
  assert.throws(change("A", { checkMs: undefined }));
  assert.throws(change("adaptive", { fallbackCost: undefined }));
  assert.throws(change("A", { checkMs: 0.3 }), /outcome/);
  assert.throws(change("mixed", { escalated: true }), /outcome/);
  assert.throws(change("A", { fallbackMs: 0.01 }), /outcome/);
  assert.throws(change("A", { fallbackCost: 0.01 }), /outcome/);
  assert.throws(change("hybrid", { fallbackPass: false }), /outcome/);
  assert.throws(change("hybrid", { fallbackCost: 0.201 }), /outcome/);
  assert.throws(change("hybrid", { fallbackMs: 130 }), /outcome/);
  assert.throws(change("hybrid", { checkMs: -1 }));
  assert.throws(change("hybrid", { fallbackMs: Infinity }));
});
