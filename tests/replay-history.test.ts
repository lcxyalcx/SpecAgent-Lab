import assert from "node:assert/strict";
import { mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import answers from "../docs/zh/quality-routing-answers.json";
import measurements from "../docs/zh/quality-routing-measurements.json";
import { historyReplay, pairedHref } from "../src/lib/replay/history";
import { loadRun } from "../src/lib/replay/load-run";
import { loadDemoRows } from "../src/lib/runs/demo";

test("the Qwen replay separates draft, review and retry, with no invented turn scores", async () => {
  const report = await historyReplay({ run: "qwen" }, "zh");
  assert.ok(report);
  assert.equal(report.focus, 8);
  assert.equal(report.tasks.length, 8);
  assert.equal(report.unit, "units");
  assert.equal(report.scores?.single, 0.35);
  assert.equal(report.scores?.team, 0.3);
  const { team, single } = report.turns[7];
  assert.ok(team && single);
  assert.equal(team.pass, null);
  assert.equal(single.pass, null);
  assert.equal(single.ms, 760);
  assert.equal(team.fallback, true);
  assert.equal(team.fallbackMs, 848);
  assert.equal(team.fallbackCost, 1285);
  assert.equal(team.cost, 2564);
  assert.equal(team.checkMs, null);
  assert.deepEqual(
    team.calls?.map((c) => c.ms),
    [400, 481, 848],
  );
  assert.deepEqual(
    team.calls?.map((c) => c.fallback),
    [false, false, true],
  );
  assert.equal(team.calls?.[0].answer, answers["travel-pet-friendly-weekend"].checks[2].candidate);
  assert.match(team.reason!, /重复/);
  assert.equal(report.turns[2].team?.fallback, false);
  assert.equal(report.turns[2].team?.fallbackMs, 0);
  assert.equal(
    report.turns.reduce((n, x) => n + x.team!.ms!, 0),
    7841,
  );
  assert.equal(
    report.turns.reduce((n, x) => n + x.team!.cost!, 0),
    11196.8,
  );
});

test("all published Qwen tasks preserve the original ten exchanges, mode and blind review in either direction", async () => {
  for (const [task, answer] of Object.entries(answers)) {
    const grades = measurements.review.grades.find((g) => g.id === task)!.points;
    for (const team of ["quality", "difficulty"] as const) {
      const report = await historyReplay({ run: "qwen", team, task }, "en");
      assert.ok(report);
      assert.deepEqual(
        report.turns.map((r) => r.prompt),
        answer.user,
      );
      assert.deepEqual(
        report.turns.map((r) => r.team?.answer),
        answer[team].answers,
      );
      assert.deepEqual(
        report.turns.map((r) => r.single?.answer),
        answer.baseline.answers,
      );
      assert.equal(report.scores?.single, grades.baseline / 10);
      assert.equal(report.scores?.team, grades[team] / 10);
      assert.equal(
        report.turns.filter((r) => r.team?.fallback).length,
        team === "difficulty" ? 0 : answer.checks.filter((c) => c.escalated).length,
      );
      for (const href of [report.singleHref, report.teamHref]) {
        const sample = new URL(href!, "https://example.org").searchParams.get("sample")!;
        const { vm, source } = await loadRun("routing-example", "zh", sample);
        assert.ok(vm);
        assert.equal(source, "archive");
        assert.equal(vm.taskSuccessScore, null);
        assert.equal(vm.workflowMode, href === report.singleHref ? "baseline" : "draft_verifier");
        const back = await pairedHref(vm, source, "zh");
        assert.equal(back, "/compare?run=qwen&task=" + task + "&team=" + team);
      }
    }
  }
});

test("Lab Sim anchors resolve both arms and task changes stay in the same sample batch", async () => {
  const report = await historyReplay({ run: "demo" }, "zh");
  assert.ok(report);
  assert.equal(report.tasks.length, 3);
  assert.equal(report.query.anchor, "sample-1");
  assert.equal(report.unit, "usd");
  const second = await historyReplay({ ...report.query, task: report.tasks[1].id }, "zh");
  assert.ok(second);
  assert.equal(second.singleHref, "/runs/demo-run?sample=sample-2");
  assert.equal(second.teamHref, "/runs/demo-run?sample=sample-3");
  const details = await loadRun("demo-run", "zh", "sample-2");
  assert.ok(details.vm);
  assert.equal(
    await pairedHref(details.vm, details.source, "zh"),
    "/compare?run=demo&anchor=sample-2&lang=zh",
  );
  assert.equal(second.scores?.single, details.vm.taskSuccessScore);
  assert.deepEqual(
    second.turns.map((r) => r.prompt),
    details.vm.turnTraces.map((r) => r.userPrompt),
  );
  assert.deepEqual(
    second.turns.map((r) => r.single?.cost),
    details.vm.turnTraces.map((r) => r.estimatedCostUsd),
  );
  assert.ok(
    second.turns.every((r) => r.single?.pass === null && r.team?.pass === null && !r.team.fallback),
  );
});

test("unknown arms, samples and tasks cannot silently open an unrelated comparison", async () => {
  assert.equal(await historyReplay({ run: "qwen", task: "__proto__" }, "en"), null);
  assert.equal(await historyReplay({ run: "qwen", team: "baseline" }, "zh"), null);
  assert.equal(await historyReplay({ run: "qwen", single: "quality" }, "zh"), null);
  assert.equal(await historyReplay({ run: "demo", anchor: "sample-6" }, "zh"), null);
  assert.equal(await historyReplay({ run: "demo", task: "unknown" }, "en"), null);
  assert.equal(await historyReplay({ run: "saved" }, "en"), null);
  assert.equal(await historyReplay({ run: "saved", anchor: "demo-run" }, "en"), null);
  assert.equal((await loadRun("routing-example", "zh", "quality:unknown")).vm, undefined);
});

test("saved pairs reject mismatches and duplicates, and never publish a withheld score", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "specagent-replay-"));
  const original = {
    SPECAGENT_RUN_DIR: process.env.SPECAGENT_RUN_DIR,
    DATABASE_URL: process.env.DATABASE_URL,
  };
  process.env.SPECAGENT_RUN_DIR = dir;
  delete process.env.DATABASE_URL;
  t.after(async () => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(join(dir, "runs.v1.json"), { force: true });
    await rmdir(dir);
  });
  const [base, team, ...others] = await loadDemoRows("zh");
  const write = (...runs: unknown[]) =>
    writeFile(join(dir, "runs.v1.json"), JSON.stringify({ version: 1, runs }));
  const request = { run: "saved", anchor: team.id } as const;
  await write(base, team, ...others);
  const report = await historyReplay(request, "en");
  assert.ok(report);
  assert.equal(report.tasks.length, 3);
  assert.equal(report.singleHref, "/runs/sample-0");
  assert.equal(report.teamHref, "/runs/sample-1");
  assert.equal(report.backHref, "/dashboard?batch=sample&provider=lab_sim");
  const other = await historyReplay({ ...report.query, task: report.tasks[2].id }, "en");
  assert.equal(other?.singleHref, "/runs/sample-4");
  const { vm, source } = await loadRun(team.id, "zh");
  assert.ok(vm);
  assert.equal(source, "file");
  assert.equal(await pairedHref(vm, source, "zh"), "/compare?run=saved&anchor=sample-1");

  await write(base, {
    ...team,
    metrics: { ...(team.metrics as object), judgeControlsPassed: false },
  });
  const withheld = await historyReplay(request, "zh");
  assert.ok(withheld);
  assert.equal(withheld.scores, undefined);
  assert.match(withheld.note!, /待复核/);
  const input = team.input as Record<string, unknown>;
  const output = team.output as { turnTraces: object[] };
  const changed = (fields: object) => ({ ...team, input: { ...input, ...fields } });
  const changedTurn = (fields: object) => ({
    ...team,
    output: {
      ...output,
      turnTraces: output.turnTraces.map((r, i) => (i === 3 ? { ...r, ...fields } : r)),
    },
  });
  const gated = { routingPolicy: "difficulty", qualityGate: true };
  const retry = changedTurn({
    routing: { route: "small", reason: "short answer" },
    qualityCheck: {
      escalated: true,
      candidate: "first",
      candidateMs: 100,
      checkedMs: 2,
      rescueMs: 850,
      reasons: ["repeated_answer"],
    },
    latencyMs: 952,
    estimatedCostUsd: 0.01,
  });
  await write(
    { ...base, input: { ...(base.input as object), ...gated } },
    { ...retry, input: { ...input, ...gated } },
  );
  const gatedReport = await historyReplay(request, "en");
  const recorded = gatedReport?.turns[3].team;
  assert.ok(recorded);
  assert.equal(recorded.fallback, true);
  assert.equal(recorded.ms, 952);
  assert.equal(recorded.cost, 0.01);
  assert.equal(recorded.fallbackMs, 850);
  assert.equal(recorded.checkMs, 2);
  assert.equal(recorded.fallbackCost, null);
  assert.equal(gatedReport?.turns[0].team?.fallback, null);
  for (const invalid of [
    changed({ benchmarkId: "another-batch" }),
    changed({ taskId: "other" }),
    changed({ locale: "en" }),
    changed({ modelProfile: { ...(input.modelProfile as object), verifier: "other" } }),
    changed({ routingPolicy: "difficulty" }),
    changed({ enabledTools: ["different"] }),
    changed({ mode: "baseline" }),
    { ...team, benchmarkTask: { ...team.benchmarkTask, slug: "v2" } },
    changedTurn({ userPrompt: "different" }),
    changedTurn({ turnNumber: 3 }),
    changedTurn({ assistantResponse: "" }),
    changedTurn({ status: "failed" }),
  ]) {
    await write(base, invalid, ...others);
    assert.equal(await historyReplay(request, "zh"), null);
    const current = await loadRun(team.id, "zh");
    assert.ok(current.vm);
    assert.equal(await pairedHref(current.vm, source, "zh"), null);
  }
  await write(base, team, { ...base, id: "duplicate" });
  assert.equal(await historyReplay(request, "zh"), null);
  await write(team);
  assert.equal(await historyReplay(request, "zh"), null);
});
