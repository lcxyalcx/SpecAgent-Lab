import type { ModelCallTrace } from "@/lib/agents/conversation";
import { z } from "zod";

/** USD per million tokens. Omit cachedInput to bill all input at one rate. */
export type LivePrices = Record<string, { input: number; output: number; cachedInput?: number }>;

export function configuredLivePrices(): LivePrices {
  const rate = z.number().finite().nonnegative();
  try {
    return z.record(z.object({ input: rate, output: rate, cachedInput: rate.optional() }).strict())
      .parse(JSON.parse(process.env.SPECAGENT_PRICES_USD?.trim() || "{}"));
  } catch {
    throw new Error("Invalid SPECAGENT_PRICES_USD. Use nonnegative USD rates per million tokens.");
  }
}

export type LiveCallTotals = {
  /** SDK generations, including rejected and failed attempts. */
  calls: number;
  /** Completed provider responses, including follow-up requests after tools. */
  completedSteps: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  costUsd: number | null;
  unpricedCalls: number;
};

export type LiveCallsSummary = {
  active: LiveCallTotals;
  judge: LiveCallTotals;
  total: LiveCallTotals;
  byRole: Record<ModelCallTrace["role"], LiveCallTotals>;
};

type MeasuredCall = ModelCallTrace & { inputTokens: number; outputTokens: number };
const isCount = (n: number | null): n is number => n !== null && Number.isSafeInteger(n) && n >= 0;
const isRate = (n: number) => Number.isFinite(n) && n >= 0;

function matchesModel(call: ModelCallTrace) {
  return !!call.requestedModel?.trim() && call.responseModel === call.requestedModel;
}

function completeUsage(call: ModelCallTrace): call is MeasuredCall {
  return call.usageMissing === false && isCount(call.inputTokens) && isCount(call.outputTokens) &&
    (call.cachedInputTokens === null ||
      (isCount(call.cachedInputTokens) && call.cachedInputTokens <= call.inputTokens));
}

/** A direct answer uses the same model and rate as the corresponding draft or review. */
export function modelSize(role: ModelCallTrace["role"]) {
  if (role === "draft" || role === "small_direct") return "small";
  if (role === "baseline" || role === "large_direct" || role === "large_fallback" ||
      role === "verifier" || role === "rewrite") return "large";
  return null;
}

export function hasMeasuredUsage(call: ModelCallTrace, expectedModel: string) {
  return call.requestedModel === expectedModel && matchesModel(call) && completeUsage(call);
}

// An unusable answer can still be billed. Include every attempt, even on fallback.
function charge(call: ModelCallTrace, prices: LivePrices) {
  if (!completeUsage(call) || !matchesModel(call) || !Object.hasOwn(prices, call.requestedModel)) {
    return null;
  }
  const price = prices[call.requestedModel];
  if (!price || !isRate(price.input) || !isRate(price.output) ||
      (price.cachedInput !== undefined && !isRate(price.cachedInput))) return null;
  const cachedRate = price.cachedInput ?? price.input;
  if (cachedRate !== price.input && call.cachedInputTokens === null) return null;
  const cached = call.cachedInputTokens ?? 0;
  const amount = (call.inputTokens - cached) * price.input + cached * cachedRate +
    call.outputTokens * price.output;
  return Number.isFinite(amount) ? amount : null;
}

/** Active usage excludes the independent judge. Empty groups have no observed cost. */
export function summarizeLiveCalls(
  calls: readonly ModelCallTrace[],
  prices: LivePrices = {},
): LiveCallsSummary {
  function totals(group: readonly ModelCallTrace[]): LiveCallTotals {
    function sum(field: "inputTokens" | "outputTokens" | "cachedInputTokens" | "stepCount") {
      let total = 0;
      for (const call of group) {
        const value = call[field];
        if (!isCount(value)) return null;
        total += value;
      }
      return isCount(total) ? total : null;
    }
    let amount = 0;
    let unpricedCalls = 0;
    for (const call of group) {
      const value = charge(call, prices);
      if (value === null) unpricedCalls++;
      else amount += value;
    }
    return {
      calls: group.length,
      completedSteps: sum("stepCount"),
      inputTokens: sum("inputTokens"),
      outputTokens: sum("outputTokens"),
      cachedInputTokens: sum("cachedInputTokens"),
      costUsd: group.length && !unpricedCalls && Number.isFinite(amount) ? amount / 1e6 : null,
      unpricedCalls,
    };
  }

  const roleTotals = (role: ModelCallTrace["role"]) => totals(calls.filter(c => c.role === role));
  const judge = roleTotals("judge");
  return {
    active: totals(calls.filter(c => c.role !== "judge")),
    judge,
    total: totals(calls),
    byRole: {
      baseline: roleTotals("baseline"),
      small_direct: roleTotals("small_direct"),
      large_direct: roleTotals("large_direct"),
      large_fallback: roleTotals("large_fallback"),
      draft: roleTotals("draft"),
      verifier: roleTotals("verifier"),
      rewrite: roleTotals("rewrite"),
      judge,
    },
  };
}

/**
 * Sensitivity analysis for matched runs, excluding judges and cache discounts.
 * Normalize the large model's input rate to 1. Both models use the same
 * output/input price multiplier. A ratio of 0.2 means 20% of the large rate.
 */
export function estimateDraftBreakEven(
  baselineCalls: readonly ModelCallTrace[],
  collaborativeCalls: readonly ModelCallTrace[],
  outputMultiplier: number,
) {
  const unavailable = (reason: string) => ({
    outputMultiplier, breakEvenRatio: null, save35Ratio: null, reason,
  });
  if (!isRate(outputMultiplier)) return unavailable("invalid_output_multiplier");
  const baseline = baselineCalls.filter(c => c.role !== "judge");
  const active = collaborativeCalls.filter(c => c.role !== "judge");
  if (!baseline.every(completeUsage) || !active.every(completeUsage)) {
    return unavailable("incomplete_usage");
  }
  const smallCalls = active.filter(c => modelSize(c.role) === "small");
  const largeCalls = active.filter(c => modelSize(c.role) === "large");
  if (!baseline.length || !active.length) return unavailable("missing_calls");
  const all = [...baseline, ...active];
  if (!all.every(matchesModel)) return unavailable("unconfirmed_model");
  const large = baseline[0].requestedModel;
  const small = smallCalls[0]?.requestedModel;
  if (large === small || baseline.some(c => c.role !== "baseline" || c.requestedModel !== large) ||
      active.some(c => c.role === "baseline" || !modelSize(c.role)) ||
      largeCalls.some(c => c.requestedModel !== large) || smallCalls.some(c => c.requestedModel !== small)) {
    return unavailable("inconsistent_model_roles");
  }
  if (!smallCalls.length) return unavailable("no_small_model_calls");

  const units = (group: MeasuredCall[]) =>
    group.reduce((sum, c) => sum + c.inputTokens + outputMultiplier * c.outputTokens, 0);
  const baselineUnits = units(baseline);
  const smallUnits = units(smallCalls);
  const largeUnits = units(largeCalls);
  if (!baselineUnits || !smallUnits || !Number.isFinite(baselineUnits + smallUnits + largeUnits)) {
    return unavailable("invalid_weighted_usage");
  }
  function threshold(target: number) {
    const budget = target * baselineUnits - largeUnits;
    return budget < 0 ? null : budget / smallUnits;
  }
  const breakEvenRatio = threshold(1);
  const save35Ratio = threshold(0.65);
  return {
    outputMultiplier,
    breakEvenRatio,
    save35Ratio,
    reason: breakEvenRatio === null ? "review_exceeds_baseline"
      : save35Ratio === null ? "review_exceeds_savings_target" : null,
  };
}
