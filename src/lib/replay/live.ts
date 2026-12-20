import { translate, type Locale } from "@/lib/locale";
import { labelFor, prices } from "@/lib/suite/current";
import {
  readChallenge,
  readCurrent,
  readFrontier,
  type CurrentFile,
} from "@/lib/suite/current-record";
import type { Observation, Probe } from "@/lib/suite/types";
import { rankingHref } from "./links";
import type { Choice, Replay, ReplayQuery, ReplaySide } from "./types";

const readers = { core: readCurrent, challenge: readChallenge, frontier: readFrontier };
type Source = keyof typeof readers;
type Row = CurrentFile["runs"][number]["rows"][number];
type Decision = { first: Observation; result: Observation; row: Row };
type Question = Pick<
  Probe,
  "id" | "title" | "turn" | "taskId" | "prompt" | "history" | "variant" | "validSkus"
>;

async function load(run: Source, lang: Locale) {
  const data =
    run === "core"
      ? lang === "zh"
        ? await import("../../../public/benchmark/current-zh.json")
        : await import("../../../public/benchmark/current-en.json")
      : run === "challenge"
        ? lang === "zh"
          ? await import("../../../public/benchmark/challenge-zh.json")
          : await import("../../../public/benchmark/challenge-en.json")
        : lang === "zh"
          ? await import("../../../public/benchmark/frontier-zh.json")
          : await import("../../../public/benchmark/frontier-en.json");
  // Use the same identity, dataset, routing and grading checks as the ranking.
  const graded = await readers[run](data.default, lang);
  const { runs } = data.default as Pick<CurrentFile, "runs">;
  const models = graded.map(({ live, pairs }) => {
    const recorded = runs.find((r) => r.id === live.id)!;
    const rows = new Map(recorded.rows.map((r) => [r.id, r]));
    const byProbe = new Map(
      pairs.map(({ probe, small, large }) => [
        probe.id,
        { first: small, result: large, row: rows.get(probe.id)! },
      ]),
    );
    return { live, byProbe };
  });
  const main = new Map<string, Question[]>();
  const contrasts = new Map<string, Question[]>();
  for (const { probe } of graded[0].pairs) {
    // Contrast is a separate intervention at the final checkpoint. It must not
    // replace T10, contribute an eleventh turn or enter Core main-turn totals.
    const { id, title, turn, taskId, prompt, history, variant, validSkus } = probe;
    const question = { id, title, turn, taskId, prompt, history, variant, validSkus };
    if (variant === "contrast") contrasts.set(id, [question]);
    else {
      if (!main.has(taskId)) main.set(taskId, []);
      main.get(taskId)!.push(question);
    }
  }
  return { models, tasks: new Map([...main, ...contrasts]) };
}

// Three immutable releases × two languages. Reuse their verified indexes
// across task changes without retaining the full generated product catalogs.
const loaded = new Map<string, ReturnType<typeof load>>();

function issueLabel(issue: string, t: ReturnType<typeof translate>) {
  const labels: Record<string, string> = {
    illegal_format: t("Invalid format", "格式不符"),
    unknown_sku: t("Unknown SKU", "目录外 SKU"),
    over_budget: t("Over budget", "超过预算"),
    missing_tag: t("Missing requirement", "缺少必要条件"),
    false_accept: t("No valid match", "无解时误荐"),
    false_refusal: t("Missed a valid match", "有解时拒答"),
    stale_constraint: t("Matches the previous checkpoint", "符合上个检查点的条件"),
    truncated: t("Truncated", "输出截断"),
    insufficient_stock: t("Insufficient stock", "库存不足"),
    late_delivery: t("Late delivery", "超出交付期限"),
    missing_alternative: t("Neither alternative met", "备选条件均不满足"),
    excluded_tag: t("Excluded tag", "命中排除条件"),
    suboptimal_choice: t("Better option available", "有更优选择"),
    over_capacity: t("Over capacity", "载荷超限"),
    too_many_stores: t("Too many stores", "店铺数量超限"),
    required_store: t("Required store missing", "缺少指定店铺"),
    excluded_store: t("Excluded store", "含已排除店铺"),
    incompatible_pair: t("Incompatible options", "选项不兼容"),
  };
  return labels[issue] ?? issue;
}

function decision(
  { row, result, first }: Decision,
  probe: Question,
  team: boolean,
  t: ReturnType<typeof translate>,
): ReplaySide {
  const calls = row.calls.map((c, i) => {
    const price = prices[c.model];
    return {
      model: labelFor(c.model),
      role: !team
        ? t("Direct", "单模型直答")
        : i === 0
          ? t("First answer", "首答")
          : t("Fallback", "兜底"),
      ms: c.ms,
      cost: (c.inputTokens * price.input + c.outputTokens * price.output) / 1_000_000,
      tokens: c.inputTokens + c.outputTokens,
      answer: c.answer,
      pass: i === 0 ? first.pass : result.pass,
      fallback: i === 1,
    };
  });
  const retry = calls[1];
  return {
    answer: result.answer,
    pass: result.pass,
    route: !team
      ? t("Direct", "直接回答")
      : retry
        ? t("Fallback", "大模型兜底")
        : t("First answer", "采纳首答"),
    reason: !retry
      ? undefined
      : probe.history.length >= 5
        ? t("From turn 6, the second model always answers.", "从第 6 轮起固定由第二个模型重答。")
        : calls[0].answer.trim() === "NONE"
          ? t("The first answer was NONE.", "首答为 NONE。")
          : t("The first answer was outside the catalog.", "首答不在候选目录内。"),
    // Wall time includes the original request, local routing and any retry.
    ms: row.ms,
    cost: calls.reduce((n, c) => n + c.cost, 0),
    tokens: calls.reduce((n, c) => n + c.tokens, 0),
    fallback: !!retry,
    fallbackMs: retry?.ms ?? 0,
    fallbackCost: retry?.cost ?? 0,
    calls,
    warnings: result.issues.map((issue) => issueLabel(issue, t)),
  };
}

export async function liveReplay(query: ReplayQuery, locale: Locale): Promise<Replay | null> {
  const { run, lang = locale } = query;
  if (run !== "core" && run !== "challenge" && run !== "frontier") return null;
  if (lang !== "en" && lang !== "zh") return null;
  if (query.anchor !== undefined || query.level !== undefined || query.repeat !== undefined)
    return null;
  const t = translate(locale);
  const key = run + "-" + lang;
  if (!loaded.has(key)) loaded.set(key, load(run, lang));
  const { models, tasks } = await loaded.get(key)!;
  const singles = models.filter((r) => r.live.kind === "single");
  const teams = models.filter((r) => r.live.kind === "team");
  const team =
    query.team !== undefined
      ? teams.find((r) => r.live.id === query.team)
      : (teams.find((r) => r.live.models[1] === query.single) ??
        teams.find((r) => r.live.models[1] === "gpt-6.2-sol"));
  if (!team) return null;
  const single = singles.find((r) => r.live.id === (query.single ?? team.live.models[1]));
  if (!single) return null;
  // Prefer a disagreement with a fallback. Explicit topic and arm choices
  // always take precedence, including when every answer agrees.
  const title = (probe: Question) =>
    probe.title + (probe.variant === "contrast" ? t(" · Contrast", " · 对照题") : "");
  const choices = Array.from(tasks, ([id, [probe]]) => ({
    id,
    label: probe.taskId.split("-").at(-1) + " · " + title(probe),
  }));
  const eligible =
    query.task === undefined
      ? [...tasks.values()].filter((group) => group[0].variant === "main").flat()
      : tasks.get(query.task);
  if (!eligible?.length) return null;
  const different = (p: Question) =>
    single.byProbe.get(p.id)!.result.pass !== team.byProbe.get(p.id)!.result.pass;
  const retried = (p: Question) => team.byProbe.get(p.id)!.row.calls.length === 2;
  const focus =
    eligible.find((p) => different(p) && retried(p)) ??
    eligible.find(different) ??
    eligible.find(retried) ??
    eligible[0];
  const task = query.task ?? focus.taskId;
  const group = tasks.get(task)!;
  const contrast = focus.variant === "contrast";
  const choice = ({ live }: { live: Choice }) => ({
    id: live.id,
    label: live.label,
  });
  return {
    query: { run, task, single: single.live.id, team: team.live.id, lang },
    title: title(focus),
    singles: singles.map(choice),
    teams: teams.map(choice),
    tasks: choices,
    languages: ["zh", "en"],
    unit: "usd",
    focus: focus.turn,
    note:
      (contrast
        ? t("Separate contrast to turn 10. ", "第 10 轮的独立对照题。")
        : run === "core"
          ? ""
          : t("Only recorded checkpoints are shown. ", "只展示有实测记录的检查点。")) +
      t("Costs use leaderboard rates.", "费用按榜单单价估算。"),
    backHref: rankingHref({ run, lang }, false),
    turns: group.map((probe) => ({
      turn: probe.turn,
      label: contrast ? t("Contrast", "对照题") : undefined,
      prompt: probe.prompt,
      history: probe.history,
      gold: probe.validSkus.join(" / ") || "NONE",
      single: decision(single.byProbe.get(probe.id)!, probe, false, t),
      team: decision(team.byProbe.get(probe.id)!, probe, true, t),
    })),
  };
}
