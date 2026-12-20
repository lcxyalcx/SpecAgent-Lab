import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { credential } from "../openai-credential";
import { acceptDraft, messages } from "./tasks";
import { plan, root, protocol, hash, type Result } from "./plan";
import { extraArms, type ExtraModel } from "./roster";

export const log = join(root, "paratera-panel.jsonl");
export type ExtraResult = Omit<Result, "model"> & { model: ExtraModel };
const schema = z.object({
  id: z.string().min(1),
  model: z.string(),
  choices: z.tuple([
    z.object({
      message: z.object({ content: z.string().nullable() }),
      finish_reason: z.enum(["stop", "length", "content_filter"]),
    }),
  ]),
  usage: z.object({
    prompt_tokens: z.number().int().positive(),
    completion_tokens: z.number().int().nonnegative(),
  }),
});
export const batch = {
  provider: "paratera",
  arms: extraArms,
  repeats: 3,
  max_tokens: protocol.cap,
  options: {
    thinking: { type: "disabled" },
    enable_thinking: false,
    chat_template_kwargs: { enable_thinking: false },
  },
  concurrency: 40,
};
export function readLog(datasetHash: string, log = join(root, "paratera-panel.jsonl")) {
  const [header, ...rows] = readFileSync(log, "utf8").trimEnd().split("\n");
  const meta = JSON.parse(header);
  if (meta.datasetHash !== datasetHash || meta.batch !== hash(batch)) throw Error("Stale manifest");
  const completed = new Map<string, ExtraResult>();
  const unique = new Set<string>();
  let retries = 0;
  for (const row of rows) {
    const { key, result, status } = JSON.parse(row) as {
      key: string;
      result?: ExtraResult;
      status?: number;
    };
    if (status !== undefined) {
      retries++;
      continue;
    }
    if (!result || !result.request || completed.has(key) || unique.has(result.request))
      throw Error("Duplicate result");
    unique.add(result.request);
    completed.set(key, result);
  }
  return { completed, retries, createdAt: meta.createdAt as string };
}
export async function collect() {
  const { tasks, datasetHash } = plan();
  return collectPanel({
    tasks,
    datasetHash,
    log,
    arms: extraArms,
    prompt: messages,
    keep: (t, a) => acceptDraft(t.order, a),
  });
}
type ChatInput = { role: string; content: string }[];
type Policy = {
  start: (
    input: ChatInput,
    id: string,
  ) => {
    model: ExtraModel;
    input: ChatInput;
    next: (draft: ExtraResult) => ExtraModel | { model: ExtraModel; input: ChatInput } | undefined;
    inspectFallback?: (response: ExtraResult) => void;
    checked?: boolean;
  };
  timing: (key: string, ms: number, checkMs: number) => void;
};
export async function collectPanel<T extends { id: string }>({
  tasks,
  datasetHash,
  log,
  arms,
  prompt,
  keep,
  policy,
}: {
  tasks: T[];
  datasetHash: string;
  log: string;
  arms: typeof extraArms;
  prompt: (t: T) => { role: string; content: string }[];
  keep: (t: T, a: string) => boolean;
  policy?: Policy;
}) {
  const keyFor = (r: number, t: T, arm: string, stage: number) => [r, t.id, arm, stage].join("/");
  const lock = log + ".lock";
  writeFileSync(lock, String(process.pid), { flag: "wx" });
  process.once("exit", () => unlinkSync(lock));
  if (!existsSync(log))
    writeFileSync(
      log,
      JSON.stringify({ datasetHash, batch: hash(batch), createdAt: new Date().toISOString() }) +
        "\n",
      { flag: "wx", mode: 0o600 },
    );
  const state = readLog(datasetHash, log);
  const output = (row: unknown) => appendFileSync(log, JSON.stringify(row) + "\n");
  const status = () =>
    console.log(
      new Date().toISOString(),
      state.completed.size,
      "calls",
      state.retries,
      "interrupted",
    );
  status();
  const secret = await credential("PARATERA_API_KEY");
  let stop = false;
  const call = async (model: ExtraModel, input: ChatInput, key: string): Promise<ExtraResult> => {
    const prior = state.completed.get(key);
    if (prior) {
      if (prior.model !== model) throw Error("checkpoint");
      return prior;
    }
    const payload = JSON.stringify({
      model,
      messages: input,
      max_tokens: batch.max_tokens,
      ...batch.options,
    });
    const started = performance.now();
    for (let retry = 0; retry < 7 && !stop; retry++) {
      let res: Response | undefined, raw: unknown;
      try {
        res = await fetch("https://llmapi.paratera.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + secret },
          body: payload,
          redirect: "error",
          signal: AbortSignal.timeout(155000),
        });
        raw = await res.json();
      } catch {
        res = undefined;
      }
      if (res?.ok) {
        const record = schema.safeParse(raw);
        if (!record.success || record.data.model !== model) {
          const name = record.success
            ? record.data.model.replace(/[^a-z0-9._-]/gi, "").slice(0, 50)
            : record.error.issues.map((x) => x.path.join(".")).join(",");
          console.log("Response mismatch", model, name);
          throw Error("response");
        }
        const { id, choices, usage } = record.data;
        const finish = choices[0].finish_reason;
        const result: ExtraResult = {
          model,
          finish,
          answer: finish === "content_filter" ? "" : (choices[0].message.content ?? ""),
          ms: Math.ceil(performance.now() - started),
          input: usage.prompt_tokens,
          output: usage.completion_tokens,
          request: hash([model, id]),
        };
        output({ key, result });
        state.completed.set(key, result);
        if (state.completed.size % 200 === 0) status();
        return result;
      }
      const code = res?.status ?? 0;
      output({ key, status: code });
      state.retries++;
      if (state.retries < 15 || retry > 1) console.log("Interrupted", code, model);
      if ([401, 402, 403, 404].includes(code) || state.retries > 450) throw Error("service");
      await wait(
        Math.min(
          45000,
          Math.max(1400 * 2 ** retry, Number(res?.headers.get("retry-after")) * 1000 || 0),
        ),
      );
    }
    throw Error("retry");
  };
  for (let r = 1; r <= batch.repeats; r++) {
    let cursor = 0;
    await Promise.all(
      Array.from({ length: batch.concurrency }, async () => {
        while (!stop && cursor < tasks.length * arms.length) {
          const i = cursor++,
            n = Math.floor(i / arms.length);
          const t = tasks[(n + 37 * (r - 1)) % tasks.length];
          const arm = arms[(i + n + r) % arms.length];
          try {
            const key = keyFor(r, t, arm.id, 0);
            const input = prompt(t);
            if (policy) {
              const start = performance.now();
              const decision = policy.start(input, arm.id);
              const prep = performance.now() - start;
              const draft = await call(decision.model, decision.input, key);
              const checkStart = performance.now();
              const next = decision.next(draft);
              let elapsed = performance.now() - checkStart;
              if (next) {
                const retry =
                  typeof next === "string" ? { model: next, input: decision.input } : next;
                const second = await call(retry.model, retry.input, keyFor(r, t, arm.id, 1));
                if (decision.inspectFallback) {
                  const secondStart = performance.now();
                  decision.inspectFallback(second);
                  elapsed += performance.now() - secondStart;
                }
              }
              policy.timing(key, prep + elapsed, decision.checked ? elapsed : 0);
            } else {
              const draft = await call(arm.models[0], input, key);
              if (arm.models.length === 2 && (draft.finish !== "stop" || !keep(t, draft.answer)))
                await call(arm.models[1], input, keyFor(r, t, arm.id, 1));
            }
          } catch {
            if (!stop) console.log("Paused at", arm.id);
            stop = true;
          }
        }
      }),
    );
    status();
    if (stop) throw Error("paused");
    console.log("Wave", r, "complete");
  }
}
