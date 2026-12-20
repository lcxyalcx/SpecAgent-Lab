import type { VendorReport } from "./vendor-comparison";
export type Grade = "L1" | "L2" | "L3";
export type Language = "zh" | "en";
export type Arm = { id: string; models: readonly string[]; name: string };
export type GradeRecord = {
  task: string;
  level: Grade;
  lang: Language;
  arm: string;
  repeat: number;
  pass: boolean;
  noSolution: boolean;
  escalated: boolean;
  ms: number;
  tokens: number;
  truncated: boolean;
};
export type GradeRow = {
  id: string;
  name: string;
  team: boolean;
  rank: number;
  score: number;
  ci: [number, number];
  feasibleScore: number;
  correctNone: number;
  mean: number;
  p95: number;
  tokens: number;
  escalation: number;
  truncated: number;
  levels: Record<Grade, number>;
  // Team minus fallback run alone. Accuracy in percentage points, time in ms.
  vsSolo: null | { id: string; score: number; ci: [number, number]; mean: number; tokens: number };
};
export type GradeReport = {
  n: number; // unique tasks
  noSolution: number; // unique tasks
  mixed: number; // tasks where the single models disagree (majority vote per model)
  rows: GradeRow[];
};
export type GradeReports = Record<Language | "all", Record<Grade | "all", GradeReport>>;
export type GradedRelease = {
  roster?: Arm[];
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
  tokens: number;
  repeats: number;
  reports: GradeReports;
  vendor: Record<Language | "all", Record<Grade | "all", VendorReport<number>>>;
};
