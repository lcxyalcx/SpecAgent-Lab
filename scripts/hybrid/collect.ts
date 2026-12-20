import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { collectPanel } from "../hidden/para";
import { model } from "../adaptive/collect";
import { air } from "../adaptive/router";
import { directory, panel, log, timings } from "./panel";
import { check, route, arms, audit, retryInput } from "./router";

export function readTimings() {
  const recorded = new Map<string, { localMs: number; checkMs: number }>();
  if (existsSync(timings)) {
    for (const line of readFileSync(timings, "utf8").trimEnd().split("\n")) {
      const { key, localMs, checkMs } = JSON.parse(line);
      if (
        recorded.has(key) ||
        !Number.isFinite(localMs) ||
        !Number.isFinite(checkMs) ||
        checkMs < 0 ||
        localMs < checkMs
      )
        throw Error("Invalid timing");
      recorded.set(key, { localMs, checkMs });
    }
  }
  return recorded;
}

export async function start() {
  const p = panel();
  mkdirSync(directory, { recursive: true });
  if (!existsSync(log) && existsSync(timings)) throw Error("Stale timings");
  const recorded = readTimings();
  await collectPanel({
    tasks: p.tasks.map(({ id, input }) => ({ id, input })),
    datasetHash: p.datasetHash,
    log,
    arms: arms.map((a) => ({ ...a, models: a.models.map(model) })),
    prompt: (t) => t.input,
    keep: () => {
      throw Error("Missing dispatch");
    },
    policy: {
      start(input, id) {
        const arm = arms.find((a) => a.id === id)!;
        const { t, first, input: wire } = route(input, arm);
        const gate = arm.kind === "hybrid" && t.level === "L3";
        return {
          model: model(first),
          input: wire,
          checked: gate || (arm.kind === "v2" && first === air),
          next(draft) {
            const { next } = check(t, arm, { ...draft, answer: draft.answer.trim() });
            if (!next) return;
            return gate ? { model: model(next), input: retryInput(wire, t.lang) } : model(next);
          },
          inspectFallback: gate
            ? (response) => {
                audit(t, { ...response, answer: response.answer.trim() });
              }
            : undefined,
        };
      },
      timing(key, localMs, checkMs) {
        if (recorded.has(key)) return;
        const sample = { localMs, checkMs };
        appendFileSync(timings, JSON.stringify({ key, ...sample }) + "\n");
        recorded.set(key, sample);
      },
    },
  });
}
