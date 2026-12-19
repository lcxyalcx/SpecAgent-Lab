"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Check, Search, X } from "lucide-react";
import { useLocale } from "@/components/locale";
import { tagLabels, zhTagLabels } from "@/lib/assessment/catalog";
import {
  getCoverage,
  getDomains,
  getSkillTree,
  getTaskIndex,
  type Domain,
  type IndexedTask,
} from "@/lib/suite/coverage";
import { getSkills } from "@/lib/suite/dataset";
import type { Probe, Skill } from "@/lib/suite/types";
import css from "./coverage.module.css";

type Selection = { domain?: Domain; skill?: Skill };

export function Coverage() {
  const { locale, t } = useLocale();
  const tasks = useMemo(() => getTaskIndex(locale), [locale]);
  const [filter, setFilter] = useState<Selection>({});
  const [compactDomain, setCompactDomain] = useState<Domain>("core");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState("");
  const skills = getSkills(locale);
  const domains = getDomains(locale);
  const keys = Object.keys(domains) as Domain[];
  const { domain, skill } = filter;
  const query = search.trim().toLowerCase();
  const visible = tasks.filter(
    (item) =>
      (!domain || domain === item.domain) &&
      (!skill || item.skills.includes(skill)) &&
      (!query ||
        [
          item.id,
          item.title,
          ...item.tags,
          ...item.prompts,
          domains[item.domain],
          ...item.skills.flatMap((key) => [key, skills[key].name]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)),
  );
  const selected = visible.find((item) => item.id === picked) ?? visible[0];

  function select(next: Selection) {
    if (next.domain) setCompactDomain(next.domain);
    setFilter(next);
    setSearch("");
    setPicked("");
  }

  return (
    <div className={css.root}>
      <section className={css.sheet}>
        <div className={css.heading}>
          <h2>{t("Skill tree & coverage", "能力树与覆盖矩阵")}</h2>
          <span className={css.legend}>
            <span>
              <i /> {t("Core tasks with gold answers", "核心集 · 逐轮金标")}
            </span>
            <span>
              <i /> {t("Design coverage", "其他题集 · 设计覆盖")}
            </span>
          </span>
        </div>
        <p className={css.note}>
          {t(
            "Select a skill, collection or count to inspect tasks. Each task counts once per skill, including its contrast.",
            "点击能力、题集或数字查看题目。同一道题在每项能力中只计一次，含最小对照。",
          )}
        </p>
        <label className={css.compact}>
          {t("Show collection", "查看题集")}
          <select
            value={compactDomain}
            onChange={(event) => select({ domain: event.target.value as Domain })}
          >
            {keys.map((key) => (
              <option key={key} value={key}>
                {domains[key]} · {getCoverage(tasks, key).length}
              </option>
            ))}
          </select>
        </label>
        <div className={css.scroll}>
          <table className={css.matrix}>
            <thead>
              <tr>
                <th colSpan={2}>
                  <button onClick={() => select({})}>
                    {t("All tasks", "全部题目")} · {tasks.length}
                  </button>
                </th>
                {keys.map((key) => (
                  <th key={key} scope="col" data-compact={compactDomain === key}>
                    <button
                      aria-pressed={domain === key && !skill}
                      onClick={() => select({ domain: key })}
                    >
                      {domains[key]} <small>{getCoverage(tasks, key).length}</small>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            {getSkillTree(locale).map((branch) => (
              <tbody key={branch.label}>
                {branch.skills.map((key, i) => (
                  <tr key={key}>
                    {i === 0 && (
                      <th scope="rowgroup" rowSpan={branch.skills.length}>
                        {branch.label}
                      </th>
                    )}
                    <th scope="row">
                      <button
                        title={skills[key].description}
                        aria-pressed={skill === key && !domain}
                        onClick={() => select({ skill: key })}
                      >
                        {skills[key].name}
                      </button>
                    </th>
                    {keys.map((d) => {
                      const count = getCoverage(tasks, d, key).length;
                      const density = count / getCoverage(tasks, d).length;
                      const name = [skills[key].name, domains[d], count].join(" · ");
                      return (
                        <td key={d} data-compact={compactDomain === d}>
                          <button
                            title={name}
                            aria-label={name}
                            disabled={!count}
                            aria-pressed={domain === d && skill === key}
                            onClick={() => select({ domain: d, skill: key })}
                            style={{
                              backgroundColor: count
                                ? `rgba(${d === "core" ? "201,98,57" : "114,139,117"},${0.055 + 0.23 * density})`
                                : undefined,
                            }}
                          >
                            {count || "—"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <p className={css.foot} aria-live="polite">
          {skill ? (
            <>
              <b>{skills[skill].name}</b> · {skills[skill].description}
            </>
          ) : (
            t(
              "Darker cells cover a higher share of the collection. The core SKU test excludes planning and tool use.",
              "颜色越深，覆盖该能力的题目在本列占比越高。核心集的 SKU 选择测试暂不评估规划和工具调用。",
            )
          )}
        </p>
      </section>

      <section className={css.sheet}>
        <div className={css.heading}>
          <h2>
            {t("Task explorer", "题目浏览")}{" "}
            <small aria-live="polite">
              {visible.length} / {tasks.length}
            </small>
          </h2>
          <div className={css.controls}>
            {domain && (
              <button onClick={() => select({ skill })}>
                {domains[domain]} <X size={13} />
              </button>
            )}
            {skill && (
              <button onClick={() => select({ domain })}>
                {skills[skill].name} <X size={13} />
              </button>
            )}
            <label>
              <Search size={15} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("ID, tag or prompt", "搜索编号、标签或题干")}
                aria-label={t("Search tasks", "搜索题目")}
              />
            </label>
          </div>
        </div>
        {selected ? (
          <div className={css.explorer}>
            <div className={css.list} key={[domain, skill, search].join("/")}>
              {visible.map((task) => (
                <button
                  key={task.id}
                  aria-pressed={selected.id === task.id}
                  onClick={() => setPicked(task.id)}
                >
                  <span>
                    {domains[task.domain]} · {task.id}
                  </span>
                  {task.title}
                </button>
              ))}
            </div>
            <TaskDetail key={selected.id + skill} task={selected} skill={skill} />
          </div>
        ) : (
          <div className={css.empty}>
            {t("No matching tasks.", "没有匹配的题目。")}
            <button onClick={() => select({})}>{t("Clear filters", "清除筛选")}</button>
          </div>
        )}
      </section>
    </div>
  );
}

function TaskDetail({ task, skill }: { task: IndexedTask; skill?: Skill }) {
  const { locale, t } = useLocale();
  const skills = getSkills(locale);
  const [index, setIndex] = useState(() =>
    skill
      ? Math.max(
          0,
          task.probes.findIndex((row) => row.skills.includes(skill)),
        )
      : 0,
  );
  const gold = task.probes[index];
  const previous = task.probes[index - 1];
  const prompts = task.probes.length ? task.probes.map((row) => row.prompt) : task.prompts;
  const contrast = gold?.variant === "contrast";
  return (
    <article className={css.detail}>
      <h3>{task.title}</h3>
      <p className={css.meta}>{task.tags.join(" · ")}</p>
      <div className={css.tags}>
        {task.skills.map((key) => (
          <span key={key} data-selected={skill === key} title={skills[key].description}>
            {skills[key].name}
          </span>
        ))}
      </div>
      <div className={css.track} role="group" aria-label={t("User turns", "用户轮次")}>
        {prompts.map((_, i) => {
          const probe = task.probes[i];
          return (
            <button
              key={i}
              onClick={() => setIndex(i)}
              aria-pressed={index === i}
              data-match={skill && probe?.skills.includes(skill)}
            >
              {probe?.variant === "contrast" ? t("Contrast", "最小对照") : i + 1}
            </button>
          );
        })}
      </div>
      {contrast && (
        <div className={css.compare}>
          <b>{t("After turn 10", "第 10 轮后")}</b>
          <span>{previous.validSkus.join(" / ") || "NONE"}</span>
          <ArrowRight size={16} />
          <span>{gold.validSkus.join(" / ") || "NONE"}</span>
        </div>
      )}
      <blockquote>{prompts[index]}</blockquote>
      {index > 0 && (
        <details key={index} className={css.prior}>
          <summary>
            {t("Earlier turns", "此前用户输入")} · {index}
          </summary>
          <ol>
            {prompts.slice(0, index).map((prompt, i) => (
              <li key={i}>{prompt}</li>
            ))}
          </ol>
        </details>
      )}
      {gold ? (
        <GoldDetail gold={gold} previous={previous} />
      ) : (
        <div className={css.rubric}>
          <h4>{t("Rubric focus", "评分重点")}</h4>
          <p>{task.rubric}</p>
          <p className={css.note}>
            {t(
              "Design coverage only. This task is outside Core 30.",
              "仅计入能力设计覆盖，未纳入核心 30 题的模型对照。",
            )}
          </p>
        </div>
      )}
    </article>
  );
}

function GoldDetail({ gold, previous }: { gold: Probe; previous?: Probe }) {
  const { locale, t } = useLocale();
  const skills = getSkills(locale);
  const labels = locale === "zh" ? zhTagLabels : tagLabels;
  const { maxPrice, tags } = gold.target;
  const old = previous?.target;
  const delta = old
    ? [
        ...(old.maxPrice === maxPrice ? [] : [`¥${old.maxPrice} → ¥${maxPrice}`]),
        ...old.tags.filter((tag) => !tags.includes(tag)).map((tag) => "− " + labels[tag]),
        ...tags.filter((tag) => !old.tags.includes(tag)).map((tag) => "+ " + labels[tag]),
      ]
    : [];
  return (
    <div className={css.gold}>
      <h4>{t("Gold answer & checks", "逐轮金标与验收点")}</h4>
      <p className={css.meta}>{gold.skills.map((key) => skills[key].name).join(" · ")}</p>
      {!!delta.length && (
        <p className={css.delta}>
          {t("Change", "本轮变动")} · {delta.join(" / ")}
        </p>
      )}
      <ul>
        {gold.checks.map((check) => (
          <li key={check}>{check}</li>
        ))}
      </ul>
      <details className={css.prior}>
        <summary>
          {t("Catalog evidence", "目录证据")} · {gold.catalog.length}
        </summary>
        {gold.catalog.map((item) => {
          const missing = tags.filter((tag) => !item.tags.includes(tag));
          const reasons = [
            ...(item.price > maxPrice ? [t("Over budget", "超预算")] : []),
            ...(missing.length
              ? [t("Missing ", "缺少") + missing.map((tag) => labels[tag]).join(t(", ", "、"))]
              : []),
          ];
          return (
            <div key={item.sku} className={css.item}>
              <div>
                <code>{item.sku}</code> · ¥{item.price}
                <p>{item.tags.map((tag) => labels[tag]).join(" · ")}</p>
              </div>
              {reasons.length ? (
                <span>{reasons.join(" / ")}</span>
              ) : (
                <b>
                  <Check size={14} /> {t("Eligible", "符合")}
                </b>
              )}
            </div>
          );
        })}
      </details>
    </div>
  );
}
