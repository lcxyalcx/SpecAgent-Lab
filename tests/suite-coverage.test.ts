import assert from "node:assert/strict";
import { test } from "node:test";
import { casesFor } from "../src/lib/assessment/cases";
import { tagLabels, zhTagLabels } from "../src/lib/assessment/catalog";
import { eligibleSkus } from "../src/lib/assessment/grader";
import { productCatalog } from "../src/lib/tools/product-db";
import { getProbes, getSkills } from "../src/lib/suite/dataset";
import {
  getCoverage,
  getDomains,
  getSkillTree,
  getTaskIndex,
  type Domain,
} from "../src/lib/suite/coverage";
import { skillIds } from "../src/lib/suite/types";

test("task coverage includes every bilingual task once and separates exposure from gold", () => {
  const english = getTaskIndex("en");
  const chinese = getTaskIndex("zh");
  assert.equal(english.length, 102);
  assert.equal(new Set(english.map((task) => task.id)).size, 102);
  assert.equal(chinese.length, english.length);
  for (const [i, task] of english.entries()) {
    assert.equal(task.id, chinese[i].id);
    assert.equal(task.domain, chinese[i].domain);
    assert.notEqual(task.title, chinese[i].title);
    assert.deepEqual(task.skills, chinese[i].skills);
    assert.equal(task.prompts.length, 10);
    assert.equal(chinese[i].prompts.length, 10);
    assert.equal(task.skills.length, new Set(task.skills).size);
    assert.ok(task.skills.length > 0 && task.skills.every((id) => skillIds.includes(id)));
    assert.ok(task.rubric && task.tags.every(Boolean));
    if (task.domain === "core") {
      assert.equal(task.probes.length, 11);
      assert.deepEqual(new Set(task.skills), new Set(task.probes.flatMap((probe) => probe.skills)));
    } else {
      assert.equal(task.probes.length, 0);
    }
  }
  const domains = Object.keys(getDomains("en")) as Domain[];
  assert.equal(domains.length, 7);
  for (const domain of domains) {
    assert.equal(getCoverage(english, domain).length, domain === "core" ? 30 : 12);
  }
  for (const locale of ["en", "zh"] as const) {
    assert.deepEqual(
      getSkillTree(locale)
        .flatMap((branch) => branch.skills)
        .sort(),
      [...skillIds].sort(),
    );
    for (const skill of skillIds) {
      const label = getSkills(locale)[skill];
      assert.ok(label.name && label.description);
      assert.ok(domains.some((domain) => getCoverage(english, domain, skill).length > 0));
    }
  }
  assert.equal(getCoverage(english, "core", "tools").length, 0);
  assert.equal(getCoverage(english, "core", "planning").length, 0);
  assert.equal(getCoverage(english, "core", "uncertainty").length, 24);
});

test("Core 30 preserves each original prefix and verifies gold against the source catalog", () => {
  const base = getProbes("en");
  assert.equal(new Set(base.map((row) => row.id)).size, 330);
  for (const locale of ["en", "zh"] as const) {
    const tasks = casesFor(locale).filter((task) => task.split === "holdout");
    const rows = getProbes(locale);
    assert.equal(rows.filter((row) => row.variant === "main").length, 300);
    assert.equal(rows.filter((row) => row.variant === "contrast").length, 30);
    for (const [i, row] of rows.entries()) {
      const task = tasks.find((item) => item.id === row.taskId);
      assert.ok(task);
      const prefix = row.variant === "contrast" ? 10 : row.turn - 1;
      assert.deepEqual(
        row.history,
        task.turns.slice(0, prefix).map((item) => item.prompt),
      );
      if (row.variant === "main") {
        assert.deepEqual(row.target, task.turns[prefix].target);
        assert.equal(row.prompt, task.turns[prefix].prompt);
      }
      assert.ok(
        row.checks.length >= 3 && row.checks.every((check) => !check.includes("undefined")),
      );
      assert.equal(row.id, base[i].id);
      assert.deepEqual(row.target, base[i].target);
      assert.deepEqual(row.skills, base[i].skills);
      assert.deepEqual(row.validSkus, eligibleSkus(row.target));
      assert.equal(row.skills.includes("uncertainty"), row.validSkus.length === 0);
      assert.equal(row.skills.includes("memory"), prefix > 0);
      assert.equal(new Set(row.target.tags).size, row.target.tags.length);
      const products = productCatalog.filter((item) => item.category === row.target.category);
      assert.deepEqual(
        row.catalog.map((item) => item.sku),
        products.map((item) => item.sku),
      );
      for (const tag of row.target.tags) {
        assert.ok(tagLabels[tag] && zhTagLabels[tag]);
        assert.ok(products.some((item) => item.tags.includes(tag)));
      }
    }
  }
});

test("each intervention changes just one condition and requires a different answer", () => {
  const rows = getProbes("en");
  const kinds = { budget: 0, add: 0, drop: 0, swap: 0 };
  const outcomes = { lose: 0, gain: 0, change: 0 };
  for (const [i, row] of rows.entries()) {
    if (row.variant !== "contrast") continue;
    const anchor = rows[i - 1];
    assert.equal(anchor.taskId, row.taskId);
    assert.equal(anchor.variant, "main");
    assert.equal(anchor.turn, 10);
    assert.equal(row.turn, anchor.turn);
    assert.deepEqual(row.catalog, anchor.catalog);
    assert.deepEqual(row.history, [...anchor.history, anchor.prompt]);
    const old = anchor.target;
    const updated = row.target;
    const added = updated.tags.filter((tag) => !old.tags.includes(tag));
    const removed = old.tags.filter((tag) => !updated.tags.includes(tag));
    if (old.maxPrice !== updated.maxPrice) {
      assert.deepEqual(old.tags, updated.tags);
      kinds.budget++;
    } else {
      assert.equal(Math.max(added.length, removed.length), 1);
      if (!added.length) kinds.drop++;
      else if (!removed.length) kinds.add++;
      else kinds.swap++;
    }
    assert.ok(anchor.validSkus.length || row.validSkus.length);
    assert.ok(anchor.validSkus.every((sku) => !row.validSkus.includes(sku)));
    if (!row.validSkus.length) outcomes.lose++;
    else if (!anchor.validSkus.length) outcomes.gain++;
    else outcomes.change++;
  }
  assert.ok(Object.values(kinds).every((count) => count > 0));
  assert.deepEqual(outcomes, { lose: 17, gain: 6, change: 7 });
});
