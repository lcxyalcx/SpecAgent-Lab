import { translate,type Locale } from "@/lib/locale";

export function qualityReasonLabels(locale: Locale) {
  const t = translate(locale);
  return new Map([
    ["empty_answer", t("Empty answer", "回答为空")],
    ["user_echo", t("Echoes the prompt", "复述用户提问")],
    ["repeated_answer", t("Repeats an earlier answer", "重复先前回答")],
    ["insufficient_reply", t("Acknowledges without answering", "仅确认，未作答")],
    ["weak_relevance", t("Weak link to the current question", "与当前提问关联较弱")],
    ["constraint_conflict", t("Possible constraint conflict", "可能违反已知约束")],
    ["arithmetic_error", t("Arithmetic error", "算式错误")],
    ["amount_mismatch", t("Payment or breakdown mismatch", "实付金额或分项合计不符")],
    ["ratio_mismatch", t("Percentage inconsistent with the fraction", "百分比与分子分母不符")],
    ["duration_mismatch", t("Duration inconsistent with start and end times", "时长与起止时间不符")],
    ["unsupported_quantity", t("Unsubstantiated amount or percentage", "金额或百分比缺乏依据")],
    ["model_failure", t("Model call failed", "模型调用失败")],
    ["truncated", t("Truncated output", "输出被截断")],
    ["tool_failure", t("Tool call failed", "工具调用失败")],
  ]);
}
