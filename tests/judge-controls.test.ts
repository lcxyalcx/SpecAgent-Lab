import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

import { checkJudgeControls } from "../src/lib/benchmark/judge-controls";

const judgeModel = "control-judge";

function grade(taskSuccessScore: number, model = "judge-snapshot", explanation = "Turn 1 checked.") {
  const content = JSON.stringify({
    taskSuccessScore,
    reasoningQualityScore: taskSuccessScore,
    constraintSatisfactionScore: taskSuccessScore,
    toolUseScore: 1,
    explanation,
  });
  return Response.json({
    id: "test",
    created: 1,
    object: "chat.completion",
    model,
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
}

function offlineJudge(t: TestContext, replies: Response[]) {
  const prompts: { turns: { user: string; assistant: string }[] }[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body));
    assert.equal(request.model, judgeModel);
    prompts.push(JSON.parse(request.messages.at(-1).content));
    return replies.shift() ?? Response.error();
  });
  const previous = {
    AI_PROVIDER: process.env.AI_PROVIDER,
    SPECAGENT_LOCAL_PORTS: process.env.SPECAGENT_LOCAL_PORTS,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.AI_PROVIDER = "local";
  process.env.SPECAGENT_LOCAL_PORTS = JSON.stringify({ [judgeModel]: 18083 });
  return prompts;
}

for (const locale of ["zh", "en"] as const) {
  test(`judge controls use the same ${locale} task and accept the exact score boundaries`, async (t) => {
    const prompts = offlineJudge(t, [grade(0.8), grade(0.2)]);
    const { passed, good, bad } = await checkJudgeControls(judgeModel, locale);
    assert.equal(passed, true);
    assert.equal(good.method, "llm_judge");
    assert.equal(bad.method, "llm_judge");
    assert.equal(good.judgeCall?.outputTokens, 5);
    assert.equal(bad.judgeCall?.outputTokens, 5);
    assert.equal(prompts.length, 2);
    const [strong, weak] = prompts.map(({ turns }) => turns[0]);
    assert.equal(strong.user, weak.user);
    assert.equal(/\p{Script=Han}/u.test(strong.user), locale === "zh");
    assert.match(strong.assistant, /25 × 4 = 100.*100 × 20% = 20.*100 − 20 = 80/);
    assert.equal(weak.assistant, locale === "zh" ? "可以。" : "Sure.");
    assert.deepEqual(
      { ...prompts[0], turns: [{ ...strong, assistant: weak.assistant }] },
      prompts[1],
    );
  });
}

test("weak discrimination and changed or missing judge identity fail the control", async (t) => {
  const pairs = [
    [grade(0.799), grade(0)],
    [grade(1), grade(0.201)],
    [grade(0.9), grade(0.9)],
    [grade(0), grade(1)],
    [grade(1), grade(0, "different-judge")],
    [grade(1, " "), grade(0, " ")],
  ];
  const prompts = offlineJudge(t, pairs.flat());
  for (const [index] of pairs.entries()) {
    const { passed } = await checkJudgeControls(judgeModel, "en");
    assert.equal(passed, false, `unexpected pass for pair ${index}`);
  }
  assert.equal(prompts.length, pairs.length * 2);
});

test("invalid control grades and request errors preserve the fallback evidence", async (t) => {
  const prompts = offlineJudge(t, [
    grade(1, "judge-snapshot", " "), grade(0),
    grade(1), grade(-0.1),
    grade(1), Response.json({}, { status: 503 }),
  ]);
  const invalidGood = await checkJudgeControls(judgeModel, "en");
  assert.equal(invalidGood.passed, false);
  assert.equal(invalidGood.good.fallbackReason, "invalid_response");
  assert.equal(invalidGood.good.judgeCall?.outputTokens, 5);
  const invalidBad = await checkJudgeControls(judgeModel, "en");
  assert.equal(invalidBad.passed, false);
  assert.equal(invalidBad.bad.fallbackReason, "invalid_response");
  const failed = await checkJudgeControls(judgeModel, "en");
  assert.equal(failed.passed, false);
  assert.equal(failed.bad.fallbackReason, "request_failed");
  assert.equal(prompts.length, 6);
});

test("simulated grading cannot validate answer quality", async (t) => {
  const prompts = offlineJudge(t, []);
  process.env.AI_PROVIDER = "lab_sim";
  const { passed, good, bad } = await checkJudgeControls(judgeModel, "zh");
  assert.equal(passed, false);
  assert.equal(good.fallbackReason, "local_provider");
  assert.equal(bad.fallbackReason, "local_provider");
  assert.equal(prompts.length, 0);
});
