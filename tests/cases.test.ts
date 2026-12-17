import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { casesFor, evalCases, zhEvalCases } from "../src/lib/assessment/cases";
import {
  catalog,
  categoryLabels,
  searchCatalog,
  tagLabels,
  zhCategoryLabels,
  zhTagLabels,
} from "../src/lib/assessment/catalog";
import { eligibleSkus, gradeTurn } from "../src/lib/assessment/grader";
import type { Candidate, Choice, Query } from "../src/lib/assessment/types";
import { productDbInputSchema, queryProductCatalog } from "../src/lib/tools/product-db";

const dev = evalCases.filter((c) => c.split === "dev");
const holdout = evalCases.filter((c) => c.split === "holdout");
const turns = evalCases.flatMap((c) => c.turns);
const screens = dev[0].turns.map((t) => t.target);
const refuse: Choice = {
  action: "no_match",
  sku: null,
  explanation: "No product meets all your requirements.",
};

function recommend(row: Candidate, explanation = `The listed price is ¥${row.price}.`): Choice {
  return { action: "recommend", sku: row.sku, explanation };
}

function grade(target: Query, choice: Choice, query = target, previous?: Query) {
  return gradeTurn({
    target,
    choice,
    query,
    previous,
    candidates: searchCatalog(query, "original"),
  });
}

test("the snapshot pins the English scenarios, catalog and vocabulary", () => {
  const snapshot = JSON.stringify({ evalCases, catalog, categoryLabels, tagLabels });
  assert.equal(
    createHash("sha256").update(snapshot).digest("hex"),
    "7bf59624f67c3592e65053bf5ddb26cbc0605a96c987682ea56e358a7318e939",
  );
  assert.equal(new Set(catalog.map((p) => p.sku)).size, 30);
  assert.deepEqual(new Set(catalog.map((p) => p.category)), new Set(Object.keys(categoryLabels)));
  assert.deepEqual(new Set(catalog.flatMap((p) => p.tags)), new Set(Object.keys(tagLabels)));
});

test("Chinese and English share the same 420 annotated states and use separate text snapshots", () => {
  assert.equal(casesFor(), evalCases);
  assert.equal(casesFor("zh"), zhEvalCases);
  assert.deepEqual(Object.keys(zhCategoryLabels), Object.keys(categoryLabels));
  assert.deepEqual(Object.keys(zhTagLabels), Object.keys(tagLabels));
  const snapshot = JSON.stringify({
    evalCases: zhEvalCases,
    catalog,
    categoryLabels: zhCategoryLabels,
    tagLabels: zhTagLabels,
  });
  assert.equal(
    createHash("sha256").update(snapshot).digest("hex"),
    "674fd604f7a6f82da95a88980ab76ac0b16b13b24fc38e6243a3a5d41b12896c",
  );
  assert.equal(zhEvalCases.length, evalCases.length);
  for (const [i, task] of zhEvalCases.entries()) {
    const en = evalCases[i];
    assert.equal(task.id, en.id);
    assert.equal(task.change, en.change);
    assert.equal(task.split, en.split);
    assert.match(task.title, /\p{Script=Han}/u);
    assert.deepEqual(
      task.turns.map((t) => t.target),
      en.turns.map((t) => t.target),
    );
    assert.equal(new Set(task.turns.map((t) => t.prompt)).size, task.turns.length, task.id);
    for (const turn of task.turns) assert.match(turn.prompt, /\p{Script=Han}/u);
  }
});

test("each task has at least ten turns, splits share no product categories and the holdout has six cases per type", () => {
  assert.equal(dev.length, 12);
  assert.equal(holdout.length, 30);
  assert.equal(new Set(evalCases.map((c) => c.id)).size, 42);
  const devCategories = new Set(dev.flatMap((c) => c.turns.map((t) => t.target.category)));
  const reserved = new Set(holdout.flatMap((c) => c.turns.map((t) => t.target.category)));
  assert.equal(devCategories.size, 4);
  assert.equal(reserved.size, 8);
  for (const category of devCategories) assert.ok(!reserved.has(category));
  for (const change of ["add", "replace", "remove", "no_match", "partial"]) {
    assert.equal(holdout.filter((c) => c.change === change).length, 6);
    assert.ok(dev.some((c) => c.change === change));
  }
  for (const c of evalCases) {
    assert.ok(c.turns.length >= 10, c.id);
    assert.equal(new Set(c.turns.map((t) => t.prompt)).size, c.turns.length, c.id);
    for (const { target, prompt } of c.turns) {
      assert.ok(prompt.trim() && categoryLabels[target.category]);
      assert.ok(target.tags.every((t) => tagLabels[t]));
      assert.equal(target.tags.length, new Set(target.tags).size);
    }
    const goals = c.turns.map((t) => t.target);
    const last = goals.at(-1)!;
    const edits = goals.slice(1).map((g, i) => ({
      added: g.tags.some((t) => !goals[i].tags.includes(t)),
      removed: goals[i].tags.some((t) => !g.tags.includes(t)),
    }));
    for (const [i, edit] of edits.entries()) {
      assert.ok(edit.added || edit.removed || goals[i].maxPrice !== goals[i + 1].maxPrice, c.id);
    }
    // The opening sequence defines the ability. Later turns can reverse earlier edits.
    if (c.change === "add")
      assert.ok(
        edits.slice(0, 3).every((e) => e.added && !e.removed),
        c.id,
      );
    if (c.change === "replace")
      assert.ok(
        edits.some((e) => e.added && e.removed),
        c.id,
      );
    if (c.change === "remove")
      assert.ok(
        edits.some((e) => !e.added && e.removed),
        c.id,
      );
    if (c.change === "no_match") assert.equal(eligibleSkus(last).length, 0);
    if (c.change === "partial") {
      const valid = eligibleSkus(last);
      assert.ok(
        valid.length && searchCatalog(last, "original").some((p) => !valid.includes(p.sku)),
        c.id,
      );
    }
  }
});

test("all 420 turns preserve the original ranking and strict search agrees with the full catalog", async () => {
  assert.equal(turns.length, 420);
  for (const { target, prompt } of turns) {
    const legacy = await queryProductCatalog(
      productDbInputSchema.parse({
        category: target.category,
        priceRange: { min: 0, max: target.maxPrice },
        userNeed: target.tags.join(" "),
      }),
    );
    const broad = searchCatalog(target, "original");
    assert.deepEqual(
      broad.map((p) => p.sku),
      legacy.options?.map((p) => p.sku),
      prompt,
    );
    const strict = searchCatalog(target, "strict");
    assert.deepEqual(strict.map((p) => p.sku).sort(), eligibleSkus(target).sort(), prompt);
    for (const row of strict) {
      assert.ok(grade(target, recommend(row)).pass, prompt);
      assert.ok(
        gradeTurn({ target, choice: recommend(row), query: target, candidates: strict }).pass,
        prompt,
      );
    }
    for (const row of broad) {
      assert.equal(
        grade(target, recommend(row)).pass,
        strict.some((p) => p.sku === row.sku),
        prompt,
      );
    }
    assert.equal(grade(target, refuse).pass, strict.length === 0, prompt);
  }
});

test("monitors allow multiple answers, budgets are inclusive and strict search accepts an empty tag list", () => {
  const low = "prod-codecanvas-32",
    high = "prod-color-edge-27";
  assert.deepEqual(
    screens.map((q) => eligibleSkus(q).sort()),
    [[low, high], [high], [], [low], [low], [low], [low], [], [], [high]],
  );
  assert.deepEqual(eligibleSkus({ ...screens[0], maxPrice: 589 }), [low]);
  assert.deepEqual(eligibleSkus({ ...screens[0], maxPrice: 588 }), []);
  const all = { ...screens[0], tags: [] };
  assert.equal(searchCatalog(all, "original").length, 3);
  assert.deepEqual(searchCatalog(all, "strict"), searchCatalog(all, "original"));
});

test("query errors and missed updates are separate diagnostics", () => {
  const [first, added, reduced, removed] = screens;
  const mac = searchCatalog(added, "strict")[0];
  const pick = recommend(mac);
  const result = grade(added, pick, first, first);
  assert.ok(result.pass);
  assert.deepEqual(result.issues, ["wrong_query", "missed_update"]);
  assert.deepEqual(grade(added, pick, { ...added, tags: ["mac", "4k"] }, first).issues, []);
  assert.deepEqual(grade(added, pick, { ...added, tags: ["mac"] }, first).issues, ["wrong_query"]);
  assert.deepEqual(grade(reduced, pick, added, added).issues, [
    "wrong_query",
    "missed_update",
    "false_recommendation",
    "over_budget",
  ]);
  assert.deepEqual(grade(removed, refuse, reduced, reduced).issues, [
    "wrong_query",
    "missed_update",
    "false_refusal",
  ]);
  const partial = searchCatalog(reduced, "original")[0];
  assert.deepEqual(grade(reduced, recommend(partial)).issues, [
    "false_recommendation",
    "missing_tag",
  ]);
  assert.deepEqual(grade(added, recommend(partial)).issues, ["missing_tag"]);
});

test("reject invented items, stale or altered evidence and incorrect price quotes", () => {
  const target = screens[3];
  const row = searchCatalog(target, "strict")[0];
  for (const text of [
    "Great fit",
    "Recommended",
    "¥1589",
    "5890 yuan",
    "¥589.01",
    "589.01 yuan",
    "589 USD",
    "$589",
    "¥5,890",
    "",
  ]) {
    assert.deepEqual(grade(target, recommend(row, text)).issues, ["unsupported"], text);
  }
  for (const text of ["The price is ¥589.00.", "589 yuan", "CNY 589", "589 RMB", "￥589"]) {
    assert.ok(grade(target, recommend(row, text)).pass, text);
  }
  const choice = recommend(row);
  for (const candidates of [[], [{ ...row, price: 1 }], [{ ...row, tags: ["mac"] }]]) {
    assert.deepEqual(gradeTurn({ target, query: target, candidates, choice }).issues, [
      "unsupported",
    ]);
  }
  assert.deepEqual(grade(target, { ...choice, sku: "fiction" }).issues, ["unsupported"]);
  assert.deepEqual(grade(target, { ...choice, sku: null }).issues, ["invalid_output"]);
  assert.deepEqual(grade(screens[2], { ...refuse, sku: row.sku }).issues, ["invalid_output"]);
  assert.deepEqual(grade(screens[2], { ...refuse, explanation: "Try again." }).issues, [
    "unsupported",
  ]);
});
