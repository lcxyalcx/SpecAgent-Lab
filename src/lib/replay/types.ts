import type { Locale } from "@/lib/locale";

export type ReplaySource =
  | "core"
  | "challenge"
  | "frontier"
  | "hybrid"
  | "adaptive"
  | "graded"
  | "hidden"
  | "qwen"
  | "demo"
  | "saved";
export type ReplayQuery = {
  run: ReplaySource;
  task?: string;
  single?: string;
  team?: string;
  lang?: Locale;
  repeat?: number;
  level?: "L1" | "L2" | "L3";
  anchor?: string; // saved run ID or Lab Sim sample ID
};
export type Choice = { id: string; label: string };
export type ReplayCall = {
  pass?: boolean | null; // public deterministic grading only
  model: string;
  role: string; // localized e.g. small, review, retry
  ms: number | null;
  cost?: number | null;
  tokens?: number | null;
  answer?: string | null; // candidate if available
  fallback?: boolean;
};
export type ReplaySide = {
  answer: string | null;
  pass: boolean | null; // only when directly graded at this turn
  route: string; // short localized label
  reason?: string;
  failed?: boolean;
  ms: number | null; // full measured turn including local checks
  cost: number | null;
  tokens?: number | null;
  fallback: boolean | null; // true only with evidence
  fallbackMs?: number | null;
  fallbackCost?: number | null;
  checkMs?: number | null;
  calls?: ReplayCall[];
  warnings?: string[];
};
export type ReplayTurn = {
  turn: number; // actual conversation number, deep links use #turn-N
  label?: string; // optional localized label, e.g. contrast
  prompt: string | null; // shared user prompt; null for hidden
  history?: string[]; // optional earlier user messages
  gold?: string | null;
  single: ReplaySide | null;
  team: ReplaySide | null;
};
export type Replay = {
  query: ReplayQuery & { task: string; single: string; team: string }; // resolved selection
  title: string; // task title
  tasks: Choice[];
  singles: Choice[];
  teams: Choice[];
  repeats?: number[]; // same attempts only
  languages?: Locale[]; // if language switching available
  turns: ReplayTurn[];
  unit: "usd" | "units" | "none";
  note?: string; // concise localized disclosure on source / measurement
  singleHref?: string; // run detail without hash, if available
  teamHref?: string;
  backHref?: string; // /dashboard?...
  scores?: { single: number | null; team: number | null; label?: string }; // whole conversation scores 0..1
  focus?: number; // suggested starting turn number
};
