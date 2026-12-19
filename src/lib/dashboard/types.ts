import type { BenchmarkMode } from "@/lib/benchmark/runner";
import type { BenchmarkVerificationSummary, WorkflowEvidence } from "@/lib/benchmark/verification";
import type { StorageInfo } from "@/lib/persistence/state";

export type BenchmarkWorkflowMode = BenchmarkMode;
export type DifficultyRoute = "small" | "large" | "review";
export type TurnRoute = DifficultyRoute | "rescue" | "direct" | "accepted" | "rewrite" | "failed" | "unknown";

export type NormalizedRun = WorkflowEvidence & {
  id: string;
  name: string;
  createdAt: string;
  storage?: "database" | "file";
  plannedModes?: BenchmarkMode[];
  routingPolicy?: "difficulty";
  qualityGate?: boolean;
  capabilityRouting?: boolean;
  qualityChecks?: number;
  finalRiskTurns?: number[];
  rescueMs?: number;
  routerVersion?: string;
  toolPolicy?: "required" | "advisory";
  category: string;
  difficulty: number | null;
  costUsd: number | null;
  toolCallCount?: number;
  toolErrorRate: number;
  draftAcceptanceRate: number | null;
  routes: TurnRoute[];
  totalTokens?: number;
};

// Only scalar metrics and routing decisions may cross the server/client boundary.
export type ReportRun = Omit<NormalizedRun, "prompts" | "plannedTaskIds" | "plannedModes">;
export type TaskPair = {
  taskId?: string;
  retestable?: boolean;
  title: string;
  category: string;
  runs: ReportRun[];
  matched: boolean;
  scoreDelta: number | null;
  latencyDeltaMs: number | null;
  issues: ("missing" | "duplicate" | "failed" | "unmatched" | "scoring" | "tool" | "fallback")[];
};

export type BatchQuery = { batch?: string; provider?: string; run?: string };
export type BatchChoice = {
  href: string;
  routingPolicy?: "difficulty";
  qualityGate?: boolean;
  capabilityRouting?: boolean;
  createdAt: string;
  provider?: string;
  benchmarkId?: string;
  language?: string;
  count: number;
  expected?: number;
};

export type DashboardPayload = {
  source: "database" | "mixed" | "file" | "demo" | "unavailable";
  databaseMessage: string | null;
  storage: StorageInfo;
  batchLabel: string;
  productInsight: string;
  batches: BatchChoice[];
  selected?: BatchChoice;
  missing: boolean;
  verification: BenchmarkVerificationSummary;
  singleMode: boolean;
  comparable: boolean;
  scoreEffect: {
    mean: number;
    interval95: [number, number] | null;
    improved: number;
    unchanged: number;
    declined: number;
  } | null;
  pairs: TaskPair[];
  overview: {
    totalRuns: number;
    toolErrorRate: number;
    failed: number;
  };
  comparison: Record<BenchmarkMode, {
    runCount: number;
    avgLatencyMs: number;
    avgCostUsd: number | null;
    avgTaskSuccessScore: number;
    avgTokens: number | null;
  } | null>;
  recentRuns: Pick<ReportRun, "id" | "name" | "mode" | "createdAt" | "taskSuccessScore" | "provider" | "failed" | "judgeControlsPassed" | "routingPolicy" | "qualityGate" | "capabilityRouting">[];
};
