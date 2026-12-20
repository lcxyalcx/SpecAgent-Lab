import { readFileSync } from "node:fs";
import type { Task } from "./tasks";
import type { scorePanel } from "./score";
import type { Observation } from "../../src/lib/suite/hidden-analysis";
import { vendorGrid } from "../hidden/roster";

// Compare only the four common singles. The two banks have different tasks;
// this describes their response patterns, not a paired change in model skill.
export function audit(tasks: Task[], { items }: ReturnType<typeof scorePanel>["detail"]) {
  const [draftA, largeA] = vendorGrid[0][0].split("+");
  const [draftB, largeB] = vendorGrid[1][1].split("+");
  const models = [draftA, draftB, largeA, largeB];
  const previous = JSON.parse(readFileSync("public/benchmark/hidden-observations.json", "utf8"))
    .decisions as Observation[];
  const counts = new Map<string, Record<string, number>>();
  const slots = new Set<string>();
  for (const { task, arm, repeat, pass } of previous) {
    if (!models.includes(arm)) continue;
    const key = [task, arm, repeat].join("/");
    if (slots.has(key) || ![1, 2, 3].includes(repeat) || typeof pass !== "boolean")
      throw Error("Invalid Frontier comparison");
    slots.add(key);
    const r = counts.get(task) ?? {};
    r[arm] = (r[arm] ?? 0) + Number(pass);
    counts.set(task, r);
  }
  if (counts.size !== 100 || slots.size !== 1200) throw Error("Incomplete Frontier reference");
  const summarize = (rows: Record<string, number>[]) => {
    const votes = rows.map((r) => models.map((m) => r[m] >= 2));
    return {
      tasks: rows.length,
      mixed: votes.filter((v) => v.some(Boolean) && !v.every(Boolean)).length,
      firstModels: votes.filter(([a, b]) => a !== b).length,
      secondModels: votes.filter(([, , a, b]) => a !== b).length,
      allMiss: votes.filter((v) => !v.some(Boolean)).length,
      allPass: votes.filter((v) => v.every(Boolean)).length,
    };
  };
  const grades = ["all", "L1", "L2", "L3"];
  return Object.fromEntries([
    ["Frontier 100", summarize([...counts.values()])],
    ...grades.map((level) => [
      level,
      summarize(
        tasks.filter((t) => level === "all" || t.level === level).map((t) => items[t.id].hits),
      ),
    ]),
  ]);
}
