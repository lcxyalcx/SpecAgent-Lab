import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { evalCases } from "../src/lib/assessment/cases";
import { catalog, categoryLabels, searchCatalog, tagLabels } from "../src/lib/assessment/catalog";
import { eligibleSkus, gradeTurn } from "../src/lib/assessment/grader";
import type { Candidate, Choice, Query } from "../src/lib/assessment/types";
import { productDbInputSchema, queryProductCatalog } from "../src/lib/tools/product-db";

const dev = evalCases.filter((c) => c.split === "dev");
const holdout = evalCases.filter((c) => c.split === "holdout");
const turns = evalCases.flatMap((c) => c.turns);
const screens = dev[0].turns.map((t) => t.target);
const refuse: Choice = { action: "no_match", sku: null, explanation: "没有符合全部要求的商品。" };

function recommend(row: Candidate, explanation = `目录价 ${row.price} 元。`): Choice {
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

test("快照固定，语料、商品与标签表变动需要显式复核", () => {
  const snapshot = JSON.stringify({ evalCases, catalog, categoryLabels, tagLabels });
  assert.equal(
    createHash("sha256").update(snapshot).digest("hex"),
    "992dac670d23ddb92451082f70f34debb3d9d433a0bf154732e0ea7170650c28",
  );
  assert.equal(new Set(catalog.map((p) => p.sku)).size, 30);
  assert.deepEqual(new Set(catalog.map((p) => p.category)), new Set(Object.keys(categoryLabels)));
  assert.deepEqual(new Set(catalog.flatMap((p) => p.tags)), new Set(Object.keys(tagLabels)));
});

test("每题四轮，开发集与留出集按品类隔离，留出集各类六题", () => {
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
    assert.equal(c.turns.length, 4);
    for (const { target, prompt } of c.turns) {
      assert.ok(prompt.trim() && categoryLabels[target.category]);
      assert.ok(target.tags.every((t) => tagLabels[t]));
      assert.equal(target.tags.length, new Set(target.tags).size);
    }
    const goals = c.turns.map((t) => t.target);
    const last = goals[3];
    const edits = goals.slice(1).map((g, i) => ({
      added: g.tags.some((t) => !goals[i].tags.includes(t)),
      removed: goals[i].tags.some((t) => !g.tags.includes(t)),
    }));
    if (c.change === "add")
      assert.ok(
        edits.every((e) => e.added && !e.removed),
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

test("168 轮原版排序对照旧工具，严格工具对照全目录判分器", async () => {
  assert.equal(turns.length, 168);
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

test("显示器案例允许多解、预算含边界，严格检索保留空标签查询", () => {
  const low = "prod-codecanvas-32",
    high = "prod-color-edge-27";
  assert.deepEqual(
    screens.map((q) => eligibleSkus(q).sort()),
    [[low, high], [high], [], [low]],
  );
  assert.deepEqual(eligibleSkus({ ...screens[0], maxPrice: 589 }), [low]);
  assert.deepEqual(eligibleSkus({ ...screens[0], maxPrice: 588 }), []);
  const all = { ...screens[0], tags: [] };
  assert.equal(searchCatalog(all, "original").length, 3);
  assert.deepEqual(searchCatalog(all, "strict"), searchCatalog(all, "original"));
});

test("查询偏差单列诊断，遗漏本轮变更有独立标记", () => {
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

test("虚构、跨轮挪用、篡改候选和没有真实价格的裸推荐都失败", () => {
  const target = screens[3];
  const row = searchCatalog(target, "strict")[0];
  for (const text of ["很适合", "推荐", "1589 元", "5890 元", "589.01 元", "价格 589 美元", ""]) {
    assert.deepEqual(grade(target, recommend(row, text)).issues, ["unsupported"], text);
  }
  assert.ok(grade(target, recommend(row, "标价为589.00元。")).pass);
  const choice = recommend(row);
  for (const candidates of [[], [{ ...row, price: 1 }], [{ ...row, tags: ["mac"] }]]) {
    assert.deepEqual(gradeTurn({ target, query: target, candidates, choice }).issues, [
      "unsupported",
    ]);
  }
  assert.deepEqual(grade(target, { ...choice, sku: "fiction" }).issues, ["unsupported"]);
  assert.deepEqual(grade(target, { ...choice, sku: null }).issues, ["invalid_output"]);
  assert.deepEqual(grade(screens[2], { ...refuse, sku: row.sku }).issues, ["invalid_output"]);
  assert.deepEqual(grade(screens[2], { ...refuse, explanation: "再试一次" }).issues, [
    "unsupported",
  ]);
});
