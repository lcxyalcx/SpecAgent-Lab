import { arms, labelFor } from "../../src/lib/suite/current";

export const parateraModels = [
  "DeepSeek-V4.1-Flash-1017",
  "DeepSeek-V4-Pro-0813",
  "GLM-5.3-Flash",
  "GLM-5.3",
  "Qwen3.8-Flash",
  "Qwen4-Max",
  "MiniMax-M3.1-Flash",
  "Kimi-K3.1-Pro",
] as const;
export type ExtraModel = (typeof parateraModels)[number];
const draftPairs = [
  [0, 1],
  [2, 3],
  [4, 5],
  [0, 7],
  [6, 7],
] as const;
export const extraArms = [
  ...parateraModels.map((m) => [m]),
  ...draftPairs.map(([i, j]) => [parateraModels[i], parateraModels[j]]),
].map((models) => ({ models, id: models.join("+"), name: models.join(" → ") }));
export const openaiArms = arms.map((a) => ({ ...a, name: a.models.map(labelFor).join(" → ") }));
export const combined = [...openaiArms, ...extraArms];
