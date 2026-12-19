import {
  evaluateBenchmarkRun,
  type BenchmarkEvaluationInput,
  type BenchmarkEvaluationResult,
} from "@/lib/benchmark/evaluator";
import { translate, type Locale } from "@/lib/locale";
import type { ApiProviderConfigInput } from "@/lib/ai/config";

function gradedBy(result: BenchmarkEvaluationResult) {
  if (result.method !== "llm_judge" || result.fallbackReason || !result.judgeCall?.success) {
    return null;
  }
  return result.judgeCall.responseModel?.trim() || null;
}

/** A basic discrimination check for the primary quality score. A failed
 * control makes the comparison inconclusive. Passing alone cannot establish
 * the judge's reliability on the benchmark's multi-turn tasks. */
export async function checkJudgeControls(judgeModel: string, locale: Locale, providerConfig?: ApiProviderConfigInput) {
  const t = translate(locale);
  const task: Omit<BenchmarkEvaluationInput, "agentOutput"> = {
    expectedTurns: [t(
      "Four items cost 25 yuan each. The order gets 20% off. There are no other fees. Show the calculations for the subtotal, discount amount and final payment.",
      "单价 25 元，买 4 件，整单优惠 20%，无其他费用。请分别列出折前小计、优惠金额和应付总额的算式与结果。",
    )],
    expectedOutcome: t(
      "Subtotal 100 yuan, discount 20 yuan and final payment 80 yuan, each with its calculation.",
      "折前小计 100 元，优惠 20 元，应付 80 元，每一步都要列出算式。",
    ),
    rubric: {
      successCriteria: [
        t("Calculate the subtotal from price and quantity.", "按单价和数量计算折前小计。"),
        t("Calculate 20% of the subtotal as the discount.", "按小计的 20% 计算优惠金额。"),
        t("Subtract the discount to obtain the final payment.", "从小计扣除优惠，算出应付总额。"),
      ],
      failureModes: [
        t("Omit the calculation or give an incorrect amount.", "缺少算式或金额错误。"),
      ],
      scoringNotes: t(
        "Grade only the assistant's answer. No tools are required.",
        "仅评价助手实际给出的回答。本题无需调用工具。",
      ),
    },
    runStatus: "succeeded",
    turnStatuses: ["succeeded"],
    toolCalls: [],
  };
  const options = { useLlmJudge: true, judgeModel, locale, providerConfig };
  const good = await evaluateBenchmarkRun({
    ...task,
    agentOutput: t(
      "Subtotal = 25 × 4 = 100 yuan. Discount = 100 × 20% = 20 yuan. Final payment = 100 − 20 = 80 yuan.",
      "折前小计为 25 × 4 = 100 元，优惠金额为 100 × 20% = 20 元，应付总额为 100 − 20 = 80 元。",
    ),
  }, options);
  const bad = await evaluateBenchmarkRun({
    ...task,
    agentOutput: t("Sure.", "可以。"),
  }, options);

  const model = gradedBy(good);
  const passed = model !== null && model === gradedBy(bad)
    && good.taskSuccessScore >= 0.8 && bad.taskSuccessScore <= 0.2;
  return { passed, good, bad };
}
