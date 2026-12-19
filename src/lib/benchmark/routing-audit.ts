import type { BenchmarkRunnerResult } from "./runner";

/** Descriptive comparisons on the same task and turn, including earlier
 * differences in each conversation. Exact repeats are flags for review. */
export function auditRouting(batch: BenchmarkRunnerResult) {
  if (batch.routingPolicy !== "difficulty") return null;
  const pairs = batch.plannedTaskIds.map(taskId => {
    const rows = batch.results.filter(r => r.taskId === taskId);
    const a = rows.find(r => r.mode === "baseline");
    const b = rows.find(r => r.mode === "draft_verifier");
    if (!a || !b || rows.length !== 2 || a.status !== "succeeded" || b.status !== "succeeded" ||
        !a.turnTraces.length || a.turnTraces.length !== b.turnTraces.length) return null;
    return b.turnTraces.map((t, i) => {
      const reference = a.turnTraces[i];
      if (!t.routing || t.turnNumber !== reference.turnNumber || t.userPrompt !== reference.userPrompt) return null;
      return {
        taskId, turnNumber: t.turnNumber, route: t.routing.route, difficulty: b.difficulty,
        baselineMs: reference.latencyMs, routedMs: t.latencyMs,
        identical: reference.assistantResponse.trim() === t.assistantResponse.trim(),
      };
    });
  }).flat();
  if (!pairs.length || pairs.some(p => !p)) return null;
  const valid = pairs.filter(p => p !== null);
  const group = (rows: typeof valid) => {
    const baselineMs = rows.reduce((s, p) => s + p.baselineMs, 0);
    const routedMs = rows.reduce((s, p) => s + p.routedMs, 0);
    return {
      turns: rows.length, identical: rows.filter(p => p.identical).length,
      baselineMs, routedMs, latencySaving: baselineMs ? 1 - routedMs / baselineMs : null,
    };
  };
  const flags = batch.results.flatMap(r => r.turnTraces.flatMap((t, i) => {
    const answer = t.assistantResponse.trim();
    const cause = answer === t.userPrompt.trim() ? "user_echo"
      : answer === r.turnTraces[i - 1]?.assistantResponse.trim() ? "repeated_answer" : null;
    return cause && answer ? [{
      taskId: r.taskId, turn: t.turnNumber, mode: r.mode, route: t.routing?.route, cause,
    }] : [];
  }));
  return {
    version: batch.routerVersion,
    byRoute: Object.fromEntries(["small", "large", "review"].map(route =>
      [route, group(valid.filter(p => p.route === route))])),
    byDifficulty: Object.fromEntries(["easy", "medium", "hard"].map(difficulty =>
      [difficulty, group(valid.filter(p => p.difficulty === difficulty))])),
    flags,
  };
}
