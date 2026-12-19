export const skillIds = [
  "memory",
  "constraints",
  "instructions",
  "reasoning",
  "tools",
  "grounding",
  "uncertainty",
  "planning",
] as const;
export type Skill = (typeof skillIds)[number];
export type Probe = {
  bundle?: { instructions: string; table: string };
  checkout?: {
    instructions: string;
    columns: string;
    offers: { stock: number; days: number; fee: number; threshold: number; discount: number }[];
    quantity: number;
    deadline: number;
    fastest: boolean;
    either: string[];
    exclude: string[];
  };
  id: string;
  taskId: string;
  title: string;
  turn: number;
  variant: "main" | "contrast";
  skills: Skill[];
  history: string[];
  prompt: string;
  target: { category: string; maxPrice: number; tags: string[] };
  validSkus: string[];
  catalog: { sku: string; name: string; tags: string[]; price: number }[];
  checks: string[];
};
export type Observation = {
  answer: string;
  choice: string | null;
  pass: boolean;
  issues: string[];
  ms: number;
  inputTokens: number | null;
  outputTokens: number | null;
};
export type Pair = { probe: Probe; small: Observation; large: Observation };
export type SuiteRun = {
  id: string;
  models: { small: string; large: string };
  datasetVersion: string;
  protocolVersion: string;
  createdAt: string;
  pairs: Pair[];
  locale: "en" | "zh";
  datasetHash: string;
};
