import type { AgentTurnTrace } from "@/lib/agents/conversation";
import { translate, type Locale } from "@/lib/locale";

function duration(ms: number) {
  if (ms > 0 && ms < 0.01) return "<0.01 ms";
  return Number(ms.toFixed(ms < 10 ? 2 : 0)) + " ms";
}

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

export function QualityCheck({ check, locale }: {
  check: NonNullable<AgentTurnTrace["qualityCheck"]>;
  locale: Locale;
}) {
  const t = translate(locale);
  const reasons = qualityReasonLabels(locale);
  return (
    <div className="space-y-1 rounded-md border bg-muted/30 px-3 py-2 text-xs leading-5">
      <p className="font-medium">
        {check.escalated ? t("Quality check triggered a large-model retry", "质检触发大模型重答") : t("Passed quality check", "通过质量检查")}
        {check.reasons.map(reason => " · " + (reasons.get(reason) ?? reason))}
      </p>
      {check.finalReasons && (check.escalated || check.finalReasons.length > 0) && (
        <p className={check.finalReasons.length ? "font-medium text-destructive" : "font-medium"}>
          {check.finalReasons.length
            ? t("Final answer still flagged", "最终回答仍有风险")
            : t("Retry passed recheck", "重答通过复检")}
          {check.finalReasons.map(reason => " · " + (reasons.get(reason) ?? reason))}
        </p>
      )}
      <p className="text-muted-foreground">
        {t("Candidate", "候选回答")} {duration(check.candidateMs)} · {check.escalated && check.finalReasons
          ? t("Check and recheck", "首检与复检") : t("Check", "质检")} {duration(check.checkedMs)}
        {check.escalated && <> · {t("Large-model retry", "大模型重答")} {duration(check.rescueMs)}</>}
      </p>
      {check.escalated && <details>
        <summary className="cursor-pointer">{t("Rejected candidate", "查看被替换的回答")}</summary>
        <p className="mt-1 whitespace-pre-wrap break-words">{check.candidate || t("(empty)", "（空）")}</p>
      </details>}
    </div>
  );
}
