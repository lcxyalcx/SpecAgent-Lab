import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { arms, prices, type CurrentModel } from "../../src/lib/suite/current";
import { generate, messages, type Task } from "./tasks";
import { verify } from "./verify";
export const root = join(".specagent-lab", "hidden-v1");
export const journal = join(root, "journal.jsonl");
export const protocol = {
  name: "hidden-100-v1",
  arms,
  prices,
  reasoning: "low",
  cap: 1536,
  concurrency: 24,
  limit: 13.5,
  repeats: 3,
  gate: "feasible-one-swap-v1",
  score: "final-exact-pass",
  bootstrap: "stratified-task-20000-bonferroni-9",
};
export const hash = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export type Plan = {
  createdAt: string;
  protocol: typeof protocol;
  tasks: Task[];
  datasetHash: string;
};
export function plan(create = false) {
  const file = join(root, "plan.json");
  if (create) {
    mkdirSync(root, { recursive: true });
    if (existsSync(file) || existsSync(journal)) throw Error("Existing release");
    const tasks = generate();
    const base = { createdAt: new Date().toISOString(), protocol, tasks };
    verify(tasks);
    const datasetHash = fingerprint(base);
    writeFileSync(file, JSON.stringify({ ...base, datasetHash }) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  }
  const data = JSON.parse(readFileSync(file, "utf8")) as Plan;
  if (hash(data.protocol) !== hash(protocol) || fingerprint(data) !== data.datasetHash)
    throw Error("Plan mismatch");
  verify(data.tasks);
  return data;
}
function fingerprint(p: Omit<Plan, "datasetHash">) {
  return hash([p.createdAt, p.protocol, p.tasks, p.tasks.map(messages)]);
}
export type Result = {
  model: CurrentModel;
  answer: string;
  input: number;
  output: number;
  ms: number;
  finish: "stop" | "length" | "content_filter";
  request: string;
};
export type Event =
  | { key: string; attempt: number; model: CurrentModel; reserve: number; started: string }
  | { key: string; attempt: number; result: Result }
  | { key: string; attempt: number; status: number };
export const cost = (model: CurrentModel, input: number, output: number) =>
  (prices[model].input * input + prices[model].output * output) / 1e6;
export const keyFor = (r: number, t: Pick<Task, "id">, arm: string, stage: number) =>
  [r, t.id, arm, stage].join("/");
export function ledger(datasetHash: string, file = journal) {
  const completed = new Map<string, Result>();
  const pending = new Map<number, Extract<Event, { reserve: number }>>();
  let startedThirdWave = false;
  let attempts = 0,
    used = 0,
    reserved = 0;
  function apply(e: Event) {
    if ("reserve" in e) {
      if (++attempts !== e.attempt || completed.has(e.key) || !(e.reserve > 0))
        throw Error("Invalid reservation");
      if (e.key.startsWith("3/")) startedThirdWave = true;
      pending.set(attempts, e);
      reserved += e.reserve;
    } else {
      const req = pending.get(e.attempt);
      if (!req || e.key !== req.key) throw Error("Unmatched response");
      pending.delete(e.attempt);
      if ("result" in e) {
        const c = e.result;
        if (c.model !== req.model || completed.has(e.key)) throw Error("Mismatched response");
        const charge = cost(c.model, c.input, c.output);
        if (!(charge > 0 && charge <= req.reserve)) throw Error("Token allowance exceeded");
        used += charge;
        completed.set(e.key, c);
        reserved -= req.reserve;
      } else if (e.status >= 400 && e.status < 500 && e.status !== 408) reserved -= req.reserve;
    }
  }
  if (existsSync(file)) {
    const [header, ...rows] = readFileSync(file, "utf8").trimEnd().split("\n");
    if (JSON.parse(header).datasetHash !== datasetHash) throw Error("Wrong journal");
    for (const row of rows) apply(JSON.parse(row));
  }
  return {
    completed,
    apply,
    // Once a third-wave request exists, the pre-wave budget decision was made.
    // A restart still checks the absolute limit before each new reservation.
    get runThirdWave() {
      return startedThirdWave || used * 1.53 + reserved <= protocol.limit;
    },
    get attempts() {
      return attempts;
    },
    get used() {
      return used;
    },
    get reserved() {
      return reserved;
    },
  };
}
