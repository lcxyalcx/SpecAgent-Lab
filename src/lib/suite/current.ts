import type { Probe } from "./types";

export const models = ["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol", "gpt-6.3-astra"] as const;
export type CurrentModel = (typeof models)[number];
export const arms = [
  ...models.map((m) => ({ id: m, models: [m] })),
  ...models.slice(1).map((m) => ({ id: "luna+" + m, models: [models[0], m] })),
];
export const protocol = "sku-low-v2";
export const policyVersion = "luna-escalate-v1";
export const cap = 512;
// Standard, short context USD per million tokens. No cache discount assumed.
export const prices: Record<CurrentModel, { input: number; output: number }> = {
  "gpt-6-luna": { input: 0.1, output: 0.5 },
  "gpt-6.1-terra": { input: 1, output: 5 },
  "gpt-6.2-sol": { input: 2, output: 10 },
  "gpt-6.3-astra": { input: 8, output: 40 },
};
const labels: Record<CurrentModel, string> = {
  "gpt-6-luna": "GPT-6 Luna",
  "gpt-6.1-terra": "GPT-6.1 Terra",
  "gpt-6.2-sol": "GPT-6.2 Sol",
  "gpt-6.3-astra": "GPT-6.3 Astra",
};
export function labelFor(model: CurrentModel) {
  return labels[model];
}

// Only user-visible history and the unscreened catalog are available to the gate.
// Abstentions, unknown IDs and invalid formats all require a second opinion.
export function escalate({ history, catalog }: Pick<Probe, "history" | "catalog">, answer: string) {
  return history.length >= 5 || !catalog.some((item) => item.sku === answer.trim());
}
