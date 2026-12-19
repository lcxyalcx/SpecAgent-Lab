import assert from "node:assert/strict";
import test from "node:test";
import { checkCandidate } from "../src/lib/agents/quality-gate";

function check(user: string, answer: string, priorUsers: string[] = [], priorAnswers: string[] = [], toolEvidence = "") {
  return checkCandidate({ user, answer, priorUsers, priorAnswers, toolEvidence });
}

test("rejects empty, copied and stale replies across formatting and non-adjacent turns", () => {
  assert.deepEqual(check("在吗", "  ... "), ["empty_answer"]);
  assert.deepEqual(check("尺寸呢？", "尺寸呢。"), ["user_echo"]);
  assert.deepEqual(check("Next?", "I favor BLUE!", ["I favor blue."]), ["user_echo"]);
  assert.deepEqual(check("换个颜色", "选 绿色！", [], ["选绿色。", "选黄色。"]), ["repeated_answer"]);
  assert.deepEqual(check("再说一遍", "选绿色。", [], ["选绿色。"]), []);
});

test("detects missing responses and topical mismatch without penalizing simple acknowledgements", () => {
  assert.deepEqual(check("请解释地形差异。", "好的。"), ["insufficient_reply"]);
  assert.deepEqual(check("What is open today?", "Got it!"), ["insufficient_reply"]);
  assert.deepEqual(check("我更喜欢红色。", "好的！"), []);
  assert.deepEqual(check("下雨时如何保护相机镜头？", "本周菜市场有新鲜的胡萝卜。"), ["weak_relevance"]);
  assert.deepEqual(check("Suggest waterproof camera bags.", "Visit the nearby bakery!"), ["weak_relevance"]);
  assert.deepEqual(check("Suggest waterproof camera bags.", "A padded waterproof case works."), []);
});

test("checks earlier explicit prohibitions and honors clear revisions", () => {
  assert.deepEqual(check("继续", "推荐坐船。", ["不要坐船。"]), ["constraint_conflict"]);
  assert.deepEqual(check("继续", "不推荐坐船。", ["不要坐船。"]), []);
  assert.deepEqual(check("改成坐船。", "推荐坐船。", ["不要坐船。"]), []);
  assert.deepEqual(check("Next?", "Take taxis.", ["Avoid taxis."]), ["constraint_conflict"]);
});

test("checks explicit spending caps with a matching currency and a known price", () => {
  assert.deepEqual(check("继续", "总价为120元。", ["预算100元。"], [], "120元"), ["constraint_conflict"]);
  assert.deepEqual(check("继续", "总价为120元。", ["预算100元。", "预算150元。"], [], "120元"), []);
  assert.deepEqual(check("Next?", "Total $125.", ["Budget: $100"], [], "125 USD"), ["constraint_conflict"]);
  assert.deepEqual(check("Next?", "Total $125.", ["预算100元。"], [], "125 USD"), []);
});

test("identifies unsupported amounts without trusting prior model guesses or counting list numbers", () => {
  assert.deepEqual(check("继续", "折扣是20％。", ["120元"], ["可能有20%折扣"]), ["unsupported_quantity"]);
  assert.deepEqual(check("继续", "1. 折扣为20%。2. 实付80元。", ["折扣20%。"], [], '{"total":80}'), []);
  assert.deepEqual(check("Next?", "Pay $9.99."), ["unsupported_quantity"]);
});

test("checks simple binary equations while excluding chains, dates and percentages", () => {
  for (const expr of ["2 + 3 = 7", "4 × 5 = 12", "4.8 ÷ 2 = 3", "5 - 9 = 4", "1 / 0 = 0"]) {
    assert.deepEqual(check("继续", expr), ["arithmetic_error"]);
  }
  for (const expr of ["0.1 + 0.2 = 0.3", "5 - 9 = -4", "1 + 2 + 3 = 6", "3 × 4 = 6 × 2", "2025-01-02"]) {
    assert.deepEqual(check("继续", expr), []);
  }
  assert.deepEqual(check("继续", "1/2=50%", ["50%"]), []);
});
