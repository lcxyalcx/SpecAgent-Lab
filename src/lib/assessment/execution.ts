import { generateText } from "ai";
import type { ZodType } from "zod";
import { getLanguageModel } from "../ai/provider";
import { searchCatalog } from "./catalog";
import { gradeTurn, eligibleSkus } from "./grader";
import {
  choiceSchema,
  decisionMessage,
  judgeMessage,
  judgeSchema,
  plannerMessage,
  querySchema,
  type History,
  type Message,
  type ValidRun,
} from "./protocol";
import { simulateChoice, simulateQuery, simulateReview } from "./sim";
import type { Arm, EvalCase, Locale, Query, Trace, Trial } from "./types";

type Completion = { text: string; inputTokens?: number; outputTokens?: number };
export type Generate = (
  model: string,
  message: Message,
  signal?: AbortSignal,
) => Promise<Completion>;

export function remoteGenerator(config: ValidRun["providerConfig"]): Generate {
  return async (model, message, signal) => {
    const timeout = AbortSignal.timeout(60_000);
    const result = await generateText({
      model: getLanguageModel(model, config),
      ...message,
      maxOutputTokens: 1024,
      maxRetries: 0,
      abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    return {
      text: result.text,
      inputTokens: result.totalUsage.inputTokens,
      outputTokens: result.totalUsage.outputTokens,
    };
  };
}

class FormatError extends Error {}
function parse<T>(schema: ZodType<T>, text: string) {
  try {
    return schema.parse(
      JSON.parse(
        text
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, ""),
      ),
    );
  } catch {
    throw new FormatError("The response did not match the required JSON schema.");
  }
}

function describeError(error: unknown, locale: Locale) {
  const zh = locale === "zh";
  if (error instanceof FormatError) return zh ? "返回的 JSON 不符合指定格式。" : error.message;
  if (error instanceof Error && error.name === "TimeoutError")
    return zh ? "模型请求超时。" : "The model request timed out.";
  // Never persist an SDK exception, request body, headers or endpoint.
  const code =
    error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) : NaN;
  return Number.isInteger(code) && code >= 400 && code < 600
    ? "The model request failed (HTTP " + code + ")."
    : zh
      ? "模型请求失败，请检查网络、访问权限和服务配置。"
      : "The model request failed. Check your connection, model access and provider settings.";
}

const sum = (items: (number | null)[]) =>
  items.some((x) => x === null) ? null : items.reduce<number>((total, x) => total + (x ?? 0), 0);

function usageTotals(usage: Completion[], price?: { input: number; output: number }) {
  const tokens = sum(usage.flatMap((u) => [u.inputTokens ?? null, u.outputTokens ?? null]));
  const costUsd =
    !price || tokens == null
      ? null
      : usage.reduce(
          (s, u) =>
            s +
            ((u.inputTokens ?? 0) * price.input + (u.outputTokens ?? 0) * price.output) / 1_000_000,
          0,
        );
  return { tokens, costUsd };
}

export async function executeTrial(
  task: EvalCase,
  arm: Arm,
  config: ValidRun,
  trialId: string,
  generate: Generate,
  signal?: AbortSignal,
): Promise<Trial> {
  const { locale } = config;
  const sim = config.providerConfig.provider === "lab_sim";
  const fast = arm.model === "specagent/lab-sim-fast";
  const history: History = [];
  const turns: Trace[] = [];
  let error: string | undefined;
  const price = config.prices?.[arm.model];
  for (const [index, user] of task.turns.entries()) {
    signal?.throwIfAborted();
    const start = performance.now();
    const usage: Completion[] = [];
    async function ask<T>(message: Message, schema: ZodType<T>) {
      const response = await generate(arm.model, message, signal);
      usage.push(response);
      return parse(schema, response.text);
    }
    let query: Query = { category: "", maxPrice: 0, tags: [] };
    let candidates: Trace["candidates"] = [];
    let choice: Trace["choice"];
    try {
      query = sim
        ? simulateQuery(user.prompt, turns.at(-1)?.query, locale)
        : await ask(plannerMessage(history, user.prompt, locale), querySchema);
      candidates = searchCatalog(query, arm.strategy);
      choice = sim
        ? simulateChoice(query, candidates, fast, locale)
        : await ask(decisionMessage(history, user.prompt, query, candidates, locale), choiceSchema);
    } catch (failure) {
      signal?.throwIfAborted();
      error = describeError(failure, locale);
      choice = { action: "no_match", sku: null, explanation: "" };
      turns.push({
        turn: index + 1,
        prompt: user.prompt,
        target: user.target,
        query,
        candidates,
        choice,
        grade: {
          pass: false,
          issues: [failure instanceof FormatError ? "invalid_output" : "runtime"],
          expectedSkus: eligibleSkus(user.target),
          reason: error,
        },
        latencyMs: Math.round(performance.now() - start),
        // Invalid JSON is still a billed completion. A transport failure may
        // include unreported usage, so never price it as a free retry.
        ...(failure instanceof FormatError
          ? usageTotals(usage, price)
          : { tokens: null, costUsd: null }),
      });
      break;
    }
    const estimated = Math.ceil(
      JSON.stringify({ history, query, candidates, choice, prompt: user.prompt }).length / 3,
    );
    const latencyMs = sim
      ? Math.round(120 + estimated * (fast ? 0.8 : 1.25))
      : Math.round(performance.now() - start);
    const { tokens, costUsd } = sim
      ? { tokens: estimated, costUsd: null }
      : usageTotals(usage, price);
    const grade = gradeTurn({
      locale,
      target: user.target,
      previous: task.turns[index - 1]?.target,
      query,
      candidates,
      choice,
    });
    turns.push({
      turn: index + 1,
      prompt: user.prompt,
      target: user.target,
      query,
      candidates,
      choice,
      grade,
      latencyMs,
      tokens,
      costUsd,
    });
    history.push({ prompt: user.prompt, choice });
  }

  const trial: Trial = {
    id: trialId,
    caseId: task.id,
    armId: arm.id,
    plannedTurns: task.turns.length,
    turns,
    error,
    pass: turns.length === task.turns.length && turns.every((t) => t.grade.pass),
    latencyMs: turns.reduce((s, t) => s + t.latencyMs, 0),
    tokens: sum(turns.map((t) => t.tokens)),
    costUsd: sum(turns.map((t) => t.costUsd)),
    judge: null,
  };
  if (config.judgeModel && !error) {
    try {
      if (sim) trial.judge = simulateReview(turns, locale);
      else {
        const review = await generate(config.judgeModel, judgeMessage(turns, locale), signal);
        const { tokens, costUsd } = usageTotals([review], config.prices?.[config.judgeModel]);
        if (tokens != null) trial.judgeTokens = tokens;
        if (costUsd != null) trial.judgeCostUsd = costUsd;
        trial.judge = parse(judgeSchema, review.text);
      }
    } catch (failure) {
      signal?.throwIfAborted();
      trial.judgeError = describeError(failure, locale);
    }
  }
  return trial;
}
