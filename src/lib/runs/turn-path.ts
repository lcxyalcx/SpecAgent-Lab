import { translate, type Locale } from "@/lib/locale";
import type { TurnTraceView, WorkflowMode } from "./run-detail";
import type { ModelCallTrace } from "@/lib/agents/conversation";
import { weightedUnits } from "./weighted-units";

export type StageKind =
  "small" | "large" | "draft" | "review" | "check" | "fallback" | "answer" | "failure" | "unknown";
export type Stage = { kind: StageKind; label: string; ms?: number; warning?: boolean };

export function sumKnown(values: (number | null)[]): number | null {
  if (!values.length || values.includes(null)) return null;
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

export function costUnits(calls?: ModelCallTrace[]) {
  const units = sumKnown((calls ?? []).map(weightedUnits));
  return units === null ? null : Math.round(units * 10) / 10;
}

export function elapsed(ms: number | null) {
  if (ms === null) return "—";
  if (ms > 0 && ms < 0.01) return "<0.01 ms";
  return ms >= 1000
    ? (ms / 1000).toFixed(3) + " s"
    : Number(ms.toFixed(2)).toLocaleString("en-US") + " ms";
}
export function amount(n: number | null, relative: boolean) {
  if (n == null) return "—";
  if (relative) return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  return n > 0 && n < 0.000001 ? "<$0.000001" : "$" + n.toFixed(6);
}

export function describeTurn(
  trace: TurnTraceView,
  mode: WorkflowMode,
  locale: Locale,
  routed: boolean,
) {
  const t = translate(locale);
  const calls = trace.modelCalls ?? [];
  const gate = trace.qualityCheck ?? trace.archivedCheck;
  const route = trace.routing?.route;
  const failed = trace.status === "failed";
  const retry = calls.filter((c) => c.role === "large_fallback");
  const rescued = !!gate?.escalated || retry.length > 0;
  const needsCheck = !!trace.qualityCheck?.finalReasons?.length;
  const issue =
    failed ||
    needsCheck ||
    !!trace.toolErrorCount ||
    trace.fallbacks.length > 0 ||
    calls.some((c) => c.truncated || !c.success);
  const direct = route === "small" || route === "large";
  const draft = mode === "draft_verifier" && !direct && (!routed || route === "review");
  const reviewed = draft && (route === "review" || trace.verifierEscalated === true);
  const skip =
    draft && !reviewed && trace.verifierEscalated === false && trace.draftAccepted === true;
  const rewritten =
    trace.draftAccepted === false ||
    trace.fallbacks.includes("review_rewrite") ||
    trace.verifierDecision === "revise" ||
    trace.verifierDecision === "reject";
  const stages: Stage[] = [];
  const stage = (kind: StageKind, label: string, ms?: number, warning = false) => {
    stages.push({ kind, label, ms, warning });
  };
  // Only show an individual call duration if the trace has exactly one such call.
  const single = (...roles: ModelCallTrace["role"][]) => {
    const matches = calls.filter((c) => roles.includes(c.role));
    return matches.length === 1 ? matches[0].latencyMs : undefined;
  };
  let label = t("Unknown", "未记录");
  if (mode === "baseline" && !route) {
    label = t("Direct", "直接回答");
    stage("large", t("Single model", "单模型"), single("baseline"));
  } else if (direct) {
    label = route === "small" ? t("Small", "小模型直答") : t("Large", "大模型直答");
    stage(
      route,
      route === "small" ? t("Small model", "小模型直答") : t("Large model", "大模型直答"),
      single(route === "small" ? "small_direct" : "large_direct") ??
        trace.qualityCheck?.candidateMs,
    );
  } else if (draft) {
    stage("draft", routed ? t("Small draft", "小模型起草") : t("Draft", "起草"), single("draft"));
    if (reviewed) {
      label = rewritten
        ? t("Rewrite", "复核改写")
        : trace.draftAccepted
          ? t("Approved", "复核采纳")
          : t("Reviewed", "送审");
      stage(
        "review",
        routed
          ? trace.draftAccepted && gate
            ? t("Review passed", "大模型复核通过")
            : t("Large review", "大模型复核")
          : t("Verify", "复核"),
        single("verifier"),
      );
      if (calls.some((c) => c.role === "rewrite"))
        stage("large", t("Rewrite", "改写"), single("rewrite"));
    } else if (skip) label = t("Skip review", "免审采纳");
    else if (trace.draftAccepted !== null)
      label = trace.draftAccepted ? t("Accepted", "已采纳") : t("Not used", "未采纳");
  } else stage("unknown", t("No route", "路由不明"));
  if (gate)
    stage(
      "check",
      gate.escalated ? t("Flagged", "质检拦截") : t("Checked", "质检通过"),
      trace.qualityCheck?.checkedMs,
      gate.escalated,
    );
  if (rescued) {
    label = route === "large" ? t("Large retry", "大模型重答") : t("Fallback", "大模型兜底");
    stage(
      "fallback",
      t("Large retry", "大模型重答"),
      trace.qualityCheck?.rescueMs ?? single("large_fallback"),
      failed,
    );
  }
  if (failed) stage("failure", t("Failed", "失败"));
  else if (needsCheck) stage("failure", t("Flagged", "仍有风险"));
  else if (trace.status === "unknown") stage("unknown", t("Unconfirmed", "状态不明"));
  else if (!rescued && !gate) {
    stage(
      "answer",
      skip
        ? t("No review", "跳过复核")
        : reviewed && rewritten
          ? t("Rewritten", "已改写")
          : reviewed && trace.draftAccepted
            ? t("Accepted", "已采纳")
            : t("Answer", "返回回答"),
    );
  }
  const tone: StageKind | "rewrite" =
    failed || needsCheck
      ? "failure"
      : rescued
        ? "fallback"
        : reviewed
          ? rewritten
            ? "rewrite"
            : "review"
          : stages[0].kind;
  return {
    label: failed && !rescued ? t("Failed", "失败") : label,
    tone,
    stages,
    rescued,
    issue,
    reviewed,
    skip,
  };
}
