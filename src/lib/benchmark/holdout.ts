import { z } from "zod";
import type { BenchmarkTaskDefinition } from "./tasks";

const text = z.string().trim().min(1);
const dataset = z.array(z.object({
  title: text, userGoal: text, expectedOutcome: text, scoringFocus: text,
  category: z.enum(["travel-planning", "customer-support", "product-requirements", "data-analysis", "product-recommendation"]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  turns: z.array(text).length(10), criteria: z.array(text).min(1), failureModes: z.array(text).min(1),
  checkpoints: z.array(z.object({ turn: z.number().int().min(1).max(10), expected: text })).min(1),
})).min(1);

/** A separate CLI dataset. Keep reference checkpoints out of inference and
 * automatic judging. Only the post-run blinded audit receives them. */
export function parseHoldout(data: unknown, prefix: string): BenchmarkTaskDefinition[] {
  const items = dataset.parse(data);
  if (new Set(items.map(t => t.turns[0])).size !== items.length) throw new Error("Duplicate holdout opening.");
  return items.map((t, i) => ({
    id: "holdout-" + prefix + "-" + String(i + 1).padStart(2, "0"),
    category: t.category === "product-requirements" ? "product-requirement-clarification" : t.category,
    difficulty: t.difficulty, title: t.title, userGoal: t.userGoal, expectedOutcome: t.expectedOutcome,
    initialPrompt: t.turns[0], followUpTurns: t.turns.slice(1), suggestedTools: [], tags: [],
    evaluationRubric: { successCriteria: t.criteria, failureModes: t.failureModes, scoringNotes: t.scoringFocus },
  }));
}
