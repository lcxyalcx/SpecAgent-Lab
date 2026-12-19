import assert from "node:assert/strict";
import { test } from "node:test";
import { CollectionBudget } from "../scripts/measure-current";
import { currentHeader, readCheckpoint } from "../src/lib/suite/current-record";
import { getProbes } from "../src/lib/suite/dataset";
import { currentFixture } from "./current-fixture";

test("automatic resume retains unknown requests and paid drafts without double charging saved rows", () => {
  const budget = new CollectionBudget();
  budget.reserve(5);
  budget.settle(5, 3); // completed row
  budget.checkpoint(3);
  budget.reserve(4);
  budget.settle(4, 1); // paid draft awaiting its second call
  budget.reserve(6); // second call interrupted with unknown usage
  budget.reserve(2); // server error
  budget.reserve(1);
  budget.settle(1, 0); // rejected before inference
  budget.saved = 0;
  budget.saved += 3; // reload checkpoint
  assert.equal(budget.estimate, 12);
  assert.equal(budget.attempts, 5);
  assert.throws(() => budget.reserve(9), /Budget guard/);
  budget.reserve(8);
  assert.equal(budget.estimate, 20);
});

test("checkpoint validation enforces metering, identities, sequence and protocol", async () => {
  const probes = new Map(getProbes("en").map((p) => [p.id, p]));
  const { runs, ...header } = await currentFixture("en");
  assert.deepEqual(currentHeader.parse(header), header);
  assert.throws(() => currentHeader.parse({ ...header, policyVersion: "old" }));
  const { id: arm, rows } = runs[4];
  const row = rows[5];
  const [first, second] = row.calls;
  assert.deepEqual(readCheckpoint({ arm, row }, probes), { arm, row });
  assert.throws(() => readCheckpoint({ arm: "unknown", row }, probes));
  for (const patch of [
    { id: "unknown" },
    { ms: 1 },
    { calls: [first] },
    { calls: [second, first] },
    { calls: [{ ...first, inputTokens: undefined }, second] },
    { calls: [first, { ...second, outputTokens: -1 }] },
  ]) {
    assert.throws(() => readCheckpoint({ arm, row: { ...row, ...patch } }, probes));
  }
});
