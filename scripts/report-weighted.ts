import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { percentile } from "../src/lib/paired-stats";
import { prices } from "../src/lib/suite/current";
import {
  readChallenge,
  readCurrent,
  type ChallengeFile,
  type CurrentFile,
} from "../src/lib/suite/current-record";
import {
  applyWeights,
  buildCurrentLeaderboard,
  rankRows,
  weightedScore,
  weights,
  type ScoreWeights,
  type WeightPreset,
} from "../src/lib/suite/leaderboard";
import type { Pair } from "../src/lib/suite/types";

const resamples = 2000;
const presets: WeightPreset[] = ["core", "standard", "challenge"];

function tasks(pairs: Pair[]) {
  const groups = new Map<string, Pair[]>();
  for (const pair of pairs) {
    const id = pair.probe.taskId;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(pair);
  }
  return [...groups.keys()].sort().map((key) => groups.get(key)!);
}

function outcomes(core: Pair[], challenge: Pair[]) {
  const main = core.filter((r) => r.probe.variant === "main");
  const early = challenge.filter((r) => r.probe.turn !== 10);
  const correct = (r: Pair) => r.large.pass;
  const advancedTasks = tasks(challenge).map((group) => ({
    advanced: group.filter((r) => r.probe.turn !== 10 && correct(r)).length,
    paired: Number(group.filter((r) => r.probe.turn === 10).every(correct)),
  }));
  return {
    coreTasks: tasks(main).map((group) => group.filter(correct).length),
    advancedTasks,
    core: main.map(correct),
    advanced: early.map(correct),
    paired: advancedTasks.map((r) => Boolean(r.paired)),
    challenge: challenge.map(correct),
  };
}
type Outcomes = ReturnType<typeof outcomes>;

/** Resample each corpus independently. Within a corpus draw the same whole tasks for
 * both systems. The three advanced turns and the final pair always travel together. */
export function weightedInterval(
  a: Pick<Outcomes, "coreTasks" | "advancedTasks">,
  b: Pick<Outcomes, "coreTasks" | "advancedTasks">,
  w: ScoreWeights,
) {
  const nextIndex = (seed: number) => () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * 30);
  };
  const core = nextIndex(0x18c64);
  const advanced = nextIndex(0x6f248);
  const samples = Array.from({ length: resamples }, () => {
    let base = 0;
    let turns = 0;
    let pairs = 0;
    for (let draw = 0; draw < 30; draw++) {
      const i = core();
      const j = advanced();
      base += a.coreTasks[i] - b.coreTasks[i];
      turns += a.advancedTasks[j].advanced - b.advancedTasks[j].advanced;
      pairs += a.advancedTasks[j].paired - b.advancedTasks[j].paired;
    }
    return weightedScore(w, { overall: base / 300, advanced: turns / 90, paired: pairs / 30 });
  }).sort((x, y) => x - y);
  return [percentile(samples, 0.025), percentile(samples, 0.975)];
}

function discriminating(runs: Outcomes[]) {
  const count = (key: "core" | "advanced" | "paired" | "challenge") => {
    const values = runs[0][key];
    const split = values.filter((pass, i) => runs.some((run) => run[key][i] !== pass)).length;
    return { split, total: values.length };
  };
  return {
    coreMain: count("core"),
    advancedTurns: count("advanced"),
    jointOutcomes: count("paired"),
    allChallengeDecisions: count("challenge"),
  };
}

export async function weightedReport(
  core: CurrentFile,
  challenge: ChallengeFile,
  locale: "en" | "zh",
) {
  const rows = await buildCurrentLeaderboard(core, locale, challenge);
  const base = await readCurrent(core, locale);
  const extra = await readChallenge(challenge, locale);
  const byId = new Map(
    base.map((run) => {
      const other = extra.find((r) => r.live.id === run.live.id)!;
      return [run.live.id, outcomes(run.pairs, other.pairs)];
    }),
  );
  const cohort = (kind: "single" | "team") => {
    const members = rows.filter((r) => r.live?.kind === kind);
    const rankings = presets.map((preset) => {
      const w = weights[preset];
      const ranked = rankRows(
        applyWeights(members, preset),
        preset === "core" ? "overall" : "score",
      );
      const results = ranked.map((r) => ({
        rank: r.rank,
        id: r.model,
        points: r.score ?? r.overall * 100,
        corePasses: Math.round(r.overall * 300),
        advancedPasses: Math.round(r.weighted!.advanced * 90),
        jointPasses: Math.round(r.weighted!.paired * 30),
        meanMs: r.latency,
        p95Ms: r.p95,
        usdPerThousand: r.live!.cost,
        meanCalls: r.live!.calls,
        escalation: r.live!.escalation,
        truncatedFinals: r.live!.truncated,
      }));
      const compare = (id: string, reference: string) => {
        const a = byId.get(id)!;
        const b = byId.get(reference)!;
        const difference = (key: "core" | "advanced" | "paired") =>
          (a[key].filter(Boolean).length - b[key].filter(Boolean).length) / a[key].length;
        return {
          id,
          reference,
          deltaPoints: weightedScore(w, {
            overall: difference("core"),
            advanced: difference("advanced"),
            paired: difference("paired"),
          }),
          paired95Points: weightedInterval(a, b, w),
        };
      };
      const comparisons = results.flatMap((a, i) =>
        results.slice(i + 1).map((b) => compare(a.id, b.id)),
      );
      return {
        preset,
        weights: w,
        decisions: preset === "core" ? 300 : preset === "challenge" ? 150 : 450,
        distinctScores: new Set(results.map((r) => r.points)).size,
        rangePoints: Math.max(...comparisons.map((c) => c.deltaPoints)),
        meanPairGapPoints:
          comparisons.reduce((sum, r) => sum + r.deltaPoints, 0) / comparisons.length,
        results,
        comparisons,
        versusSecondModel:
          kind === "team" ? ranked.map((r) => compare(r.model, r.live!.models[1])) : undefined,
      };
    });
    return {
      discriminating: discriminating(members.map((r) => byId.get(r.model)!)),
      rankings,
    };
  };
  const turns = challenge.runs.flatMap((r) => r.rows);
  const calls = turns.flatMap((r) => r.calls);
  return {
    locale,
    coreCreatedAt: core.createdAt,
    challengeCreatedAt: challenge.createdAt,
    challengeCollection: {
      decisions: turns.length,
      calls: calls.length,
      truncatedCalls: calls.filter((c) => c.finish === "length").length,
      truncatedFinals: turns.filter((r) => r.calls.at(-1)!.finish === "length").length,
      estimatedUSD: calls.reduce(
        (sum, c) =>
          sum +
          (prices[c.model].input * c.inputTokens + prices[c.model].output * c.outputTokens) / 1e6,
        0,
      ),
    },
    resamples,
    singles: cohort("single"),
    teams: cohort("team"),
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      directory: { type: "string", default: "public/benchmark" },
      "challenge-directory": { type: "string" },
      locale: { type: "string", default: "both" },
    },
  });
  if (!["en", "zh", "both"].includes(values.locale)) throw new Error("Expected en, zh or both");
  const output = [];
  for (const locale of ["zh", "en"] as const) {
    if (values.locale !== "both" && values.locale !== locale) continue;
    const directory = values["challenge-directory"] ?? values.directory;
    const core = JSON.parse(
      await readFile(join(values.directory, `current-${locale}.json`), "utf8"),
    );
    const challenge = JSON.parse(
      await readFile(join(directory, `challenge-${locale}.json`), "utf8"),
    );
    output.push(await weightedReport(core, challenge, locale));
  }
  console.log(JSON.stringify(output, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
