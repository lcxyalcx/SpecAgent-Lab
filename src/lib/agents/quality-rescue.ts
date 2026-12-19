import type { RunResult } from "./baseline-agent";
import type { AgentTurnTrace, ConversationMessage } from "./conversation";
import { checkCandidate } from "./quality-gate";

/** Only a small-model answer can enter here. The rescue sees the original
 * transcript, without the rejected proposal or the evaluator's rubric. */
export async function checkAndRescue(
  candidate: RunResult,
  transcript: ConversationMessage[],
  candidateMs: number,
  rescue: () => Promise<RunResult>,
): Promise<RunResult> {
  const started = performance.now();
  const prior = transcript.slice(0, -1);
  const first = candidate.turnTrace;
  const reasons = checkCandidate({
    user: first.userPrompt,
    priorUsers: prior.filter(m => m.role === "user").map(m => m.content),
    priorAnswers: prior.filter(m => m.role === "assistant").map(m => m.content),
    answer: candidate.outputText,
    toolEvidence: candidate.toolCalls.filter(t => t.success).map(t => JSON.stringify(t.output)).join("\n"),
  });
  if (candidate.status === "failed" || first.modelCalls?.some(c => !c.success)) reasons.push("model_failure");
  if (first.modelCalls?.some(c => c.truncated)) reasons.push("truncated");
  if (first.toolErrorCount > 0) reasons.push("tool_failure");
  const check = {
    reasons, candidate: candidate.outputText, candidateMs,
    checkedMs: performance.now() - started, rescueMs: 0, escalated: reasons.length > 0,
  };
  if (!check.escalated) {
    first.qualityCheck = check;
    return candidate;
  }

  const retryStart = performance.now();
  const final = await rescue();
  check.rescueMs = performance.now() - retryStart;
  return combineAttempts(candidate, final, check);
}

export function combineAttempts(
  candidate: RunResult, final: RunResult, check: NonNullable<AgentTurnTrace["qualityCheck"]>,
) {
  const first = candidate.turnTrace;
  // Keep failures and all paid work observable even if the final answer succeeds.
  final.startedAt = candidate.startedAt;
  final.toolCalls = [...candidate.toolCalls.map(c => ({ ...c, rejectedCandidate: true })), ...final.toolCalls];
  const trace = final.turnTrace;
  trace.qualityCheck = check;
  trace.fallbacks = [...(first.fallbacks ?? []), ...(trace.fallbacks ?? [])];
  trace.modelCalls = [...(first.modelCalls ?? []), ...(trace.modelCalls ?? [])];
  for (const key of ["inputTokens", "outputTokens", "totalTokens", "toolCallCount", "toolErrorCount"] as const) {
    final.metrics[key] += candidate.metrics[key];
    trace[key] = final.metrics[key];
  }
  final.metrics.estimatedCostUsd += candidate.metrics.estimatedCostUsd;
  // Runner prices the combined calls once using the configured price table.
  trace.estimatedCostUsd = null;
  final.latencyMs = trace.latencyMs = Math.round(check.candidateMs + check.checkedMs + check.rescueMs);
  return final;
}
