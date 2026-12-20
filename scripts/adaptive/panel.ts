import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hash } from "../hidden/plan";
import { batch } from "../hidden/para";
import { generate, messages, prompt } from "../graded/tasks";
import { parseRequest, verify } from "../graded/verify";
import { verifyCompact } from "./verify-compact";
import { arms, prices, compactInput } from "./router";

export const version = "route-120-v1";
export const seed = 24122026;
export const directory = join(".specagent-lab", version);
export const log = join(directory, "responses.jsonl");
export const timings = join(directory, "timings.jsonl");
const file = "public/benchmark/adaptive-tasks.json";
export function freshOrders(sampleSeed: number, prefix: string, excluded: number[]) {
  const tasks = generate(sampleSeed).map((t, i) => ({
    ...t,
    id: prefix + String(i + 1).padStart(3, "0"),
  }));
  verify(tasks);
  const prior = new Set(
    [1201220, 719, 810, 901, ...excluded].flatMap((s) => generate(s).map((t) => hash(t.items))),
  );
  const requests = tasks.map((t) => {
    assert(!prior.has(hash(t.items)), "Catalog overlaps calibration data");
    const input = prompt(t);
    const compact = compactInput(parseRequest(input));
    return { ...t, messages: messages(t), input, compactInput: compact };
  });
  verifyCompact(requests);
  return requests;
}
export function manifest() {
  const requests = freshOrders(seed, "R", []);
  const settings = {
    ...batch,
    arms,
    prices,
    priceDate: "2026-12-20",
    gate: "l1-capacity-dominance-v2",
    calibration: "graded-120-v1",
  };
  const frozen = { version, seed, settings, tasks: requests };
  return { ...frozen, datasetHash: hash(frozen) };
}
export function panel(create = false) {
  const p = manifest();
  if (create) writeFileSync(file, JSON.stringify(p) + "\n");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), p, "Frozen manifest mismatch");
  return p;
}
