import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkedPanel } from "../scripts/graded/manifest";
import { scorePanel, scoreDecision, publicCall } from "../scripts/graded/score";
import { eligible, keep } from "../scripts/graded/tasks";

const p = checkedPanel();
const source = () => JSON.parse(readFileSync("public/benchmark/graded-observations.json", "utf8"));
test("all public Graded 120 results replay from per-call decisions", () => {
  const raw = source();
  const { result: release, detail } = scorePanel(p, raw);
  assert.deepEqual(detail, JSON.parse(readFileSync("public/benchmark/graded-items.json", "utf8")));
  assert.deepEqual(release, JSON.parse(readFileSync("public/benchmark/graded.json", "utf8")));
  assert.equal(release.decisions, 2880);
  for (const lang of ["all", "zh", "en"] as const)
    for (const level of ["all", "L1", "L2", "L3"] as const) {
      const report = release.reports[lang][level];
      const tasks = p.tasks.filter(
        (t) => (lang === "all" || t.lang === lang) && (level === "all" || t.level === level),
      );
      assert.equal(report.mixed, tasks.filter((t) => detail.items[t.id].mixed).length);
      for (const r of report.rows) {
        const hits = tasks.reduce((n, t) => n + detail.items[t.id].hits[r.id], 0);
        assert.ok(Math.abs(r.score - (100 * hits) / (release.repeats * tasks.length)) < 0.0051);
      }
      const { same, cross, grid } = release.vendor[lang][level];
      const avg = (a: string, b: string) =>
        report.rows.filter((r) => r.id === a || r.id === b).reduce((n, r) => n + r.score, 0) / 2;
      assert.ok(Math.abs(avg(grid[0][0], grid[1][1]) - same.score) <= 0.011);
      assert.ok(Math.abs(avg(grid[0][1], grid[1][0]) - cross.score) <= 0.011);
      assert.equal(report.noSolution, report.n / 10);
    }
  const totals = release.reports.all.all.rows.reduce(
    (s, r) => s + Math.round(r.escalation * 3.6),
    2880,
  );
  assert.equal(release.calls, totals);
});
test("freeze excludes pilots, guard rejects changed metadata, route or private fields", () => {
  const raw = source();
  assert.equal(p.datasetHash, "394f8ea41a40f14af104a5fc86f3b9405d3df1a603d6080c54a7527dfc618be2");
  assert.throws(() => scorePanel(p, { ...raw, datasetHash: "pilot" }), /fingerprint/);
  const i = raw.decisions.findIndex((d: { calls: unknown[] }) => d.calls.length === 2);
  const next = raw.decisions[i].calls.pop();
  assert.throws(() => scorePanel(p, raw), /fallback/);
  raw.decisions[i].calls.push({ ...next, request: "must remain private" });
  assert.throws(() => scorePanel(p, raw), /request/);
  const [trial] = raw.decisions;
  const sanitized = publicCall({ ...trial.calls[0], answer: "raw details", request: "private" });
  assert.equal(sanitized.answer, null);
  assert.equal("request" in sanitized, false);
});
test("routing keeps feasible suboptimal answers, never malformed or incomplete ones, and includes both calls", () => {
  const t = p.tasks.find((t) => t.level === "L3" && t.answer !== "NONE")!;
  const other = eligible(t, t.after)[1].code;
  assert.notEqual(other, t.answer);
  assert.equal(keep(t, other), true);
  assert.equal(keep(t, other.split("-").reverse().join("-")), false);
  const { id, models } = p.arms.find((a) => a.models.length === 2)!;
  const draft = {
    model: models[0],
    answer: other,
    finish: "stop" as const,
    ms: 10,
    input: 21,
    output: 4,
  };
  const next = {
    model: models[1],
    answer: t.answer,
    finish: "stop" as const,
    ms: 30,
    input: 21,
    output: 9,
  };
  const base = { task: t.id, arm: id, repeat: 1 };
  const kept = scoreDecision(t, models, { ...base, calls: [draft] });
  assert.equal(kept.pass, false);
  assert.equal(kept.escalated, false);
  for (const failed of [
    { ...draft, answer: null },
    { ...draft, answer: "NONE" },
    { ...draft, answer: t.answer, finish: "length" as const },
  ]) {
    const r = scoreDecision(t, models, { ...base, calls: [failed, next] });
    assert.equal(r.pass, true);
    assert.equal(r.escalated, true);
    assert.equal(r.ms, 40);
    assert.equal(r.tokens, 55);
  }
});
