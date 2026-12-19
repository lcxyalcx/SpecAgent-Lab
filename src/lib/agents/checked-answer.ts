import { checkAnswer } from "./answer-checks";
import type { RunResult } from "./baseline-agent";
import type { AgentTurnTrace } from "./conversation";
import { combineAttempts } from "./quality-rescue";
import { translate, type Locale } from "@/lib/locale";

function retryInstruction(reasons: string[], locale: Locale) {
  const t = translate(locale);
  if (reasons.some(code => ["amount_mismatch", "arithmetic_error", "unsupported_quantity", "ratio_mismatch", "duration_mismatch"].includes(code))) {
    return t("Recalculate from the user's data. Verify units, totals, denominators and times. Omit unverified figures.",
      "请从用户给出的数据重新计算，逐项核对单位、合计、分母和时间，不给未经证实的数值。");
  }
  return t("Answer the latest question directly. Honor prior constraints and corrections. Avoid repetition. Ask for missing information if necessary.",
    "请直接解决用户最新的问题，核对仍适用的约束和更正，避免重复。如缺必要信息，明确指出。");
}

function inspect(attempt: RunResult, history: RunResult[]) {
  const trace = attempt.turnTrace;
  const evidence = [...history, attempt].flatMap(r => r.toolCalls)
    .filter(c => c.success && !c.rejectedCandidate)
    .map(c => JSON.stringify(c.output)).join("\n");
  const reasons = checkAnswer({
    user: trace.userPrompt, priorUsers: history.map(r => r.turnTrace.userPrompt),
    priorAnswers: history.map(r => r.outputText), toolEvidence: evidence, answer: attempt.outputText,
  });
  if (attempt.status === "failed" || trace.modelCalls?.some(c => !c.success)) reasons.push("model_failure");
  if (trace.modelCalls?.some(c => c.truncated)) reasons.push("truncated");
  if (trace.toolErrorCount) reasons.push("tool_failure");
  return reasons;
}

/** Both initial sizes are inspected. A flagged answer gets one fresh large
 * attempt with a fixed instruction. Unresolved risks remain visible. */
export async function checkBothModels(
  candidate: RunResult, history: RunResult[], candidateMs: number, locale: Locale,
  retry: (instruction: string) => Promise<RunResult>,
): Promise<RunResult> {
  const start = performance.now();
  const reasons = inspect(candidate, history);
  const check: NonNullable<AgentTurnTrace["qualityCheck"]> = {
    candidate: candidate.outputText, candidateMs, reasons, escalated: reasons.length > 0,
    checkedMs: performance.now() - start, rescueMs: 0, finalReasons: [],
  };
  if (!check.escalated) {
    candidate.turnTrace.qualityCheck = check;
    return candidate;
  }
  const retryStart = performance.now();
  const final = await retry(retryInstruction(reasons, locale));
  const recheck = performance.now();
  check.rescueMs = recheck - retryStart;
  check.finalReasons = inspect(final, history);
  check.checkedMs += performance.now() - recheck;
  return combineAttempts(candidate, final, check);
}
