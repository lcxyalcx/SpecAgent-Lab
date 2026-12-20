import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { collectPanel } from "../hidden/para";
import { parateraModels, type ExtraModel } from "../hidden/roster";
import { directory, panel, log, timings } from "./panel";
import { check, route, arms } from "./router";

export function model(name: string): ExtraModel {
  const m = parateraModels.find((x) => x === name);
  if (!m) throw Error("Unknown model");
  return m;
}
export function readTimes() {
  const times = new Map<string, number>();
  if (existsSync(timings)) {
    for (const line of readFileSync(timings, "utf8").trimEnd().split("\n")) {
      const { key, ms } = JSON.parse(line);
      if (times.has(key) || typeof ms !== "number" || !Number.isFinite(ms) || ms < 0)
        throw Error("Invalid timing");
      times.set(key, ms);
    }
  }
  return times;
}
export async function start() {
  const p = panel();
  mkdirSync(directory, { recursive: true });
  if (!existsSync(log) && existsSync(timings)) throw Error("Stale timings");
  const recorded = readTimes();
  await collectPanel({
    tasks: p.tasks.map(({ id, input }) => ({ id, input })),
    datasetHash: p.datasetHash,
    log,
    arms: arms.map((a) => ({ ...a, models: a.models.map(model) })),
    prompt: (t) => t.input,
    keep: () => {
      throw Error("Explicit dispatch required");
    },
    policy: {
      start(input, id) {
        const arm = arms.find((a) => a.id === id)!;
        const result = route(input, arm);
        return {
          model: model(result.first),
          input: result.input,
          next(draft) {
            const { next } = check(result.t, arm, { ...draft, answer: draft.answer.trim() });
            return next ? model(next) : undefined;
          },
        };
      },
      timing(key, ms) {
        if (recorded.has(key)) return;
        appendFileSync(timings, JSON.stringify({ key, ms }) + "\n");
        recorded.set(key, ms);
      },
    },
  });
}
