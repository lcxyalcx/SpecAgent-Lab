import assert from "node:assert/strict";
import test from "node:test";
import { checkAnswer } from "../src/lib/agents/answer-checks";

function check(user: string, answer: string, priorUsers: string[] = [], toolEvidence = "", priorAnswers: string[] = []) {
  return checkAnswer({ user, answer, priorUsers, toolEvidence, priorAnswers });
}

test("empty output, stale answers, topic and historical restrictions are still checked", () => {
  assert.deepEqual(check("请继续", "？？"), ["empty_answer"]);
  assert.deepEqual(check("送货上门？", "送货上门"), ["user_echo"]);
  assert.deepEqual(check("新的问题", "周三上午", [], "", ["周三上午。"]), ["repeated_answer"]);
  assert.ok(check("请介绍牛奶和奶酪的区别", "如何种植苹果").includes("weak_relevance"));
  assert.ok(check("现在呢", "总计 260 元", ["预算 220 元"]).includes("constraint_conflict"));
});

test("binary arithmetic supports currency, decimal rounding, percent operands and invalid denominators", () => {
  assert.deepEqual(check("验算", "0.1 + 0.2 = 0.3，12 元 × 25% = 3 元。"), []);
  assert.ok(check("验算", "18.50元 − 7.60元 = 10.80元").includes("arithmetic_error"));
  assert.ok(check("验算", "12 ÷ 0 = 0").includes("arithmetic_error"));
  assert.ok(check("验算", "8 / 20 = 50%").includes("ratio_mismatch"));
  assert.deepEqual(check("验算", "1 / 3 ≈ 33.33%，7 ÷ 8 × 100% = 87.5%。"), []);
  assert.deepEqual(check("验算", "4+3+2=9"), []);
});

test("compare a stated rate against one explicit reference, without inferring a cohort", () => {
  assert.deepEqual(check("请算出 13/40 的百分比", "32.5%"), []);
  assert.deepEqual(check("分子 13，分母 40，求比例", "32.5%"), []);
  assert.ok(check("分子 13，分母 40，求比例", "比例 13/20 = 65%").includes("ratio_mismatch"));
  assert.ok(check("2/9 转百分比", "25%").includes("ratio_mismatch"));
  assert.deepEqual(check("验算", "1,200 ÷ 2,400 = 50%。"), []);
  assert.deepEqual(check("比例 8/10 和 8/20", "后者比例为 40%。"), []);
});

test("a simple fixed deduction and a two-component sum can be checked independently", () => {
  const order = "原价125元优惠15元，实付多少";
  assert.deepEqual(check(order, "实付110元"), []);
  assert.ok(check("金额?", "实付105元", [order]).includes("amount_mismatch"));
  assert.deepEqual(check("更正，新实付为 105元。", "新实付105元", [order]), []);
  assert.deepEqual(check(order + "，另加运费5元", "实付115元"), []);
  assert.ok(check("金额", "实付110元，其中余额40元，储蓄卡60元。").includes("amount_mismatch"));
  assert.deepEqual(check("金额", "实付110元，其中余额40元，储蓄卡70元。"), []);
});

test("durations honor explicit overnight rollover and avoid inferring one", () => {
  assert.ok(check("确认", "08:30至10:10，共1小时20分钟").includes("duration_mismatch"));
  assert.deepEqual(check("确认", "08:30至10:10，共100分钟"), []);
  assert.ok(check("确认", "23:30-次日00:15 共30分钟").includes("duration_mismatch"));
  assert.deepEqual(check("确认", "23:30-次日00:15 共45分钟"), []);
  assert.deepEqual(check("确认", "23:30-00:15"), []);
});

test("only quoted prices require source evidence, never trust previous model claims", () => {
  assert.deepEqual(check("可选吗", "价格 189 元", [], '{"price":189}'), []);
  assert.ok(check("可选吗", "报价 189 元", [], "", ["价格189元"]).includes("unsupported_quantity"));
  assert.deepEqual(check("验算", "合计 120 元。占比 50%。"), []);
  assert.deepEqual(check("验算", "Price is $29", ["Price is $29 for two"]), []);
});
