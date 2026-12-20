import { readFileSync, writeFileSync } from "node:fs";
import { deepStrictEqual } from "node:assert";
import { panel, version } from "./panel";
import { verify } from "./verify";
import { seed, messages } from "./tasks";
import { batch } from "../hidden/para";

export const taskFile = "public/benchmark/graded-tasks.json";
export function manifest(p = panel()) {
  verify(p.tasks);
  return {
    version,
    seed,
    datasetHash: p.datasetHash,
    settings: { ...batch, arms: p.arms, gate: "feasible-v1" },
    tasks: p.tasks.map((t) => ({ ...t, messages: messages(t), input: p.prompt(t) })),
  };
}
export function checkedPanel() {
  const p = panel();
  deepStrictEqual(
    JSON.parse(readFileSync(taskFile, "utf8")),
    manifest(p),
    "Graded 120 does not match the frozen tasks, roster or protocol",
  );
  return p;
}
export function exportTasks() {
  const doc = manifest();
  writeFileSync(taskFile, JSON.stringify(doc) + "\n");
  console.log(doc.version, doc.tasks.length, doc.datasetHash);
}
