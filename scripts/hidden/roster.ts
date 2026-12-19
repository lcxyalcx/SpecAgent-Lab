import { arms, labelFor } from "../../src/lib/suite/current";

export const parateraModels = [
  "GLM-4.5-Flash",
  "GLM-5.2",
  "Qwen3.8-Flash",
  "Qwen3.8-Max",
  "DeepSeek-V4.1-Flash-1017",
  "Qwen3.8-27B",
  "GLM-4.7",
  "Qwen3.7-Max",
] as const;
export type ExtraModel = (typeof parateraModels)[number];
const draftPairs = [
  [0, 1],
  [0, 3],
  [2, 1],
  [2, 3],
  [4, 1],
  [4, 3],
] as const;
export const extraArms = [
  ...parateraModels.map((m) => [m]),
  ...draftPairs.map(([i, j]) => [parateraModels[i], parateraModels[j]]),
].map((models) => ({ models, id: models.join("+"), name: models.join(" → ") }));
export const openaiArms = arms.map((a) => ({ ...a, name: a.models.map(labelFor).join(" → ") }));
export const combined = [...openaiArms, ...extraArms];
const id = (a: number, b: number) => parateraModels[a] + "+" + parateraModels[b];
// Only the complete, balanced GLM x Qwen factorial identifies the contrast.
export const vendorGrid = [
  [id(0, 1), id(0, 3)],
  [id(2, 1), id(2, 3)],
] as const;
