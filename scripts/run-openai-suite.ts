import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import { getProbes } from "../src/lib/suite/dataset";
import {
  datasetFingerprint,
  datasetVersion,
  protocolVersion,
  decoding,
  messagesFor,
  type Reading,
} from "../src/lib/suite/protocol";
import { readRun, type RunFile } from "../src/lib/suite/record";
import type { Probe, SuiteRun } from "../src/lib/suite/types";

const models = { small: "gpt-5.4-nano-2026-03-17", large: "gpt-5.4-mini-2026-03-17" } as const;
const limits = { small: { input: 0.2, output: 1.25 }, large: { input: 0.75, output: 4.5 } };
type Side = keyof typeof models;
type Language = SuiteRun["locale"];
const response = z.object({
  model: z.string(),
  choices: z.tuple([z.object({ message: z.object({ content: z.string() }) })]),
  usage: z.object({
    prompt_tokens: z.number().int().positive(),
    completion_tokens: z.number().int().nonnegative(),
  }),
});

async function credential() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim();
  if (!process.stdin.isTTY) throw new Error("Set OPENAI_API_KEY for this process.");
  process.stdin.setRawMode(true);
  process.stdin.setEncoding("utf8");
  console.log("API key (hidden, press Enter):");
  return new Promise<string>((resolve, reject) => {
    let value = "";
    const input = (chunk: string) => {
      for (const c of chunk) {
        if (c === "\r" || c === "\n" || c === "\u0003") {
          process.stdin.off("data", input);
          process.stdin.pause();
          process.stdin.setRawMode(false);
          if (c === "\u0003" || !value.trim()) reject(new Error("Cancelled"));
          else resolve(value.trim());
          return;
        }
        if (c === "\b" || c === "\u007f") value = value.slice(0, -1);
        else value += c;
      }
    };
    process.stdin.on("data", input);
  });
}

let attempts = 0,
  estimate = 0,
  reserved = 0;
let active = true;
async function call(key: string, locale: Language, probe: Probe, side: Side): Promise<Reading> {
  const messages = messagesFor(probe, locale);
  const body = JSON.stringify({
    model: models[side],
    messages,
    temperature: decoding.temperature,
    seed: decoding.seed,
    max_completion_tokens: decoding.max_tokens,
    reasoning_effort: "none",
    store: false,
  });
  // Conservative byte-based reservation for every attempt, including transport failures.
  const allowance =
    ((Buffer.byteLength(body) + 128) * limits[side].input +
      decoding.max_tokens * limits[side].output) /
    1e6;
  for (let attempt = 0; attempt < 4 && active; attempt++) {
    if (reserved + allowance > 3 || attempts >= 1500)
      throw new Error("Local request budget exhausted.");
    attempts++;
    reserved += allowance;
    const started = performance.now();
    let res: Response;
    try {
      res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(45000),
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
        body,
      });
    } catch {
      if (attempt < 3) {
        await pause(1000 * 2 ** attempt);
        continue;
      }
      throw new Error("Transport error accessing the official endpoint.");
    }
    if (!res.ok) {
      const failure = await res
        .json()
        .then((r) => r.error)
        .catch(() => null);
      const code = failure?.code;
      const quota = code === "insufficient_quota";
      if (!quota && (res.status === 429 || res.status >= 500) && attempt < 3) {
        await pause(
          Math.min(
            30000,
            Math.max(2000 * 2 ** attempt, Number(res.headers.get("retry-after")) * 1000 || 0),
          ),
        );
        continue;
      }
      const diagnostic = [failure?.code, failure?.param]
        .filter((x) => typeof x === "string" && /^[a-z_]{1,45}$/.test(x))
        .join(" ");
      throw new Error("HTTP " + res.status + " for " + models[side] + " " + diagnostic);
    }
    const raw = await res.json();
    const ms = performance.now() - started;
    const parsed = response.safeParse(raw);
    if (!parsed.success || parsed.data.model !== models[side])
      throw new Error("Model or usage did not match protocol.");
    const { choices, usage } = parsed.data;
    estimate +=
      (usage.prompt_tokens * limits[side].input + usage.completion_tokens * limits[side].output) /
      1e6;
    return {
      answer: choices[0].message.content,
      inputTokens: usage.prompt_tokens,
      outputTokens: usage.completion_tokens,
      ms: Math.round(ms * 1000) / 1000,
    };
  }
  throw new Error("Collection interrupted.");
}

async function run() {
  const { values } = parseArgs({
    options: {
      output: { type: "string", default: ".specagent-lab/openai" },
      locale: { type: "string", default: "both" },
      resume: { type: "boolean" },
    },
  });
  if (!["zh", "en", "both"].includes(values.locale)) throw new Error("Invalid locale.");
  const key = await credential();
  await mkdir(values.output, { recursive: true });
  for (const locale of ["zh", "en"] as const) {
    if (values.locale !== "both" && values.locale !== locale) continue;
    const all = getProbes(locale);
    const datasetHash = await datasetFingerprint(all, locale);
    const file: RunFile = {
      datasetHash,
      locale,
      protocolVersion,
      datasetVersion,
      models,
      createdAt: new Date().toISOString(),
      records: [],
    };
    const path = join(values.output, "openai-" + locale + ".json");
    if (values.resume) {
      const raw = await readFile(path, "utf8").catch((e: NodeJS.ErrnoException) => {
        if (e.code !== "ENOENT") throw e;
      });
      if (raw) {
        const prior: RunFile = JSON.parse(raw);
        const checked = await readRun(prior);
        if (
          checked.datasetHash !== datasetHash ||
          checked.models.small !== models.small ||
          checked.models.large !== models.large ||
          prior.records.some((r, i) => r.id !== all[i].id || r.large.runtime || r.small.runtime)
        )
          throw new Error("Incompatible checkpoint");
        file.records = prior.records;
        file.createdAt = prior.createdAt;
      }
    }
    async function pair(index: number) {
      const probe = all[index];
      const first: Side = index % 2 ? "large" : "small";
      const second: Side = index % 2 ? "small" : "large";
      const a = await call(key, locale, probe, first);
      const b = await call(key, locale, probe, second);
      return { id: probe.id, small: index % 2 ? b : a, large: index % 2 ? a : b };
    }
    // Validate both snapshots at concurrency one before scaling to four independent pairs.
    while (file.records.length < all.length) {
      const start = file.records.length;
      const count = Math.min(start ? 4 : 1, all.length - start);
      const group = await Promise.all(Array.from({ length: count }, (_, i) => pair(start + i)));
      file.records.push(...group);
      await writeFile(path, JSON.stringify(file, null, 2) + "\n");
      if (!start || Math.floor(file.records.length / 40) > Math.floor(start / 40))
        console.log(locale, file.records.length, "pairs, estimated USD", estimate.toFixed(4));
    }
    const result = await readRun(file);
    console.log(
      locale,
      "complete",
      result.id,
      "attempts",
      attempts,
      "estimated USD",
      estimate.toFixed(5),
    );
  }
}
run().catch((err: unknown) => {
  active = false;
  const message = err instanceof Error ? err.message : "Unexpected error";
  console.error(
    message.startsWith("HTTP ") ||
      message.startsWith("Transport ") ||
      message.startsWith("Model or") ||
      message.startsWith("Local request")
      ? message
      : "Check arguments or checkpoint format.",
  );
  process.exitCode = 1;
});
