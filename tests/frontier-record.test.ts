import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CollectionBudget, measureCurrent } from "../scripts/measure-current";
import { arms, policyVersion } from "../src/lib/suite/current";
import {
  readChallenge,
  readCheckpoint,
  readCurrent,
  readFrontier,
  type FrontierFile,
} from "../src/lib/suite/current-record";
import { getFrontier } from "../src/lib/suite/frontier";
import { datasetFingerprint, messagesFor } from "../src/lib/suite/protocol";

async function fixture(locale: "en" | "zh"): Promise<FrontierFile> {
  const probes = getFrontier(locale);
  return {
    datasetVersion: "frontier-32-v1",
    protocolVersion: "bundle-low-v1",
    datasetHash: await datasetFingerprint(probes, locale),
    locale,
    policyVersion,
    maxTokens: 1536,
    reasoning: "low",
    createdAt: "2026-12-19T10:00:00.000Z",
    runs: arms.map(({ id, models }) => ({
      id,
      models: [...models],
      rows: probes.map((probe) => {
        const answer = probe.validSkus[0] ?? "NONE";
        const routed = probe.history.length >= 5 || answer === "NONE";
        const calls = (routed ? models : models.slice(0, 1)).map((model) => ({
          model,
          answer,
          ms: 10,
          inputTokens: 100,
          outputTokens: probe.variant === "main" ? 20 : 600,
          finish: "stop" as const,
        }));
        return { id: probe.id, ms: 30, calls };
      }),
    })),
  };
}

test("frontier grades and meters all 128 decisions including 32 edited requests", async () => {
  for (const locale of ["en", "zh"] as const) {
    const file = await fixture(locale);
    file.runs.reverse().forEach((run) => run.rows.reverse());
    const results = await readFrontier(file, locale);
    assert.deepEqual(
      results.map((r) => r.live.id),
      arms.map((arm) => arm.id),
    );
    for (const { pairs } of results) {
      assert.equal(pairs.length, 128);
      assert.equal(pairs.filter(({ probe }) => probe.variant === "main").length, 96);
      assert.ok(pairs.every((pair) => pair.large.pass));
    }
    const luna = (96 * 0.02 + 32 * 0.31) / 128;
    assert.equal(results[0].live.cost, luna);
    const team = results[4];
    const escalated = team.pairs.filter(
      ({ probe }) => probe.history.length >= 5 || !probe.validSkus.length,
    ).length;
    assert.equal(team.live.calls, (128 + escalated) / 128);
    assert.equal(team.live.escalation, escalated / 128);
    const terra = (0.2 * (escalated - 32) + 3.1 * 32) / 128;
    assert.ok(Math.abs(team.live.cost - (luna + terra)) < 1e-9);
  }
});

test("only frontier accepts 1536 tokens and length-limited answers fail even if correct", async () => {
  const file = await fixture("en");
  const probes = new Map(getFrontier("en").map((p) => [p.id, p]));
  const { id: arm, rows } = file.runs[0];
  const row = rows[0];
  Object.assign(row.calls[0], { outputTokens: 1536, finish: "length" });
  assert.deepEqual(readCheckpoint({ arm, row }, probes, 1536), { arm, row });
  assert.throws(() => readCheckpoint({ arm, row }, probes));
  const [single] = await readFrontier(file, "en");
  assert.equal(single.live.truncated, 1);
  assert.equal(single.pairs[0].large.pass, false);
  await assert.rejects(readCurrent(file, "en"));
  await assert.rejects(readChallenge(file, "en"));
  await assert.rejects(readFrontier(file, "zh"), /language/);
  await assert.rejects(readFrontier({ ...file, datasetHash: "0".repeat(64) }, "en"), /fingerprint/);
  for (const change of [
    { maxTokens: 512 },
    { protocolVersion: "checkout-low-v1" },
    { datasetVersion: "challenge-30-v1" },
  ])
    await assert.rejects(readFrontier({ ...file, ...change }, "en"));
  row.calls[0].outputTokens++;
  assert.throws(() => readCheckpoint({ arm, row }, probes, 1536));
  await assert.rejects(readFrontier(file, "en"));
});

test("frontier retries fetch and body timeouts, retaining both reservations across resume", async (t) => {
  const cwd = process.cwd();
  const temp = await mkdtemp(join(tmpdir(), "specagent-frontier-"));
  t.after(async () => {
    process.chdir(cwd);
    await rm(temp, { recursive: true, force: true });
  });
  process.chdir(temp);
  const root = join(".specagent-lab", "frontier");
  await mkdir(root, { recursive: true });
  for (const locale of ["zh", "en"] as const) {
    const { runs, ...header } = await fixture(locale);
    if (locale === "zh") runs[0].rows.shift();
    const lines = runs.flatMap((run) =>
      run.rows.map((row) => JSON.stringify({ arm: run.id, row })),
    );
    await writeFile(
      join(root, locale + ".jsonl"),
      [JSON.stringify(header), ...lines, ""].join("\n"),
    );
  }
  const probe = getFrontier("zh")[0];
  let attempts = 0;
  let reserved = 0;
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.max_completion_tokens, 1536);
    assert.equal(body.reasoning_effort, "low");
    assert.deepEqual(body.messages, messagesFor(probe, "zh"));
    const timeout = new DOMException("Simulated timeout", "TimeoutError");
    if (++attempts <= 2) {
      reserved += ((Buffer.byteLength(String(init.body)) + 128) * 0.1 + 1536 * 0.5) / 1e6;
      if (attempts === 1) throw timeout;
      return {
        ok: true,
        json: async () => {
          throw timeout;
        },
      };
    }
    return Response.json({
      model: arms[0].models[0],
      choices: [{ message: { content: probe.validSkus[0] ?? "NONE" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 1536 },
    });
  });
  const budget = new CollectionBudget("frontier");
  assert.equal(budget.limit, 18.5);
  await measureCurrent("", budget);
  await measureCurrent("", budget);
  assert.equal(attempts, 3);
  assert.ok(Math.abs(budget.estimate - budget.saved - reserved) < 1e-9);
  assert.throws(() => budget.reserve(18.5 - budget.saved), /Budget guard/);
  assert.deepEqual(await readdir(".specagent-lab"), ["frontier"]);
  for (const locale of ["zh", "en"] as const) {
    const raw = JSON.parse(await readFile(join(root, "frontier-" + locale + ".json"), "utf8"));
    const results = await readFrontier(raw, locale);
    assert.ok(results[0].pairs.every((pair) => pair.large.pass));
  }
});
