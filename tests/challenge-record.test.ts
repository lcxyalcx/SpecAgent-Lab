import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { CollectionBudget, measureCurrent } from "../scripts/measure-current";
import { getChallenges } from "../src/lib/suite/challenge";
import { arms, cap, policyVersion } from "../src/lib/suite/current";
import {
  challengeHeader,
  currentHeader,
  readChallenge,
  readCurrent,
  type ChallengeFile,
} from "../src/lib/suite/current-record";
import { datasetFingerprint, messagesFor } from "../src/lib/suite/protocol";
import { currentFixture } from "./current-fixture";

async function fixture(locale: "en" | "zh"): Promise<ChallengeFile> {
  const probes = getChallenges(locale);
  return {
    datasetVersion: "challenge-30-v1",
    protocolVersion: "checkout-low-v1",
    datasetHash: await datasetFingerprint(probes, locale),
    locale,
    policyVersion,
    maxTokens: cap,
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
          inputTokens: probe.variant === "main" ? 100 : 10_000,
          outputTokens: 20,
          finish: "stop" as const,
        }));
        return { id: probe.id, ms: 30, calls };
      }),
    })),
  };
}

test("challenge records grade all 150 probes and meter only the 120 main turns", async () => {
  for (const locale of ["zh", "en"] as const) {
    const file = await fixture(locale);
    file.runs.reverse().forEach((run) => run.rows.reverse());
    const results = await readChallenge(file, locale);
    assert.deepEqual(results.map((r) => r.live.id), arms.map((arm) => arm.id));
    for (const { pairs } of results) {
      assert.equal(pairs.length, 150);
      assert.equal(pairs.filter(({ probe }) => probe.variant === "main").length, 120);
      assert.ok(pairs.every((pair) => pair.large.pass));
    }
    assert.equal(results[0].live.cost, 0.02);
    const team = results[4];
    const escalations = team.pairs.filter(({ probe }) =>
      probe.variant === "main" && (probe.history.length >= 5 || !probe.validSkus.length),
    ).length;
    assert.equal(team.live.calls, (120 + escalations) / 120);
    assert.equal(team.live.escalation, escalations / 120);
    assert.ok(Math.abs(team.live.cost - (0.02 + 0.2 * escalations / 120)) < 1e-9);
  }
});

test("challenge and core recordings and headers cannot be interchanged", async () => {
  const file = await fixture("en");
  const core = await currentFixture("en");
  const { runs, ...header } = file;
  assert.deepEqual(challengeHeader.parse(header), header);
  assert.throws(() => currentHeader.parse(header));
  assert.throws(() => challengeHeader.parse({ ...header, protocolVersion: core.protocolVersion }));
  await assert.rejects(readCurrent(file, "en"));
  await assert.rejects(readChallenge(core, "en"));
  await assert.rejects(readChallenge(file, "zh"), /language/);
  await assert.rejects(readChallenge({ ...file, datasetHash: core.datasetHash }, "en"), /fingerprint/);
  runs[0].rows[0] = core.runs[0].rows[0];
  await assert.rejects(readChallenge(file, "en"), /Missing or duplicate/);
});

test("challenge resumes only the missing decision, keeping interrupted costs and its own files", async (t) => {
  const cwd = process.cwd();
  const temp = await mkdtemp(join(tmpdir(), "specagent-challenge-"));
  t.after(async () => {
    process.chdir(cwd);
    await rm(temp, { recursive: true, force: true });
  });
  process.chdir(temp);
  const root = join(".specagent-lab", "challenge");
  await mkdir(root, { recursive: true });
  for (const locale of ["zh", "en"] as const) {
    const { runs, ...header } = await fixture(locale);
    if (locale === "zh") runs[0].rows.shift();
    const lines = runs.flatMap((run) => run.rows.map((row) => JSON.stringify({ arm: run.id, row })));
    await writeFile(join(root, locale + ".jsonl"), [JSON.stringify(header), ...lines, ""].join("\n"));
  }
  const probe = getChallenges("zh")[0];
  let attempts = 0;
  // Keep simulated spend and the intentional transport failure out of live run logs.
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    if (++attempts === 1) throw new Error("Offline");
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.messages, messagesFor(probe, "zh"));
    return Response.json({
      model: arms[0].models[0],
      choices: [{ message: { content: probe.validSkus[0] ?? "NONE" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    });
  });
  const budget = new CollectionBudget("challenge");
  await assert.rejects(measureCurrent("", budget), /Transport failed/);
  await measureCurrent("", budget);
  const total = budget.estimate;
  assert.ok(total > budget.saved);
  await measureCurrent("", budget);
  assert.equal(attempts, 2);
  assert.ok(Math.abs(total - budget.estimate) < 1e-9);
  assert.deepEqual(await readdir(".specagent-lab"), ["challenge"]);
  for (const locale of ["zh", "en"] as const) {
    const raw = JSON.parse(await readFile(join(root, "challenge-" + locale + ".json"), "utf8"));
    const results = await readChallenge(raw, locale);
    assert.ok(results[0].pairs.every((pair) => pair.large.pass));
  }
  assert.throws(() => budget.reserve(17 - budget.saved), /Budget guard/);
});
