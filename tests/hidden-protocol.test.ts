import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  acceptDraft,
  generate,
  messages,
  rejectedBecause,
  type Task,
} from "../scripts/hidden/tasks";
import { verify } from "../scripts/hidden/verify";
import {
  summarize,
  recordsPath,
  summaryPath,
  type Artifact,
  originalPanel,
} from "../scripts/hidden/report";
import { combined, vendorGrid } from "../scripts/hidden/roster";
import { ledger, protocol } from "../scripts/hidden/plan";

test("resuming preserves outstanding charges and the original third-wave decision", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "specagent-wave-"));
  const file = join(dir, "journal.jsonl");
  const model = "gpt-6.3-astra";
  const charge = { model, input: 1000, output: 1300, ms: 1000, finish: "stop" };
  const events: unknown[] = [{ datasetHash: "example" }];
  for (let attempt = 1; attempt <= 160; attempt++) {
    const key = "2/" + attempt;
    events.push({ key, attempt, model, reserve: 0.08 });
    events.push({ key, attempt, result: charge });
  }
  const save = () => writeFileSync(file, events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  save();
  t.after(() => {
    unlinkSync(file);
    rmdirSync(dir);
  });
  assert.equal(ledger("example", file).runThirdWave, false);
  assert.throws(() => ledger("different", file));
  const started = JSON.stringify(events).replaceAll('"2/', '"3/');
  const previous = JSON.parse(started) as unknown[];
  previous.push({ key: "3/pending", model, attempt: 161, reserve: 0.08 });
  writeFileSync(file, previous.map((e) => JSON.stringify(e)).join("\n") + "\n");
  const replay = ledger("example", file);
  assert.ok(replay.runThirdWave);
  assert.ok(Math.abs(replay.used - 9.6) < 1e-8);
  assert.equal(replay.reserved, 0.08);
  replay.apply({ key: "3/pending", attempt: 161, status: 408 });
  assert.equal(replay.reserved, 0.08);
  assert.throws(() => replay.apply({ key: "3/pending", attempt: 161, status: 400 }));
});

test("the independent solver checks both sides of all 100 edits on fresh catalogs", () => {
  const tasks = generate();
  verify(tasks);
  for (const t of tasks) {
    const [{ content: rule }, { content: request }] = messages(t);
    assert.ok(rule.length > 0);
    assert.equal(request.split("\n\n")[1].split("\n").length, 10);
    assert.equal(acceptDraft(t.order, t.gold), t.gold !== "NONE");
    assert.ok(!request.includes(t.id));
    assert.equal(acceptDraft(t.order, "NONE"), false);
  }
});

test("the gate rejects locally improvable codes without looking up the global optimum", () => {
  const a = { shop: 0, price: 55, days: 1, load: 1 };
  const b = { ...a, shop: 1, price: 50 };
  const order: Task["order"] = {
    items: [
      [a, b],
      [a, b],
    ],
    stores: [0, 1, 2].map(() => ({ fee: 20, threshold: 200, off: 12 })),
    limits: { budget: 200, days: 2, load: 2, speed: false, exclude: -1 },
    ban: "-",
  };
  // AA (130) and BB (120) are both local optima. Mixed kits cost 145.
  assert.ok(acceptDraft(order, " AA "));
  assert.ok(acceptDraft(order, "BB"));
  assert.equal(rejectedBecause(order, "AB", "stop"), "improvable");
  assert.equal(rejectedBecause(order, "NONE", "stop"), "none");
  assert.equal(rejectedBecause(order, "A B", "stop"), "invalid");
  assert.equal(rejectedBecause(order, "", "length"), "incomplete");
  assert.equal(rejectedBecause({ ...order, ban: "AA" }, "AA", "stop"), "infeasible");
  assert.throws(() => rejectedBecause(order, "BB", "stop"));
  for (const x of ["AB", "BA", "aa", "A", "AAA", "A B", "NONE", ""])
    assert.ok(!acceptDraft(order, x));
  assert.ok(!acceptDraft({ ...order, ban: "AA" }, "AA"));
  assert.ok(!acceptDraft({ ...order, limits: { ...order.limits, budget: 129 } }, "AA"));
  assert.ok(!acceptDraft({ ...order, limits: { ...order.limits, exclude: 1 } }, "BB"));
});

test("the public file suffices to reconstruct the complete release with no private fields", () => {
  const source = JSON.parse(readFileSync(recordsPath, "utf8")) as Artifact;
  const summary = JSON.parse(readFileSync(summaryPath, "utf8"));
  assert.deepEqual(summarize(source), summary);
  assert.equal(source.decisions.length, 100 * combined.length * summary.repeats);
  assert.equal(summary.repeats, 3);
  assert.equal(summary.reports.all.pairs.length, 102);
  assert.deepEqual(summary.vendor.all.grid, vendorGrid);
  assert.ok(summary.openaiUsd > 0 && summary.openaiUsd <= protocol.limit);
  const base = summarize(originalPanel(source));
  assert.equal(base.recordHash, "1fbc4fb46e41cce0177138af421611a5384c32d12960666d08c8a42107da8f81");
  assert.deepEqual(base, JSON.parse(readFileSync("public/benchmark/hidden-openai.json", "utf8")));
  assert.equal(summary.calls - summary.unpricedCalls, base.calls);
  assert.equal(summary.openaiUsd, base.openaiUsd);
  assert.equal(
    summary.reports.all.rows.filter((r: { cost: number | null }) => r.cost === null).length,
    14,
  );
  assert.equal(
    summary.calls,
    source.decisions.reduce((s, d) => s + d.calls.length, 0),
  );
  for (const { arm, calls } of source.decisions) {
    if (!arm.includes("+")) assert.equal(calls.length, 1);
  }
  const draft = source.decisions[0];
  const change = (d: unknown) =>
    summarize({ ...source, decisions: [d, ...source.decisions.slice(1)] });
  for (const field of ["messages", "gold", "answer", "request"]) {
    assert.throws(() => change({ ...draft, [field]: "private" }));
    assert.throws(() => change({ ...draft, calls: [{ ...draft.calls[0], [field]: "private" }] }));
  }
  assert.throws(() =>
    change({ ...draft, pass: true, calls: [{ ...draft.calls[0], finish: "length" }] }),
  );
  assert.throws(() => change({ ...draft, calls: [draft.calls[0], draft.calls[0]] }));
  assert.throws(() =>
    change({ ...draft, calls: [{ ...draft.calls[0], output: protocol.cap + 1 }] }),
  );
  assert.throws(() => summarize({ ...source, datasetHash: "a".repeat(64) }));
});
