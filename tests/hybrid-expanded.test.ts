import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { RouteArm, RouteRelease } from "../src/lib/suite/adaptive-types";
import { models, prices, type CurrentModel } from "../src/lib/suite/current";
import { panel as adaptive } from "../scripts/adaptive/panel";
import { eligible } from "../scripts/graded/tasks";
import { hash } from "../scripts/hidden/plan";
import { expand, scoreOpenAI } from "../scripts/hybrid/expand";
import { extension, retry, wire } from "../scripts/hybrid/openai-plan";
import { panel as hybrid } from "../scripts/hybrid/panel";

type Supplement = Omit<ReturnType<typeof scoreOpenAI>["data"], "arms"> & { arms: RouteArm[] };
const [luna, terra, sol] = models;
const read = (file: string) =>
  JSON.parse(readFileSync("public/benchmark/" + file + ".json", "utf8"));

for (const run of ["hybrid", "adaptive"] as const) {
  test(run + " expanded boards replay both batches without changing prior contrasts", () => {
    const { result, observations, detail } = expand(run);
    const old: RouteRelease = read(run);
    const raw: Supplement = read(run + "-openai-observations");
    const original = read(run + "-observations");
    const extra = result.openai;
    assert.deepEqual(result, read(run + "-expanded"));
    assert.deepEqual(observations, read(run + "-expanded-observations"));
    assert.deepEqual(detail, read(run + "-expanded-items"));
    assert.equal(result.version, run + "-expanded-v1");
    assert.equal(observations.version, result.version);
    assert.equal(result.datasetHash, old.datasetHash);
    assert.equal(result.recordHash, hash(observations));
    assert.equal(extra.recordHash, hash(raw));
    assert.equal(extra.createdAt, raw.createdAt);
    assert.equal(extra.decisions, 360 * extra.arms.length);
    assert.equal(result.decisions, old.decisions + extra.decisions);
    assert.equal(result.calls, old.calls + extra.calls);
    assert.equal(result.tokens, old.tokens + extra.tokens);
    assert.equal(result.interruptions, old.interruptions + extra.interruptions);
    assert.equal(result.totalUsd, +(old.totalUsd + extra.totalUsd).toFixed(9));
    assert.deepEqual(observations.decisions, [...original.decisions, ...raw.decisions]);
    assert.deepEqual(observations.attempts, [...original.attempts, ...raw.attempts]);
    const calls = raw.decisions.flatMap((d) => d.calls);
    const cost = calls.reduce((sum, c) => {
      const rate = prices[c.model as CurrentModel];
      return sum + c.input * rate.input + c.output * rate.output;
    }, 0);
    assert.equal(extra.totalUsd, +(cost / 1e6).toFixed(9));
    assert.equal(extra.calls, calls.length);
    assert.equal(extra.tokens, calls.reduce((n, c) => n + c.input + c.output, 0));

    const rows = result.reports.all.all.rows;
    const singles = rows.filter((r) => !r.team && !r.compact);
    const tasks: { id: string; answer: string }[] = read(run + "-tasks").tasks;
    const gold = new Map(tasks.map((task) => [task.id, task.answer]));
    const answers = new Map<string, number>();
    for (const d of raw.decisions) {
      const final = d.calls.at(-1)!;
      const key = d.task + "/" + d.arm;
      const pass = final.finish === "stop" && final.answer === gold.get(d.task);
      answers.set(key, (answers.get(key) ?? 0) + Number(pass));
    }
    for (const task of tasks)
      for (const arm of extra.arms)
        assert.equal(detail.items[task.id].hits[arm], answers.get(task.id + "/" + arm));
    for (const { hits, mixed } of Object.values(detail.items)) {
      const votes = singles.filter((r) => hits[r.id] >= 2).length;
      assert.equal(mixed, votes > 0 && votes < singles.length);
    }
    for (const row of rows) {
      const n = Object.values(detail.items).reduce((sum, item) => sum + item.hits[row.id], 0);
      assert.equal(row.score, +((100 * n) / 360).toFixed(2));
      assert.equal("checkMs" in row, run === "hybrid");
    }
    for (const lang of ["all", "en", "zh"] as const)
      for (const level of ["all", "L1", "L2", "L3"] as const) {
        const report = result.reports[lang][level];
        const before = old.reports[lang][level];
        const prior = report.pairs.filter(
          (pair) => !extra.arms.includes(pair.a) && !extra.arms.includes(pair.b),
        );
        assert.deepEqual(prior, before.pairs);
        for (const oldRow of before.rows) {
          const row = report.rows.find((r) => r.id === oldRow.id)!;
          assert.deepEqual({ ...row, rank: oldRow.rank }, oldRow);
        }
        const focus = run === "hybrid" ? "hybrid" : "v2";
        for (const arm of rows.filter((r) => r.kind === focus)) {
          const baselines = report.pairs.filter((p) => p.a === arm.id).map((p) => p.b);
          const others = rows.map((r) => r.id).filter((id) => id !== arm.id);
          assert.deepEqual(new Set(baselines), new Set(others));
        }
      }
  });
}

test("Hybrid accepts only complete registered waves and charges only their models", () => {
  const p = hybrid();
  const raw: Supplement = read("hybrid-openai-observations");
  const prefix = (size: number) => {
    const arms = raw.arms.slice(0, size);
    const ids = new Set(arms.map((a) => a.id));
    const attempts = raw.attempts.filter((a) => ids.has(a.key.split("/")[2]));
    const decisions = raw.decisions.filter((d) => ids.has(d.arm));
    return scoreOpenAI(p, { ...raw, arms, attempts, interruptions: attempts.length, decisions });
  };
  assert.throws(() => prefix(5), /wave/);
  assert.equal(prefix(6).rates[models[3]], undefined);
  if (raw.arms.length >= 7) assert.equal(prefix(7).records.length, 7 * 360);
});

test("supplements reject leaked text, incompatible settings, missing stages and invalid paths", () => {
  const p = hybrid();
  const raw: Supplement = read("hybrid-openai-observations");
  const [first, ...rest] = raw.decisions;
  const changed = (patch: Partial<typeof first>) =>
    scoreOpenAI(p, { ...raw, decisions: [{ ...first, ...patch }, ...rest] });
  const call = first.calls[0];
  assert.throws(() => scoreOpenAI(p, { ...raw, protocolHash: "unknown" }), /protocolHash/);
  assert.throws(() => scoreOpenAI(p, { ...raw, arms: raw.arms.slice().reverse() }), /roster/);
  assert.throws(() => scoreOpenAI(p, { ...raw, decisions: rest }), /Incomplete/);
  assert.throws(() => scoreOpenAI(p, { ...raw, interruptions: raw.interruptions + 1 }), /attempt/);
  assert.throws(() => changed(rest[0]), /Duplicate/);
  assert.throws(() => changed({ checkMs: first.localMs + 1 }), /check time/);
  assert.throws(() => changed({ calls: [{ ...call, answer: "raw response" }] }), /answer/);
  assert.throws(() => changed({ calls: [Object.assign({ request: "private" }, call)] }), /request/);
  assert.throws(() => changed({ calls: [{ ...call, output: 1537 }] }), /cap/);
  assert.throws(() => changed({ calls: [call, call] }), /path/);
});

test("Luna hybrid audits L3 optimality while V1 keeps any feasible draft", () => {
  const { arms } = extension("hybrid");
  const team = arms.find((a) => a.kind === "hybrid")!;
  const v1 = arms.find((a) => a.kind === "v1" && a.models[1] === sol)!;
  for (const task of hybrid().tasks) {
    const { t, input, first } = wire(task.input, team);
    assert.equal(first, luna);
    assert.deepEqual(input, task.level === "L2" ? task.compactInput : task.input);
    const draft = { finish: "stop", answer: task.answer, model: first };
    assert.equal(retry(t, team, draft), undefined);
    assert.equal(retry(t, v1, draft), task.answer === "NONE" ? sol : undefined);
    assert.equal(
      retry(t, team, { ...draft, finish: "length" }),
      task.level === "L3" ? sol : undefined,
    );
    if (task.level !== "L3" || task.answer === "NONE") continue;
    const other = { ...draft, answer: eligible(task, task.after)[1].code };
    assert.equal(retry(t, v1, other), undefined);
    assert.equal(retry(t, team, other), sol);
  }
});

test("GPT adaptive routing sends only L1 capacity edits to Luna and retains each input format", () => {
  const { arms } = extension("adaptive");
  for (const task of adaptive().tasks) {
    for (const arm of arms.filter((a) => a.kind === "v2" || a.kind === "direct")) {
      const { t, input, first } = wire(task.input, arm);
      const gated = arm.kind === "v2" && task.level === "L1" && task.change === "capacity";
      assert.equal(first, gated ? luna : task.level === "L3" ? sol : terra);
      assert.deepEqual(input, arm.compact ? task.compactInput : task.input);
      const draft = { finish: "stop", answer: task.answer, model: first };
      assert.equal(retry(t, arm, draft), undefined);
      assert.equal(retry(t, arm, { ...draft, answer: null }), gated ? terra : undefined);
    }
  }
});
