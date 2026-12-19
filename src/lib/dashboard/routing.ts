import type { translate } from "@/lib/locale";
import type { AgentTurnTrace } from "@/lib/agents/conversation";
import type { DifficultyRoute, ReportRun, TurnRoute } from "./types";

export function readRoutingPolicy(input: unknown) {
  return input && typeof input === "object" && "routingPolicy" in input && input.routingPolicy === "difficulty"
    ? "difficulty" as const : undefined;
}

export function readTurnRouting(input: unknown): { route: DifficultyRoute; reason: string } | undefined {
  if (!input || typeof input !== "object" || !("route" in input)) return;
  const { route } = input;
  if (route !== "small" && route !== "large" && route !== "review") return;
  return { route, reason: "reason" in input && typeof input.reason === "string" ? input.reason : "" };
}

export function readQualityCheck(value: unknown): AgentTurnTrace["qualityCheck"] {
  if (!value || typeof value !== "object") return;
  const { escalated, reasons, finalReasons, candidate, checkedMs, candidateMs, rescueMs } = value as Record<string, unknown>;
  const duration = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
  if (typeof escalated !== "boolean" || !Array.isArray(reasons) || !reasons.every(r => typeof r === "string") ||
      typeof candidate !== "string" || !duration(checkedMs) || !duration(candidateMs) || !duration(rescueMs)) return;
  return { escalated, reasons, candidate, checkedMs, candidateMs, rescueMs,
    ...(Array.isArray(finalReasons) && finalReasons.every(r => typeof r === "string") && { finalReasons }) };
}

// Assign each turn to one path, even when a review and a rescue both used the large model.
export function finalRoute(route?: DifficultyRoute, escalated?: boolean): TurnRoute {
  if (!route) return "unknown";
  return escalated ? "rescue" : route;
}

// The persisted experiment slot is shared by multiple workflows.
export function workflowNames(t: ReturnType<typeof translate>, policy?: "difficulty", qualityGate?: boolean, capabilityRouting?: boolean) {
  return policy === "difficulty" ? {
    baseline: t("Single model", "单模型"),
    draft_verifier: capabilityRouting ? t("Capability routing", "胜任判断与双模型质检")
      : qualityGate ? t("Quality-gated routing", "质检动态路由") : t("Difficulty routing", "按难度路由"),
  } : {
    baseline: t("Single agent", "单代理"),
    draft_verifier: t("Draft and verify", "草稿加校验"),
  };
}

export function routeCounts(runs: Pick<ReportRun, "mode" | "routes" | "turnCount">[]) {
  const counts: Record<TurnRoute, number> = {
    small: 0, large: 0, review: 0, rescue: 0, direct: 0, accepted: 0, rewrite: 0, failed: 0, unknown: 0,
  };
  for (const r of runs.filter(r => r.mode === "draft_verifier")) {
    for (const route of r.routes) counts[route]++;
    counts.unknown += Math.max(0, (r.turnCount ?? 0) - r.routes.length);
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const reviewed = counts.accepted + counts.rewrite + counts.review;
  const largeTurns = reviewed + counts.large + counts.rescue;
  const largeRate = total && !counts.failed && !counts.unknown ? largeTurns / total : null;
  return { counts, total, largeTurns, largeRate };
}
