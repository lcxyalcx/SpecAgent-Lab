import { hash } from "../hidden/plan";
import { labelFor, models, prices, type CurrentModel } from "../../src/lib/suite/current";
import type { RouteArm } from "../../src/lib/suite/adaptive-types";
import { parseRequest } from "../graded/verify";
import { compactInput, check } from "../adaptive/router";
import { audit, reminders } from "./router";

const [luna, terra, sol, astra] = models;
const single = (model: CurrentModel): RouteArm => ({
  id: model,
  kind: "single",
  name: labelFor(model),
  models: [model],
  compact: false,
});
const pair = (large: CurrentModel): RouteArm => ({
  id: "luna+" + large,
  kind: "v1",
  name: labelFor(luna) + " → " + labelFor(large),
  models: [luna, large],
  compact: false,
});

// Run a full 3-repeat panel before spending any residual budget on Astra.
// There are no shared drafts, including when two policies send the same input.
export const arms: RouteArm[] = [
  single(luna),
  single(terra),
  single(sol),
  pair(terra),
  pair(sol),
  { ...pair(sol), id: "luna-hybrid", kind: "hybrid", name: pair(sol).name + " · Hybrid" },
  single(astra),
  pair(astra),
];
export const protocol = {
  version: "hybrid-openai-v1",
  datasetHash: "d1c969d9dba690fe5954526631d42c5504db839319493541d854355143a67841",
  arms,
  prices,
  priceDate: "2026-12-20",
  reminders,
  reasoning: "low",
  cap: 1536,
  repeats: 3,
  concurrency: 24,
  limit: 4.5,
  gate: "v1-feasible-or-l3-pair-audit-v1",
  waves: [6, 1, 1],
};
export const protocolHash = hash(protocol);
export type Suite = "graded" | "adaptive" | "hybrid";
const standard = arms.filter((a) => a.kind !== "hybrid");
const routing: RouteArm[] = [
  ...standard,
  ...[terra, sol].map((m) => ({
    ...single(m),
    id: m + "-compact",
    name: labelFor(m) + " · Compact",
    compact: true,
  })),
  ...[false, true].flatMap((compact): RouteArm[] => {
    const suffix = compact ? "-compact" : "",
      label = compact ? " · Compact" : "";
    return [
      {
        id: "gpt-direct" + suffix,
        kind: "direct",
        name: "GPT · Level only" + label,
        models: [terra, sol],
        compact,
      },
      {
        id: "gpt-adaptive" + suffix,
        kind: "v2",
        name: "GPT · Adaptive" + label,
        models: [luna, terra, sol],
        compact,
      },
    ];
  }),
];
export function extension(run: Suite) {
  if (run === "hybrid") return { ...protocol, protocolHash };
  const graded = run === "graded";
  const roster = graded ? standard : routing;
  const settings = {
    version: run + "-openai-v1",
    datasetHash: graded
      ? "394f8ea41a40f14af104a5fc86f3b9405d3df1a603d6080c54a7527dfc618be2"
      : "47422372d63bd1c49a3400c58a0f21132b57a48759e3be1a3574e391e3eef880",
    arms: roster,
    prices,
    priceDate: protocol.priceDate,
    reasoning: protocol.reasoning,
    cap: protocol.cap,
    repeats: 3,
    concurrency: 24,
    limit: graded ? 6 : 9,
    gate: graded ? "feasible-v1" : "l1-capacity-dominance-v2",
    waves: [roster.length],
  };
  return { ...settings, protocolHash: hash(settings) };
}
type Parsed = ReturnType<typeof parseRequest>;
type Choice = { model: string; answer: string | null; finish: string };
export function wire(input: { role: string; content: string }[], arm: RouteArm) {
  const t = parseRequest(input);
  const capacity = arm.kind === "v2" && t.level === "L1" && t.change === "capacity";
  const first =
    arm.kind === "direct" || arm.kind === "v2"
      ? t.level === "L3"
        ? sol
        : capacity
          ? luna
          : terra
      : (arm.models[0] as CurrentModel);
  return {
    t,
    first,
    input: arm.compact || (arm.kind === "hybrid" && t.level === "L2") ? compactInput(t) : input,
  };
}
export function retry(t: Parsed, arm: RouteArm, first: Choice): CurrentModel | undefined {
  if (arm.kind === "v1") return check(t, arm, first).next as CurrentModel | undefined;
  if (arm.kind === "v2")
    return check(t, arm, first, [luna, terra]).next as CurrentModel | undefined;
  if (arm.kind === "hybrid" && t.level === "L3" && audit(t, first) !== "pass") return sol;
}
