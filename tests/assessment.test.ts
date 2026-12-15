import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runExperiment, demoRequest, demoExperiment } from "../src/lib/assessment/run";
import { calibration, compare, summarize } from "../src/lib/assessment/stats";
import { experimentStore } from "../src/lib/assessment/store";
import { runRequest } from "../src/lib/assessment/protocol";
import { evalCases } from "../src/lib/assessment/cases";
import type { Generate } from "../src/lib/assessment/execution";
import type { Review, RunRequest } from "../src/lib/assessment/types";
import { simulateQuery, simulateChoice } from "../src/lib/assessment/sim";

const remote: RunRequest = {
  ...demoRequest,
  caseIds: ["dev-01"],
  models: ["model-a"],
  strategies: ["strict"],
  judgeModel: "model-j",
  prices: { "model-a": { input: 2, output: 6 } },
  providerConfig: { provider: "openai", apiKey: "test-only-secret" },
};

test("两套题 × 两种策略 × 两种工具，工作流不需要凭证，所有回合都能复现", async () => {
  for (const split of ["dev", "holdout"] as const) {
    const progress: number[] = [];
    const input = { ...demoRequest, split };
    const a = await runExperiment(input, {
      onProgress: (e) => progress.push(e.completed),
      generate: async () => assert.fail("不应外呼"),
    });
    const b = await runExperiment({ ...input, judgeModel: undefined });
    assert.equal(a.trials.length, split === "dev" ? 48 : 120);
    assert.equal(new Set(a.trials.map((t) => t.id)).size, a.trials.length);
    assert.equal(progress.at(-1), a.trials.length);
    assert.deepEqual(
      a.trials.map((t) => t.turns),
      b.trials.map((t) => t.turns),
    );
    assert.ok(a.trials.every((t) => t.turns.length === 4 && !t.error && t.judge));
    assert.ok(b.trials.every((t) => !t.judge));
    assert.ok(a.trials.every((t) => t.pass === t.turns.every((u) => u.grade.pass)));
    assert.ok(!JSON.stringify(a).includes("apiKey"));
  }
});

test("按情境配对统计、有方向的严重退化拦截、无同组自比", async () => {
  const d = await runExperiment(demoRequest);
  const [a, b] = d.arms;
  const diff = compare(d, a.id, b.id);
  assert.equal(diff.total, 12);
  assert.equal(diff.bothFail + diff.bothPass + diff.fixed.length + diff.regressed.length, 12);
  assert.ok(diff.fixed.includes("dev-01"));
  assert.equal(compare(d, b.id, a.id).decision, "阻断回归");
  assert.equal(compare(d, a.id, a.id).total, 0);
  assert.deepEqual(compare(d, a.id, b.id), diff);
  assert.equal(summarize(d, a.id).dimensions["约束更新"].total, 36);
  assert.equal(summarize(d, a.id).costPerSuccess, null);
  const demo = await demoExperiment();
  const replay = compare(demo, a.id, b.id);
  assert.equal(replay.total, 30);
  assert.equal(replay.fixed.length, 4);
  assert.equal(replay.regressed.length, 3);
  assert.ok(replay.interval[0] < 0 && replay.interval[1] > 0);
});

test("远程协议只给当轮信息，独立评委看完整对话与工具，不见来源和标准答案", async () => {
  const history = evalCases[0].turns;
  let call = 0;
  const generate: Generate = async (model, msg) => {
    const p = JSON.parse(msg.prompt);
    const send = (data: unknown) => ({
      text: JSON.stringify(data),
      inputTokens: 10,
      outputTokens: 5,
    });
    assert.doesNotMatch(
      msg.prompt,
      /model-a|model-j|test-only-secret|dev-01|expectedSkus|target|grade|strategy|armId/,
    );
    if (model === "model-j") {
      assert.equal(p.length, 4);
      assert.equal(p[0].candidates.length, 2);
      return send({ rating: 0, reason: "独立软评分，不应影响硬规则" });
    }
    const i = Math.floor(call++ / 2);
    assert.equal(p.history.length, i);
    assert.equal(p.prompt, history[i].prompt);
    assert.ok(history.slice(i + 1).every((t) => !msg.prompt.includes(t.prompt)));
    const q = simulateQuery(p.prompt, i ? history[i - 1].target : undefined);
    if (!p.candidates) return send(q);
    return send(simulateChoice(p.query, p.candidates, false));
  };
  const exp = await runExperiment(remote, { generate });
  assert.equal(call, 8);
  const t = exp.trials[0];
  assert.equal(t.judge?.rating, 0);
  assert.equal(t.pass, true);
  assert.equal(t.tokens, 120);
  assert.equal(t.judgeTokens, 15);
  assert.ok(Math.abs(t.costUsd! - 0.0004) < 1e-9);
  assert.equal(summarize(exp, t.armId).costPerSuccess, t.costUsd);
  assert.ok(!JSON.stringify(exp).includes("test-only-secret"));
});

test("真实配置缺失、重复模型、跨集选题和错配的模型显式失败", async () => {
  assert.equal(
    runRequest.safeParse({ ...remote, providerConfig: { provider: "openai" } }).success,
    false,
  );
  assert.equal(runRequest.safeParse({ ...remote, models: demoRequest.models }).success, false);
  assert.equal(runRequest.safeParse({ ...remote, models: ["model-a", "model-a"] }).success, false);
  await assert.rejects(runExperiment({ ...demoRequest, caseIds: ["holdout-01"] }));
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(runExperiment(demoRequest, { signal: abort.signal }));
});

test("格式异常、远端错误和评委失败保留独立标记，不回退到模拟结果", async () => {
  for (const stage of ["format", "network", "judge"]) {
    const generate: Generate = async (model, msg) => {
      if (stage === "network" || model === "model-j") throw Error("test-only-secret");
      if (stage === "format") return { text: "<not-json>" };
      const p = JSON.parse(msg.prompt);
      return {
        text: JSON.stringify(
          p.candidates
            ? simulateChoice(p.query, p.candidates, false)
            : evalCases[0].turns[p.history.length].target,
        ),
      };
    };
    const e = await runExperiment(remote, { generate });
    const t = e.trials[0];
    assert.equal(e.provider, "openai");
    assert.equal(t.judge, null);
    assert.equal(t.pass, stage === "judge");
    assert.ok(!JSON.stringify(e).includes("test-only-secret"));
    if (stage === "judge") assert.ok(t.judgeError);
    else {
      assert.equal(t.turns.length, 1);
      assert.equal(t.turns[0].grade.issues[0], stage === "format" ? "invalid_output" : "runtime");
      assert.equal(summarize(e, t.armId).dimensions["逐轮完成"].total, 4);
      assert.equal(summarize(e, t.armId).p95, 0);
    }
  }
});

test("并发盲评独立落盘，同人复评覆盖单票，首评与双人一致性使用不同分母", async () => {
  const dir = await mkdtemp(join(tmpdir(), "assessment-test-"));
  try {
    const store = experimentStore(dir);
    const exp = await runExperiment({ ...demoRequest, caseIds: ["dev-01"] });
    await store.save(exp);
    const trialId = exp.trials.find((t) => t.judge?.rating === 2)!.id;
    const review: Review = { trialId, reviewer: "甲", rating: 1, note: "缺少解释" };
    await store.review(exp.id, review);
    await Promise.all([
      store.review(exp.id, { ...review, rating: 0 }),
      store.review(exp.id, { ...review, reviewer: "乙", rating: 2 }),
    ]);
    const saved = (await store.get(exp.id))!;
    assert.equal(saved.reviews.length, 2);
    assert.equal((await store.history()).length, 1);
    assert.equal(await store.get("../demo"), null);
    assert.equal(await store.review(exp.id, { ...review, trialId: "missing" }), null);
    const c = calibration(saved);
    assert.equal(c.count, 1);
    assert.equal(c.humanCount, 1);
    assert.equal(c.humanAgreement, 0);
    assert.equal(c.matrix[0][2], 1);
    assert.equal(c.falseAccepts, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
