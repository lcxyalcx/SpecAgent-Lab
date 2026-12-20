import type { Grade, Language } from "./graded-types";
export type RouteArm = {
  id: string;
  name: string;
  models: string[];
  kind: "single" | "v1" | "direct" | "v2" | "mixed" | "hybrid";
  compact: boolean;
};
export type RouteRecord = {
  task: string;
  level: Grade;
  lang: Language;
  arm: string;
  repeat: number;
  pass: boolean;
  ms: number;
  localMs: number;
  // Components of the measured totals on Hybrid 120. Never charge them twice.
  checkMs?: number;
  fallbackMs?: number;
  fallbackCost?: number;
  fallbackPass?: boolean;
  fallbackFalseNone?: boolean;
  tokens: number;
  cost: number;
  escalated: boolean;
  first: string;
  truncated: boolean;
  noSolution: boolean;
};
export type RouteRow = RouteArm & {
  team: boolean;
  rank: number;
  score: number;
  ci: [number, number];
  mean: number;
  p95: number;
  tokens: number;
  cost: number;
  escalation: number;
  localMs: number;
  // Time and cost are per-decision means. fallbackPass counts correct recoveries.
  checkMs?: number;
  fallbackMs?: number;
  fallbackCost?: number;
  fallbackPass?: number;
  fallbackFalseNone?: number;
  truncated: number;
  first: Record<string, number>;
  levels: Record<Grade, number>;
};
export type Contrast = { gap: number; ci: [number, number] };
export type RouteContrast = {
  a: string;
  b: string;
  score: Contrast;
  mean: Contrast;
  cost: Contrast;
  tokens: Contrast;
  // Hybrid 120 compares the unrounded paired interval endpoints with zero.
  joint?: boolean;
};
export type RouteReport = { n: number; rows: RouteRow[]; pairs: RouteContrast[] };
export type RouteReports = Record<Language | "all", Record<Grade | "all", RouteReport>>;
export type Price = { input: number; output: number; url: string };
export type RouteRelease = {
  openai?: {
    createdAt: string;
    decisions: number;
    calls: number;
    interruptions: number;
    tokens: number;
    totalUsd: number;
    recordHash: string;
    arms: string[];
  };
  version: string;
  createdAt: string;
  datasetHash: string;
  recordHash: string;
  decisions: number;
  calls: number;
  interruptions: number;
  tokens: number;
  totalUsd: number;
  repeats: number;
  prices: Record<string, Price>;
  reports: RouteReports;
};
