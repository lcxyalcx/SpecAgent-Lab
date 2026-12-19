import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runExperiment, demoRequest, demoExperiment } from "../src/lib/assessment/run";
import { calibration, compare, isComplete, reviewPairs, summarize } from "../src/lib/assessment/stats";
import { firstIssueTurn, primaryIssue } from "../src/components/studio/labels";
import { experimentStore } from "../src/lib/assessment/store";
import { runRequest } from "../src/lib/assessment/protocol";
import { evalCases, zhEvalCases } from "../src/lib/assessment/cases";
import type { Generate } from "../src/lib/assessment/execution";
import type { Experiment, Review, RunRequest, StudioData } from "../src/lib/assessment/types";
import { simulateQuery, simulateChoice } from "../src/lib/assessment/sim";

import { GET, POST } from "../src/app/api/assessment/route";
import { POST as submitReview } from "../src/app/api/assessment/review/route";

const remote: RunRequest = {
  ...demoRequest,
  caseIds: ["dev-01"],
  models: ["model-a"],
  strategies: ["strict"],
  judgeModel: "model-j",
  prices: { "model-a": { input: 2, output: 6 } },
  providerConfig: { provider: "openai", apiKey: "test-only-secret" },
};

test("both splits, policies and tools reproduce every turn without credentials", async () => {
  for (const split of ["dev", "holdout"] as const) {
    const progress: number[] = [];
    const input = { ...demoRequest, split };
    const a = await runExperiment(input, {
      onProgress: (e) => progress.push(e.completed),
      generate: async () => assert.fail("Unexpected external request"),
    });
    const b = await runExperiment({ ...input, judgeModel: undefined });
    assert.equal(a.trials.length, split === "dev" ? 48 : 120);
    assert.equal(new Set(a.trials.map((t) => t.id)).size, a.trials.length);
    assert.equal(progress.at(-1), a.trials.length);
    assert.deepEqual(
      a.trials.map((t) => t.turns),
      b.trials.map((t) => t.turns),
    );
    assert.ok(a.trials.every((t) => t.plannedTurns === 10 && isComplete(t) && t.judge));
    assert.ok(b.trials.every((t) => !t.judge));
    assert.ok(a.trials.every((t) => t.pass === t.turns.every((u) => u.grade.pass)));
    assert.ok(!JSON.stringify(a).includes("apiKey"));
    assert.doesNotMatch(JSON.stringify(a), /\p{Script=Han}/u);
  }
});

test("planned lengths survive partial trials and old four-turn saves", async () => {
  const exp = await runExperiment({ ...demoRequest, caseIds: ["dev-01"] });
  const trial = exp.trials[0];
  const old = { ...trial, turns: trial.turns.slice(0, 4), plannedTurns: undefined };
  const interrupted = { ...trial, turns: trial.turns.slice(0, 4) };
  assert.ok(isComplete(old));
  assert.ok(!isComplete(interrupted));
  assert.ok(isComplete(trial));
  for (const [record, count] of [[old, 4], [interrupted, 10], [trial, 10]] as const) {
    const result = summarize({ ...exp, trials: [record] }, trial.armId);
    assert.equal(result.dimensions["Turn pass rate"].total, count);
    assert.equal(result.dimensions["Turn pass rate"].hits, record.turns.filter((t) => t.grade.pass).length);
  }
});

test("interrupted, absent and duplicate records cannot imply a complete comparison", async () => {
  const exp = await runExperiment({ ...demoRequest, caseIds: ["dev-01", "dev-02"] });
  const [base, candidate] = exp.arms;
  const trial = exp.trials.find((t) => t.armId === candidate.id && t.pass)!;
  const others = exp.trials.filter((t) => t !== trial);
  for (const trials of [others, [...others, trial, trial]]) {
    const partial = { ...exp, trials };
    const summary = summarize(partial, candidate.id);
    assert.equal(summary.total, 2);
    assert.equal(summary.missing, 1);
    assert.equal(summary.passRate, null);
    assert.equal(summary.dimensions["Turn pass rate"].rate, null);
    assert.equal(compare(partial, base.id, candidate.id).total, 1);
    assert.equal(compare(partial, base.id, candidate.id).decision, "Not enough data");
  }
  const interrupted = { ...trial, turns: trial.turns.slice(0, 2) };
  const partial = {
    ...exp,
    trials: [...others, interrupted],
    reviews: [{ trialId: trial.id, reviewer: "A", rating: 2 as const, note: "" }],
  };
  const before = summarize(exp, candidate.id);
  const after = summarize(partial, candidate.id);
  assert.equal(after.passed, before.passed - 1);
  assert.equal(after.errors, 1);
  assert.equal(after.dimensions["Turn pass rate"].total, 20);
  assert.equal(compare(partial, base.id, candidate.id).decision, "Not enough data");
  assert.equal(calibration(partial).count, 0);
  assert.deepEqual(reviewPairs(partial), []);
});

test("search diagnostics surface before a failed answer, including in passing runs", async () => {
  for (const locale of ["en", "zh"] as const) {
    const exp = await demoExperiment(locale);
    const task = exp.trials.filter((t) => t.caseId === "holdout-12");
    const original = task.find((t) => t.armId === "m1-original")!;
    const strict = task.find((t) => t.armId === "m1-strict")!;
    assert.equal(firstIssueTurn(original, "missed_update")?.turn, 4);
    assert.equal(primaryIssue(original), undefined);
    assert.equal(firstIssueTurn(strict, "wrong_query")?.turn, 4);
    assert.equal(firstIssueTurn(strict, "false_refusal")?.turn, 5);
    assert.equal(primaryIssue(strict), "false_refusal");
  }
});

test("the English planner follows visible edits in a new conversation", () => {
  const first = simulateQuery("Find me a portable projector under CNY 1,100 with USB.");
  assert.deepEqual(first, { category: "projector", maxPrice: 1100, tags: ["portable", "usb"] });
  const next = simulateQuery("Replace USB with HDMI and raise the limit to 1,250 yuan.", first);
  assert.deepEqual(next, { category: "projector", maxPrice: 1250, tags: ["portable", "hdmi"] });
  const last = simulateQuery("Drop the portable requirement. I can spend ¥850.", next);
  assert.deepEqual(last, { category: "projector", maxPrice: 850, tags: ["hdmi"] });
  assert.deepEqual(first.tags, ["portable", "usb"]);
});

test("paired comparisons guard against new critical errors and reject self-comparisons", async () => {
  const d = await runExperiment(demoRequest);
  const [a, b] = d.arms;
  const diff = compare(d, a.id, b.id);
  assert.equal(diff.total, 12);
  assert.equal(diff.bothFail + diff.bothPass + diff.fixed.length + diff.regressed.length, 12);
  assert.ok(diff.fixed.includes("dev-01"));
  const reversed = compare(d, b.id, a.id);
  assert.equal(reversed.decision, "Block release");
  assert.equal(reversed.newSevereTurns["dev-01"], 3);
  assert.equal(compare(d, a.id, a.id).total, 0);
  assert.deepEqual(compare(d, a.id, b.id), diff);
  assert.equal(summarize(d, a.id).dimensions["Constraint updates"].total, 108);
  assert.equal(summarize(d, a.id).costPerSuccess, null);
  const demo = await demoExperiment();
  const replay = compare(demo, a.id, b.id);
  assert.equal(replay.total, 30);
  assert.equal(replay.fixed.length, 6);
  assert.equal(replay.regressed.length, 3);
  assert.ok(replay.interval[0] < 0 && replay.interval[1] > 0);
});

test("the model sees only the current context and the judge sees anonymized evidence without answer keys", async () => {
  const history = evalCases[0].turns;
  let call = 0;
  const generate: Generate = async (model, msg) => {
    const p = JSON.parse(msg.prompt);
    assert.doesNotMatch(msg.system + msg.prompt, /\p{Script=Han}/u);
    const send = (data: unknown) => ({
      text: JSON.stringify(data),
      inputTokens: 10,
      outputTokens: 5,
    });
    assert.doesNotMatch(
      msg.prompt,
      /model-a|model-j|test-only-secret|dev-01|"(?:expectedSkus|target|grade|strategy|armId)"\s*:/,
    );
    if (model === "model-j") {
      assert.equal(p.length, history.length);
      assert.equal(p[0].candidates.length, 2);
      return send({
        rating: 0,
        reason: "The independent rating cannot change rule-based outcomes.",
      });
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
  assert.equal(call, 2 * history.length);
  const t = exp.trials[0];
  assert.equal(t.judge?.rating, 0);
  assert.equal(t.pass, true);
  assert.equal(t.tokens, 300);
  assert.equal(t.judgeTokens, 15);
  assert.ok(Math.abs(t.costUsd! - 0.001) < 1e-9);
  assert.equal(summarize(exp, t.armId).costPerSuccess, t.costUsd);
  assert.ok(!JSON.stringify(exp).includes("test-only-secret"));
});

test("reject missing credentials, duplicate models, mixed splits and incompatible providers", async () => {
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

test("separate format, network and judge errors without falling back to local execution", async () => {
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
      assert.equal(isComplete(t), false);
      assert.equal(summarize(e, t.armId).dimensions["Turn pass rate"].total, 10);
      assert.equal(summarize(e, t.armId).p95, 0);
    }
  }
});

test("malformed completions retain billed usage, while transport failures remain unpriced", async () => {
  const config = {
    ...remote,
    prices: { ...remote.prices, "model-j": { input: 1, output: 3 } },
    caseIds: ["dev-01", "dev-02"],
  };
  const generate: Generate = async (model, msg) => {
    const data = JSON.parse(msg.prompt);
    const malformed = model === "model-j" || (data.candidates && data.prompt === evalCases[1].turns[0].prompt);
    return {
      text: malformed
        ? "invalid JSON"
        : JSON.stringify(
            data.candidates
              ? simulateChoice(data.query, data.candidates, false)
              : evalCases[data.prompt === evalCases[1].turns[0].prompt ? 1 : 0].turns[data.history.length].target,
          ),
      inputTokens: 10,
      outputTokens: 5,
    };
  };
  const exp = await runExperiment(config, { generate });
  const [success, invalid] = exp.trials;
  assert.equal(success.pass, true);
  assert.ok(success.judgeError);
  assert.equal(success.judgeTokens, 15);
  assert.equal(success.judgeCostUsd, 0.000025);
  assert.equal(invalid.pass, false);
  assert.equal(invalid.tokens, 30);
  assert.equal(invalid.costUsd, 0.0001);
  assert.ok(Math.abs(summarize(exp, success.armId).costPerSuccess! - 0.0011) < 1e-9);
  const stopped = await runExperiment(config, {
    generate: async () => { throw new Error("Connection lost"); },
  });
  assert.equal(stopped.trials[0].tokens, null);
  assert.equal(stopped.trials[0].costUsd, null);
});

test("concurrent ratings persist independently and each reviewer gets one vote per trial", async () => {
  const dir = await mkdtemp(join(tmpdir(), "assessment-test-"));
  try {
    const store = experimentStore(dir);
    const exp = await runExperiment({ ...demoRequest, caseIds: ["dev-01"] });
    await store.save(exp);
    const trialId = exp.trials.find((t) => t.judge?.rating === 2)!.id;
    const review: Review = { trialId, reviewer: "A", rating: 1, note: "Missing rationale" };
    await store.review(exp.id, review);
    await Promise.all([
      store.review(exp.id, { ...review, rating: 0 }),
      store.review(exp.id, { ...review, reviewer: "B", rating: 2 }),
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
    const [pair] = reviewPairs(saved);
    assert.equal(pair.trial.id, trialId);
    assert.equal(pair.first.rating, 0);
    assert.equal(pair.second?.rating, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Chinese runs plan and grade both splits in Chinese and use distinct experiment versions", async () => {
  assert.equal(runRequest.parse(demoRequest).locale, "en");
  assert.equal(runRequest.safeParse({ ...demoRequest, locale: "fr" }).success, false);
  const en = await demoExperiment();
  const zh = await demoExperiment("zh");
  assert.equal(en.id, "demo");
  assert.equal(zh.id, "demo-zh");
  assert.notEqual(en.datasetVersion, zh.datasetVersion);
  assert.notEqual(en.protocolVersion, zh.protocolVersion);
  assert.notEqual(en.graderVersion, zh.graderVersion);
  const dev = await runExperiment({ ...demoRequest, locale: "zh" });
  for (const exp of [dev, zh]) {
    assert.equal(exp.locale, "zh");
    assert.equal(exp.trials.length, exp.split === "dev" ? 48 : 120);
    for (const t of exp.trials) {
      assert.equal(t.error, undefined);
      assert.match(t.judge!.reason, /\p{Script=Han}/u);
      const task = zhEvalCases.find((c) => c.id === t.caseId)!;
      assert.equal(t.turns.length, task.turns.length);
      for (const [i, turn] of t.turns.entries()) {
        assert.equal(turn.prompt, task.turns[i].prompt);
        assert.match(turn.choice.explanation, /\p{Script=Han}/u);
        assert.match(turn.grade.reason, /\p{Script=Han}/u);
      }
    }
  }
  assert.equal(summarize(zh, zh.arms[0].id).dimensions["单轮通过率"].total, 300);
  assert.match(compare(zh, zh.arms[0].id, zh.arms[1].id).decision, /\p{Script=Han}/u);
  const first = simulateQuery("我要一台便携投影仪，预算 1100 元，需要 USB。", undefined, "zh");
  const changed = simulateQuery("把 USB 换成 HDMI，预算降到 850 元。", first, "zh");
  assert.deepEqual(changed, { category: "projector", maxPrice: 850, tags: ["portable", "hdmi"] });
});

test("API defaults to English, filters saved runs by language and isolates demo ballots", async () => {
  const root = await mkdtemp(join(tmpdir(), "specagent-locales-"));
  const previous = process.env.SPECAGENT_DATA_DIR;
  process.env.SPECAGENT_DATA_DIR = root;
  const url = "http://localhost/api/assessment";
  const get = async (query = ""): Promise<StudioData> =>
    (await GET(new Request(url + query))).json();
  const request = (body: unknown) =>
    new Request(url, { method: "POST", body: JSON.stringify(body) });
  try {
    const en = await get();
    const zh = await get("?locale=zh");
    assert.equal(en.demo.locale, "en");
    assert.equal(zh.demo.locale, "zh");
    assert.deepEqual(en.cases, evalCases);
    assert.deepEqual(zh.cases, zhEvalCases);
    assert.equal((await GET(new Request(url + "?locale=other"))).status, 400);
    assert.equal((await POST(request({ ...demoRequest, locale: "other" }))).status, 400);
    for (const locale of ["en", "zh"] as const) {
      const response = await POST(request({ ...demoRequest, locale, caseIds: ["dev-01"] }));
      assert.equal(response.status, 200);
      const complete = JSON.parse((await response.text()).trim().split("\n").at(-1)!);
      assert.equal(complete.type, "complete");
      const exp: Experiment = complete.experiment;
      const data = locale === "en" ? en : zh;
      assert.equal(exp.locale, locale);
      assert.equal(exp.trials[0].turns[0].prompt, data.cases[0].turns[0].prompt);
      const saved = await GET(new Request(url + "?id=" + exp.id));
      assert.deepEqual(await saved.json(), exp);
    }
    assert.deepEqual(
      (await get()).history.map((r) => r.locale),
      ["en"],
    );
    assert.deepEqual(
      (await get("?locale=zh")).history.map((r) => r.locale),
      ["zh"],
    );
    const review = { reviewer: "A", trialId: zh.demo.trials[0].id, rating: 1, note: "复核" };
    assert.equal((await submitReview(request({ id: "demo", review }))).status, 404);
    assert.equal((await submitReview(request({ id: "demo-zh", review }))).status, 200);
    assert.deepEqual((await get()).demo.reviews, []);
    assert.deepEqual((await get("?locale=zh")).demo.reviews, [review]);
    await assert.rejects(experimentStore().save(zh.demo), /Invalid experiment ID/);
  } finally {
    if (previous === undefined) delete process.env.SPECAGENT_DATA_DIR;
    else process.env.SPECAGENT_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true });
  }
});
