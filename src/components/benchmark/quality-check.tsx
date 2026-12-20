import { qualityReasonLabels } from "@/lib/runs/check-labels";
import type { AgentTurnTrace } from "@/lib/agents/conversation";
import { translate, type Locale } from "@/lib/locale";

function duration(ms: number) {
  if (ms > 0 && ms < 0.01) return "<0.01 ms";
  return Number(ms.toFixed(ms < 10 ? 2 : 0)) + " ms";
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
