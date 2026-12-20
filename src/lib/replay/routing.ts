import { translate, type Locale } from "@/lib/locale";
import { prices as openAIPrices, labelFor, type CurrentModel } from "@/lib/suite/current";
import { inputLabel } from "@/lib/suite/input-mode";
import { combined as frontierArms } from "../../../scripts/hidden/roster";
import { rankingHref, sourceNames } from "./links";
import type { Replay, ReplayQuery, ReplaySide } from "./types";

type Source = "hybrid" | "adaptive" | "graded" | "hidden";
type Translate = ReturnType<typeof translate>;
type Arm = {
  id: string;
  name: string;
  models: readonly string[];
  kind?: string;
  compact?: boolean;
};
type Task = {
  id: string;
  lang: string;
  level?: string;
  change?: string;
  messages?: { role: string; content: string }[];
  answer?: string;
};
type Call = {
  model: string;
  input: number;
  output: number;
  ms: number;
  finish: string;
  answer?: string | null;
};
type Decision = {
  task: string;
  arm: string;
  repeat: number;
  calls: Call[];
  localMs?: number;
  checkMs?: number;
  pass?: boolean;
};
type Dataset = {
  datasetHash: string;
  settings: {
    arms: Arm[];
    repeats: number;
    prices?: Record<string, { input: number; output: number }>;
  };
  tasks: Task[];
};

const defaults = {
  hybrid: "hybrid",
  adaptive: "adaptive",
  graded: "Qwen3.8-Flash+Qwen3.8-Max",
  hidden: "luna+gpt-6.3-astra",
};

// Index each immutable release separately. H001 in Hybrid and H001 in
// Frontier 100 are unrelated, and a repetition is never a conversation turn.
function index(panel: Dataset, log: { datasetHash: string; decisions: Decision[] }) {
  if (panel.datasetHash !== log.datasetHash) throw Error("Replay dataset mismatch");
  const byId = new Map<string, Decision>();
  const key = (task: string, arm: string, repeat: number) => [task, arm, repeat].join("/");
  for (const d of log.decisions) {
    const id = key(d.task, d.arm, d.repeat);
    if (byId.has(id)) throw Error("Duplicate replay decision");
    byId.set(id, d);
  }
  return {
    ...panel.settings,
    tasks: panel.tasks,
    get: (task: string, arm: string, repeat: number) => byId.get(key(task, arm, repeat)),
  };
}
type Panel = ReturnType<typeof index>;
const loaded = new Map<Source, Promise<Panel>>();

async function load(run: Source) {
  switch (run) {
    case "graded":
    case "adaptive":
    case "hybrid": {
      const [original, expanded, log] =
        run === "hybrid"
          ? [
              (await import("../../../public/benchmark/hybrid-tasks.json")).default,
              (await import("../../../public/benchmark/hybrid-expanded.json")).default,
              (await import("../../../public/benchmark/hybrid-expanded-observations.json")).default,
            ]
          : run === "adaptive"
            ? [
                (await import("../../../public/benchmark/adaptive-tasks.json")).default,
                (await import("../../../public/benchmark/adaptive-expanded.json")).default,
                (await import("../../../public/benchmark/adaptive-expanded-observations.json"))
                  .default,
              ]
            : [
                (await import("../../../public/benchmark/graded-tasks.json")).default,
                (await import("../../../public/benchmark/graded-expanded.json")).default,
                (await import("../../../public/benchmark/graded-expanded-observations.json"))
                  .default,
              ];
      if (
        expanded.datasetHash !== original.datasetHash ||
        expanded.repeats !== original.settings.repeats ||
        expanded.decisions !== log.decisions.length
      )
        throw Error("Expanded replay protocol mismatch");
      return index(
        {
          datasetHash: original.datasetHash,
          tasks: original.tasks,
          settings: {
            arms: "roster" in expanded ? expanded.roster : expanded.reports.all.all.rows,
            prices: "prices" in expanded ? expanded.prices : openAIPrices,
            repeats: expanded.repeats,
          },
        },
        log,
      );
    }
    case "hidden": {
      // Use the redacted public release only, with no access to the hidden generator or keys.
      const log = (await import("../../../public/benchmark/hidden-observations.json")).default;
      const tasks = new Map<string, Task>();
      for (const { task: id, lang } of log.decisions) tasks.set(id, { id, lang });
      return index(
        {
          datasetHash: log.datasetHash,
          settings: { arms: frontierArms, repeats: log.repeats, prices: openAIPrices },
          tasks: [...tasks.values()],
        },
        log,
      );
    }
  }
}

function armLabel(a: Arm, t: Translate, routing: boolean) {
  const mode = t(a.compact ? " · Compact" : "", routing ? " · " + inputLabel(!!a.compact) : "");
  // A policy may choose any of these models first. Only fixed pairs use an arrow.
  const members =
    " · " +
    a.models
      .map((m) => (Object.hasOwn(openAIPrices, m) ? labelFor(m as CurrentModel) : m))
      .join(" / ");
  if (a.id.startsWith("luna+gpt-") && a.kind === "v1")
    return a.name + t(" · Feasibility", " · 约束检查");
  switch (a.kind) {
    case "hybrid":
      if (a.id === "luna-hybrid") return a.name.replace(" · Hybrid", t(" · Hybrid", " · 混合路由"));
      return t("Hybrid · L3 check", "混合路由 · L3 复核") + members;
    case "mixed":
      return t("Mixed · No check", "混合路由 · 不复核") + members;
    case "v1":
      return t("V1 · ", "约束检查 · ") + a.name;
    case "v2":
      return t("Adaptive", "自适应") + mode + members;
    case "direct":
      return t("Level only", "按难度") + mode + members;
    case "single":
      return a.id.startsWith("gpt-")
        ? labelFor(a.models[0] as CurrentModel) + mode
        : a.models[0] + mode;
    default:
      return a.name;
  }
}

function taskLabel(task: Task, t: Translate) {
  const changes: Record<string, string> = {
    capacity: t("Capacity", "容量变更"),
    priority: t("Priority", "优先级变更"),
    budget: t("Budget", "预算变更"),
    banned: t("Store", "店铺限制"),
    days: t("Delivery", "到货时限"),
  };
  return [task.id, task.level, changes[task.change ?? ""]].filter(Boolean).join(" · ");
}

function matches(task: Task, c: Call) {
  return c.finish === "stop" && c.answer === task.answer;
}
function passed(task: Task, d: Decision) {
  if (!task.messages) return d.pass ?? null;
  const final = d.calls.at(-1)!;
  return matches(task, final);
}

function routeFor(task: Task, arm: Arm, d: Decision, t: Translate) {
  const team = arm.models.length > 1;
  const [first, retry] = d.calls;
  const mixed = arm.kind === "mixed" || arm.kind === "hybrid";
  const compact = arm.compact || (mixed && task.level === "L2");
  const input = t(
    compact ? "Compact input" : "Full input",
    "根据" + inputLabel(!!compact) + "作答",
  );
  if (!team) return { route: t("Direct", "直接回答"), reason: task.messages ? input : undefined };
  const audit = arm.kind === "hybrid" && task.level === "L3";
  const checked =
    audit || (arm.kind === "v2" && first.model === arm.models[0]) || arm.kind === "v1" || !arm.kind;
  if (!checked)
    return {
      route:
        arm.id === "luna-hybrid" ? t("Luna answers", "Luna 直接回答") : t("By level", "按难度分配"),
      reason: task.level + " · " + input,
    };
  const route = retry ? t("Fallback", "触发兜底") : t("First answer", "采纳首答");
  if (retry && first.finish !== "stop" && task.messages)
    return { route, reason: input + " · " + t("Incomplete first answer", "首答未正常结束") };
  if (retry && first.answer === "NONE" && task.messages && !audit) {
    return { route, reason: input + " · " + t("First answer was NONE", "首答判定无解（NONE）") };
  }
  const check = audit
    ? t("Nine-pair draft check", "最优组合复核")
    : arm.kind === "v2"
      ? t("Capacity and ranking check", "容量和排序检查")
      : arm.kind === "v1"
        ? t("Feasibility check", "约束检查")
        : t("Draft check", "首答检查");
  const result = retry ? t(" failed", "未通过") : t(" passed", "通过");
  return {
    route,
    reason: (task.messages ? input + " · " : "") + t(check + result, result + check),
  };
}

function side(panel: Panel, task: Task, arm: Arm, d: Decision, t: Translate): ReplaySide {
  const team = arm.models.length > 1;
  const calls = d.calls.map((c, i) => {
    const price = panel.prices?.[c.model];
    return {
      model: panel.arms.find((a) => a.id === c.model)?.name ?? c.model,
      role: !team
        ? t("Direct", "单模型直答")
        : i === 0
          ? t("First answer", "首答")
          : t("Fallback", "兜底"),
      ms: c.ms,
      cost: price ? (c.input * price.input + c.output * price.output) / 1_000_000 : null,
      tokens: c.input + c.output,
      answer: task.messages ? (c.answer ?? null) : null,
      pass: task.messages ? matches(task, c) : null,
      fallback: i > 0,
    };
  });
  const retry = calls[1];
  const priced = calls.every((c) => c.cost !== null);
  const warnings = d.calls.flatMap((c, i) => {
    const role = calls[i].role;
    if (c.finish === "length") return [role + t(" truncated", "已截断")];
    if (c.finish !== "stop") return [role + t(" incomplete", "未正常结束")];
    if (task.messages && !c.answer) return [role + t(" in an invalid format", "格式不符")];
    return [];
  });
  return {
    answer: calls.at(-1)!.answer,
    pass: passed(task, d),
    ...routeFor(task, arm, d, t),
    // checkMs is part of localMs. The second call is also already in the total.
    ms: calls.reduce((sum, c) => sum + c.ms, d.localMs ?? 0),
    checkMs: d.checkMs ?? null,
    cost: priced ? calls.reduce((sum, c) => sum + c.cost!, 0) : null,
    tokens: calls.reduce((sum, c) => sum + c.tokens, 0),
    fallback: !!retry,
    fallbackMs: retry?.ms ?? 0,
    fallbackCost: priced ? (retry?.cost ?? 0) : null,
    calls,
    warnings,
  };
}

export async function routingReplay(query: ReplayQuery, locale: Locale): Promise<Replay | null> {
  const { run } = query;
  if (run !== "hybrid" && run !== "adaptive" && run !== "graded" && run !== "hidden") return null;
  if (query.anchor !== undefined) return null;
  if (!loaded.has(run)) loaded.set(run, load(run));
  const panel = await loaded.get(run)!;
  const t = translate(locale);
  const singles = panel.arms.filter((a) => a.models.length === 1);
  const teams = panel.arms.filter((a) => a.models.length > 1);
  // When opening an individual model from a fixed-pair board, prefer a team
  // that actually uses it. Explicit selections always take precedence.
  const matching =
    (run === "hybrid" || run === "adaptive") && query.single?.startsWith("gpt-")
      ? (teams.find(
          (a) =>
            a.id === "gpt-adaptive" + (query.single!.endsWith("-compact") ? "-compact" : "") &&
            a.models.includes(query.single!.replace(/-compact$/, "")),
        ) ??
        teams.find((a) => a.id === "luna-hybrid" && a.models.includes(query.single!)) ??
        teams.find((a) => a.models.includes(query.single!)) ??
        teams.find((a) => a.id === "luna-hybrid"))
      : (run === "hidden" || run === "graded") && query.single
        ? teams.find((a) => a.models.includes(query.single!))
        : undefined;
  const team = teams.find((a) => a.id === (query.team ?? matching?.id ?? defaults[run]));
  if (!team) return null;
  const baseline = team.kind === "v2" ? team.models[1] : team.models.at(-1);
  const single = singles.find(
    (a) => a.id === (query.single ?? (team.compact ? baseline + "-compact" : baseline)),
  );
  if (!single) return null;

  const lang = query.lang ?? panel.tasks.find((task) => task.id === query.task)?.lang ?? locale;
  if (lang !== "en" && lang !== "zh") return null;
  const tasks = panel.tasks.filter(
    (q) => q.lang === lang && (query.level === undefined || q.level === query.level),
  );
  const repeats = Array.from({ length: panel.repeats }, (_, i) => i + 1);
  // Prefer examples with a fallback and a disagreement, independent of which arm won.
  let best:
    { task: Task; repeat: number; left: Decision; right: Decision; priority: number } | undefined;
  for (const task of tasks) {
    if (query.task !== undefined && task.id !== query.task) continue;
    for (const repeat of repeats) {
      if (query.repeat !== undefined && query.repeat !== repeat) continue;
      const left = panel.get(task.id, single.id, repeat);
      const right = panel.get(task.id, team.id, repeat);
      if (!left || !right) continue;
      const priority =
        Number(right.calls.length > 1) * 2 + Number(passed(task, left) !== passed(task, right));
      if (!best || priority > best.priority) best = { task, repeat, left, right, priority };
    }
  }
  if (!best) return null;
  const { task, repeat, left, right } = best;
  const singleSide = side(panel, task, single, left, t);
  const teamSide = side(panel, task, team, right, t);
  const choice = (a: Arm) => ({
    id: a.id,
    label: armLabel(a, t, run === "adaptive" || run === "hybrid"),
  });
  const messages = task.messages;
  const openAI = run !== "hidden" && [single, team].some((a) => a.models[0].startsWith("gpt-"));
  const mixedProviders = openAI && [single, team].some((a) => !a.models[0].startsWith("gpt-"));
  const turn = messages ? messages.filter((m) => m.role === "user").length : 10;
  return {
    query: {
      run,
      task: task.id,
      single: single.id,
      team: team.id,
      lang,
      repeat,
      level: query.level,
    },
    title: sourceNames[run] + " · " + taskLabel(task, t),
    backHref: rankingHref(
      { run, lang, level: query.level },
      query.team !== undefined && query.single === undefined,
    ),
    singles: singles.map(choice),
    teams: teams.map(choice),
    tasks: tasks.map((q) => ({ id: q.id, label: taskLabel(q, t) })),
    languages: ["zh", "en"],
    repeats,
    unit: singleSide.cost !== null || teamSide.cost !== null ? "usd" : "none",
    note: openAI
      ? t(
          "Final request only. Public tasks, three independent trials. ",
          "每道公开题独立作答三次，只评最后的选择。",
        ) +
        (mixedProviders
          ? t(
              "OpenAI and Paratera used different endpoints and batches.",
              "OpenAI 与并行科技的接口和实测批次不同。",
            )
          : t("OpenAI API · Low reasoning effort.", "OpenAI 官方接口，低推理强度。"))
      : messages
        ? t(
            "Only the final request is scored. Repeats are independent.",
            "每题独立作答三次，只评最后的选择。",
          )
        : t(
            "Only turn 10 is scored. Repeats are independent. Prompts and answers are private.",
            "各次作答相互独立，只评第 10 轮。题面和回答不公开。",
          ),
    turns: [
      {
        turn,
        prompt: messages?.at(-1)?.content ?? null,
        history: messages?.slice(0, -1).map((m) => m.content),
        gold: task.answer ?? null,
        single: singleSide,
        team: teamSide,
      },
    ],
  };
}
