import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hash } from "../hidden/plan";
import { batch } from "../hidden/para";
import { freshOrders, seed as priorSeed } from "../adaptive/panel";
import { prices } from "../adaptive/router";
import { arms, reminders, retryInput } from "./router";

export const version = "hybrid-120-v1";
export const directory = join(".specagent-lab", version);
export const log = join(directory, "responses.jsonl"),
  timings = join(directory, "timings.jsonl");
const file = "public/benchmark/hybrid-tasks.json";
export function panel(create = false) {
  const seed = 28122026;
  const tasks = freshOrders(seed, "H", [priorSeed]).map((t) =>
    t.level === "L3" ? { ...t, retryInput: retryInput(t.input, t.lang) } : t,
  );
  const settings = {
    ...batch,
    arms,
    prices,
    priceDate: "2026-12-20",
    gate: "l3-pair-audit-v1",
    reminders,
    calibration: "route-120-v1",
    primary: ["GLM-5.2", "direct-compact", "adaptive-compact"],
  };
  const frozen = { version, seed, settings, tasks };
  const p = { ...frozen, datasetHash: hash(frozen) };
  if (create) writeFileSync(file, JSON.stringify(p) + "\n");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), p, "Hybrid manifest mismatch");
  return p;
}
