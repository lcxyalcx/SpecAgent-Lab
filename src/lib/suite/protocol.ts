import { tagLabels, zhTagLabels } from "../assessment/catalog";
import type { Observation, Probe, SuiteRun } from "./types";

export const datasetVersion = "core-30-v1";
export const protocolVersion = "sku-replay-v1";
export const decoding = { temperature: 0, seed: 42, max_tokens: 32 } as const;
type Locale = SuiteRun["locale"];

// Whitelist the model-visible fields. Never serialize a probe into a model request.
export function messagesFor(
  {
    catalog,
    history,
    prompt,
    checkout,
    bundle,
  }: Pick<Probe, "catalog" | "history" | "prompt" | "checkout" | "bundle">,
  locale: Locale,
) {
  const zh = locale === "zh";
  const turns = [...history, prompt].map((turn, i) => i + 1 + ". " + turn);
  if (bundle) {
    return [
      { role: "system", content: bundle.instructions },
      { role: "user", content: [bundle.table, "", ...turns].join("\n") },
    ];
  }
  const labels = zh ? zhTagLabels : tagLabels;
  const rows = catalog.map(({ sku, price, tags }, i) => {
    const terms = checkout?.offers[i];
    const fields = terms
      ? [terms.stock, terms.days, terms.fee, terms.threshold, terms.discount]
      : [];
    return [sku, price, ...fields, tags.map((tag) => labels[tag] ?? tag).join(", ")].join(" | ");
  });
  const instructions =
    checkout?.instructions ??
    (zh
      ? "根据按时间排列的用户需求，从目录选一个商品。保留未撤回的条件，更新或删除被修改的条件。价格不能超过当前预算，必须明确具备所有要求的标签。只输出一个完全匹配的 SKU 原文。如果没有符合全部条件的商品，只输出 NONE。不要解释。"
      : "Select one item from the catalog using the chronological user requests. Keep requirements until replaced or removed. Price must be at most the current budget and all required tags must be explicitly present. Output only one matching SKU verbatim. If none qualify, output only NONE. No explanation.");
  return [
    { role: "system", content: instructions },
    {
      role: "user",
      content: [
        checkout?.columns ?? (zh ? "SKU | 元 | 标签" : "SKU | CNY | tags"),
        ...rows,
        "",
        ...turns,
      ].join("\n"),
    },
  ];
}

export type Reading = Pick<Observation, "answer" | "ms" | "inputTokens" | "outputTokens"> & {
  runtime?: boolean;
};

export function grade(probe: Probe, reading: Reading, previous?: Probe): Observation {
  const { answer, ms, inputTokens, outputTokens } = reading;
  const metrics = { answer, ms, inputTokens, outputTokens };
  if (reading.runtime) return { ...metrics, choice: null, pass: false, issues: ["runtime"] };
  const choice = answer.trim();
  const item = probe.catalog.find((row) => row.sku === choice);
  const issues: string[] = [];
  if (choice === "NONE") {
    if (probe.validSkus.length) issues.push("false_refusal");
  } else if (!item) {
    issues.push(/^prod-[a-z0-9-]+$/.test(choice) ? "unknown_sku" : "illegal_format");
  } else if (!probe.validSkus.includes(choice)) {
    if (!probe.validSkus.length) issues.push("false_accept");
    if (probe.bundle) {
      // The catalog contains every syntactically possible combination, including
      // infeasible ones. No feasibility flags are sent to the model or used by routing.
      issues.push(...item.tags);
      if (!item.tags.length) issues.push("suboptimal_choice");
    } else if (probe.checkout) {
      const { quantity, deadline, either, exclude, offers } = probe.checkout;
      const offer = offers[probe.catalog.indexOf(item)];
      const subtotal = quantity * item.price;
      if (
        subtotal + offer.fee - (subtotal >= offer.threshold ? offer.discount : 0) >
        probe.target.maxPrice
      )
        issues.push("over_budget");
      if (offer.stock < quantity) issues.push("insufficient_stock");
      if (offer.days > deadline) issues.push("late_delivery");
      if (either.length && !either.some((tag) => item.tags.includes(tag)))
        issues.push("missing_alternative");
      if (exclude.some((tag) => item.tags.includes(tag))) issues.push("excluded_tag");
    } else if (item.price > probe.target.maxPrice) issues.push("over_budget");
    if (probe.target.tags.some((tag) => !item.tags.includes(tag))) issues.push("missing_tag");
    if (!issues.length && probe.checkout) issues.push("suboptimal_choice");
    if (!issues.length) throw new Error("Inconsistent reference for " + probe.id);
  }
  // Observable pattern only. No inference about the model's internal reasoning.
  if (
    issues.length &&
    previous &&
    previous.taskId === probe.taskId &&
    (choice === "NONE" ? !previous.validSkus.length : previous.validSkus.includes(choice))
  ) {
    issues.push("stale_constraint");
  }
  return {
    ...metrics,
    choice: item || choice === "NONE" ? choice : null,
    pass: !issues.length,
    issues,
  };
}

export function inputRow(probe: Probe, locale: Locale) {
  if (probe.bundle) {
    return {
      id: probe.id,
      messages: messagesFor(probe, locale),
      reasoning_effort: "low",
      max_completion_tokens: 1536,
      store: false,
    };
  }
  return { id: probe.id, messages: messagesFor(probe, locale), ...decoding };
}

export function goldRow({ id, taskId, turn, variant, target, checks, validSkus, skills }: Probe) {
  return { id, taskId, turn, variant, target, checks, validSkus, skills };
}

export async function digest(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function datasetFingerprint(probes: Probe[], locale: Locale) {
  return digest(probes.map((p) => [inputRow(p, locale), goldRow(p)]));
}
