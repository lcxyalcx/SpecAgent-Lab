import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { compareRuns, completeCore, contrastScores } from "../src/lib/suite/analysis";
import { getProbes } from "../src/lib/suite/dataset";
import { measure } from "../src/lib/suite/inference";
import {
  datasetFingerprint,
  goldRow,
  grade,
  inputRow,
  messagesFor,
} from "../src/lib/suite/protocol";
import { readRun, selectProbes, type RunFile } from "../src/lib/suite/record";

const probes = getProbes("zh");
const sample = probes[0];
const reading = { answer: sample.validSkus[0], ms: 15, inputTokens: 20, outputTokens: 6 };
async function recorded(lang: "en" | "zh") {
  return JSON.parse(await readFile("public/benchmark/qwen-" + lang + ".json", "utf8")) as RunFile;
}

test("model payload contains full category and user prefix, with no label, future or model-specific history", async () => {
  const edited = structuredClone(sample);
  edited.target.tags = ["secret"];
  edited.validSkus = ["secret"];
  edited.checks = ["secret"];
  edited.title = "secret";
  const messages = messagesFor(edited, "zh");
  assert.deepEqual(messages, messagesFor(sample, "zh"));
  assert.ok(messages[1].content.includes(sample.prompt));
  assert.ok(!messages[1].content.includes(probes[1].prompt));
  for (const item of sample.catalog) assert.ok(messages[1].content.includes(item.sku));
  const bodies: unknown[] = [];
  const fake: typeof fetch = async (url, options) => {
    assert.match(String(url), /^http:\/\/127\.0\.0\.1:1808[12]\//);
    const { model, ...body } = JSON.parse(String(options?.body));
    bodies.push(body);
    return Response.json({
      model,
      choices: [{ message: { content: "NONE" } }],
      usage: { prompt_tokens: 128, completion_tokens: 2 },
    });
  };
  for (const [model, port] of [
    ["s", 18081],
    ["l", 18082],
  ] as const) {
    const result = await measure(model, port, edited, "zh", fake);
    assert.equal(result.inputTokens, 128);
    assert.equal(result.outputTokens, 2);
    assert.equal(result.answer, "NONE");
  }
  assert.deepEqual(bodies[0], bodies[1]);
  assert.deepEqual(bodies[0], { messages, temperature: 0, seed: 42, max_tokens: 32 });
  await assert.rejects(
    measure("other", 18082, sample, "zh", async () =>
      Response.json({
        model: "wrong",
        choices: [{ message: { content: "NONE" } }],
        usage: { prompt_tokens: 5, completion_tokens: 2 },
      }),
    ),
    /Wrong model/,
  );
  const error = await measure(
    "s",
    18081,
    sample,
    "zh",
    async () => new Response(null, { status: 500 }),
  );
  assert.equal(error.runtime, true);
  assert.equal(error.inputTokens, null);
  assert.deepEqual(grade(sample, error).issues, ["runtime"]);
});

test("exact SKU grading rejects extra claims and tracks changes using the full preceding reference", () => {
  for (const probe of probes) {
    const choices = probe.validSkus.length ? probe.validSkus : ["NONE"];
    for (const answer of choices) {
      assert.ok(grade(probe, { ...reading, answer: "  " + answer + "\n" }).pass);
      assert.ok(!grade(probe, { ...reading, answer: answer + "." }).pass);
    }
    for (const item of probe.catalog) {
      const result = grade(probe, { ...reading, answer: item.sku });
      assert.equal(result.pass, probe.validSkus.includes(item.sku));
      assert.equal(result.issues.includes("over_budget"), item.price > probe.target.maxPrice);
      assert.equal(
        result.issues.includes("missing_tag"),
        probe.target.tags.some((tag) => !item.tags.includes(tag)),
      );
      assert.equal(result.issues.includes("false_accept"), !probe.validSkus.length);
    }
    if (probe.variant === "contrast") {
      const prev = probes.find(
        (p) => p.taskId === probe.taskId && p.turn === 10 && p.variant === "main",
      )!;
      const stale = grade(probe, { ...reading, answer: prev.validSkus[0] ?? "NONE" }, prev);
      assert.ok(!stale.pass && stale.issues.includes("stale_constraint"));
    }
  }
  assert.deepEqual(grade(sample, { ...reading, answer: "NONE" }).issues, ["false_refusal"]);
  assert.deepEqual(grade(sample, { ...reading, answer: "prod-unknown" }).issues, ["unknown_sku"]);
  assert.deepEqual(grade(sample, { ...reading, answer: "none" }).issues, ["illegal_format"]);
});

test("both public releases match their gold, inputs, fingerprints, denominators and decisions", async () => {
  for (const locale of ["en", "zh"] as const) {
    const all = getProbes(locale);
    const raw = await recorded(locale);
    const run = await readRun(raw);
    assert.ok(completeCore(run.pairs));
    assert.equal(await datasetFingerprint(all, locale), raw.datasetHash);
    for (const kind of ["inputs", "gold"] as const) {
      const file = await readFile("public/benchmark/" + kind + "-" + locale + ".jsonl", "utf8");
      assert.deepEqual(
        file
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line)),
        all.map((p) => (kind === "inputs" ? inputRow(p, locale) : goldRow(p))),
      );
    }
    const result = compareRuns(run, "small", run, "large");
    assert.equal(result.verdict, "hold");
    assert.equal(result.gates.measured, true);
    const counts = (["small", "large"] as const).map((side) => [
      run.pairs.filter((p) => p.probe.variant === "main" && p[side].pass).length,
      contrastScores(run.pairs, side).both,
    ]);
    assert.deepEqual(
      counts,
      locale === "zh"
        ? [
            [77, 0],
            [179, 3],
          ]
        : [
            [55, 2],
            [222, 1],
          ],
    );
  }
});

test("imported scores, incompatible or duplicate probes are rejected and subset replays never qualify", async () => {
  const raw = await recorded("zh");
  const records = raw.records.slice(0, 2);
  const subset = await readRun({ ...raw, records });
  assert.equal((await readRun({ ...raw, records: records.toReversed() })).id, subset.id);
  assert.equal(compareRuns(subset, "small", subset, "large").verdict, "blocked");
  assert.throws(() => selectProbes(probes, []));
  assert.throws(() => selectProbes(probes, ["bad"]));
  await assert.rejects(readRun({ ...raw, records: [records[0], records[0]] }));
  await assert.rejects(readRun({ ...raw, records, locale: "en" }));
  await assert.rejects(readRun({ ...raw, records, protocolVersion: "other" }));
  await assert.rejects(
    readRun({ ...raw, records: [{ ...records[0], small: { ...reading, pass: true } }] }),
  );
  await assert.rejects(
    readRun({ ...raw, records: [{ ...records[0], large: { ...reading, ms: -1 } }] }),
  );
});
