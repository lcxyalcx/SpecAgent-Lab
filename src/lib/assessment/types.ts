import type { ApiProviderConfigInput } from "@/lib/ai/config";
import type { AiProvider } from "@/lib/ai/catalog";

import type { Locale } from "@/lib/locale";
export type { Locale } from "@/lib/locale";
export type Change = "add" | "replace" | "remove" | "no_match" | "partial";
export type Strategy = "original" | "strict";
export type Query = { category: string; maxPrice: number; tags: string[] };
export type Candidate = {
  sku: string;
  name: string;
  category: string;
  price: number;
  tags: string[];
};
export type TaskTurn = { prompt: string; target: Query };
export type EvalCase = {
  id: string;
  title: string;
  split: "dev" | "holdout";
  change: Change;
  turns: TaskTurn[];
};
export type Choice = { action: "recommend" | "no_match"; sku: string | null; explanation: string };
export type Issue =
  | "wrong_query"
  | "missed_update"
  | "over_budget"
  | "missing_tag"
  | "unsupported"
  | "false_refusal"
  | "false_recommendation"
  | "invalid_output"
  | "runtime";
export type Grade = { pass: boolean; issues: Issue[]; expectedSkus: string[]; reason: string };
export type Rating = 0 | 1 | 2;
export type Review = { trialId: string; reviewer: string; rating: Rating; note: string };
export type Trace = {
  turn: number;
  prompt: string;
  target: Query;
  query: Query;
  candidates: Candidate[];
  choice: Choice;
  grade: Grade;
  latencyMs: number;
  tokens: number | null;
  costUsd: number | null;
};
export type Trial = {
  id: string;
  caseId: string;
  armId: string;
  // Earlier datasets had four turns and did not store the planned count.
  plannedTurns?: number;
  turns: Trace[];
  pass: boolean;
  latencyMs: number;
  tokens: number | null;
  costUsd: number | null;
  judge: { rating: Rating; reason: string } | null;
  judgeError?: string;
  judgeTokens?: number;
  judgeCostUsd?: number;
  error?: string;
};
export type Arm = { id: string; model: string; strategy: Strategy };
export type ExperimentSummary = {
  locale?: Locale;
  id: string;
  name: string;
  createdAt: string;
  provider: AiProvider;
  split: EvalCase["split"];
  arms: Arm[];
  caseIds: string[];
  datasetVersion: string;
  graderVersion: string;
  judgeModel: string | null;
  protocolVersion?: string;
  prices?: Record<string, { input: number; output: number }>;
};
export type Experiment = ExperimentSummary & { trials: Trial[]; reviews: Review[] };
export type RunRequest = {
  locale?: Locale;
  name: string;
  split: EvalCase["split"];
  models: string[];
  strategies: Strategy[];
  providerConfig: ApiProviderConfigInput;
  judgeModel?: string;
  caseIds?: string[];
  // Explicit rates in USD per million tokens. Unpriced real models show null.
  prices?: Record<string, { input: number; output: number }>;
};
export type RunEvent =
  | { type: "progress"; completed: number; total: number; caseId: string; armId: string }
  | { type: "complete"; experiment: Experiment }
  | { type: "error"; message: string };
export type Summary = {
  total: number;
  passed: number;
  passRate: number | null;
  missing: number;
  errors: number;
  p50: number;
  p95: number;
  costPerSuccess: number | null;
  avgTokens: number | null;
  // Rates in [0,1]; null for no applicable samples.
  dimensions: Record<string, { hits: number; total: number; rate: number | null }>;
};
export type Comparison = {
  total: number;
  bothPass: number;
  bothFail: number;
  fixed: string[];
  regressed: string[]; // case IDs
  delta: number;
  interval: [number, number]; // candidate minus base, fractional
  decision: string;
  reason: string;
  newSevere: string[];
  newSevereTurns: Record<string, number>;
};
export type Calibration = {
  count: number;
  agreement: number | null;
  matrix: number[][];
  falseAccepts: number;
  humanCount: number;
  humanAgreement: number | null;
};
export type StudioData = { cases: EvalCase[]; demo: Experiment; history: ExperimentSummary[] };
