import { join } from "node:path";
import { hash } from "../hidden/plan";
import { batch } from "../hidden/para";
import { extraArms, parateraModels } from "../hidden/roster";
import { generate, prompt, keep } from "./tasks";

export const directory = join(".specagent-lab", "graded-v1");
export const version = "graded-120-v1";
const models = parateraModels.slice(0, 4);
export const arms = extraArms.filter((a) => a.models.every((m) => models.includes(m)));
export function panel(pilot = false) {
  const pool = generate(pilot ? 901 : undefined);
  const tasks = pilot
    ? ["L1", "L2", "L3"].flatMap((level) =>
        ["zh", "en"].flatMap((lang) =>
          pool
            .filter((t) => t.level === level && t.lang === lang && t.answer !== "NONE")
            .slice(0, 4),
        ),
      )
    : pool;
  const selected = pilot ? arms.filter((a) => a.models.length === 1) : arms;
  const datasetHash = hash({
    version,
    pilot,
    tasks,
    requests: tasks.map(prompt),
    settings: { ...batch, arms: selected },
    gate: "feasible-v1",
  });
  return {
    tasks,
    datasetHash,
    arms: selected,
    prompt,
    keep,
    log: join(directory, pilot ? "transcript.jsonl" : "results.jsonl"),
  };
}
