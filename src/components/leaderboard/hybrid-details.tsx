import { useLocale } from "@/components/locale";
import type { RouteRow } from "@/lib/suite/adaptive-types";
import styles from "./leaderboard.module.css";
import s from "./result-notes.module.css";
import { More } from "./result-notes";
import css from "./adaptive.module.css";

export function HybridRules({ openai }: { openai: boolean }) {
  const { t } = useLocale();
  return (
    <>
      {openai && (
        <More title={t("OpenAI teams", "OpenAI 组合")}>
          <p>
            {t(
              "V1 gives Luna the full history at every level. If it returns NONE, an unfinished answer or an invalid or infeasible choice, the second model answers the same request independently. The check accepts any feasible choice, even when a better one exists.",
              "约束检查（V1）在三档题上都由 Luna 根据逐轮要求先答。回答完整、编号有效且满足硬性条件就采纳，即使还有更好的选择。首答为 NONE 或未通过检查时，第二个模型根据相同的输入独立重答一次。",
            )}
          </p>
          <p>
            {t(
              "In Luna Hybrid, Luna gets full L1 and L3 requests and compact L2 requests. Only L3 answers are checked for feasibility and optimality. If one fails, Sol retries once with the original request and the nine-pair reminder.",
              "混合路由也由 Luna 先答。L1 和 L3 使用逐轮要求，L2 使用最终条件。只有 L3 复核首答是否满足条件、是否最优。复核未通过时，Sol 收到逐轮要求和核对九种组合的提示，独立重答一次。",
            )}
          </p>
        </More>
      )}
      <More title={t("Qwen and GLM · Mixed input and Hybrid", "Qwen 与 GLM 的混合路由")}>
        <p>
          {t(
            "Both policies send full L1 requests and compact L2 requests straight to Qwen3.8-Max. GLM-5.2 gets the full L3 history. Mixed input accepts its answer. Hybrid checks it and, if needed, asks Max once with the original request and a reminder to review all nine bundles. Max never sees the draft or a reference answer. Its answer is checked for the record and stands as submitted.",
            "两组都由 Qwen3.8-Max 回答 L1 和 L2，GLM-5.2 回答 L3。L1 和 L3 使用逐轮要求，L2 使用最终条件。区别在于是否复核 L3 的回答。复核未通过时，Max 根据逐轮要求和核对九种组合的提示独立重答一次，看不到首答和参考答案。系统会再次检查，但直接按重答结果计分。",
          )}
        </p>
      </More>
      <More title={t("Earlier policies", "沿用 Route 120 的方案")}>
        <p>
          {t(
            "Level only uses Max on L1 and L2, then GLM-5.2 on L3. Adaptive also sends L1 capacity changes to AirX first, with Max as fallback for incomplete, infeasible or suboptimal answers. Both policies run again with original and compact inputs.",
            "按难度分配时，Max 回答 L1 和 L2，GLM-5.2 回答 L3。自适应路由在此基础上把 L1 中修改容量要求的题先交给 AirX。首答不完整、不满足条件或存在更优选择时，由 Max 兜底。两种方案都用新题测试了“逐轮要求”和“最终条件”。",
          )}
        </p>
      </More>
      <More title={t("Paired 95% intervals", "95% 配对置信区间")}>
        <p>
          {t(
            "We resample whole orders 20,000 times within level and language, keeping all runs paired. The three main comparisons test the original Qwen and GLM Hybrid against GLM-5.2 with full history, compact Level only and compact Adaptive. All other comparisons and subsets are exploratory. Intervals are unadjusted for multiple comparisons.",
            "按难度和语言分层，以题为单位重复抽样 20,000 次，保留同一题上所有模型和组合的三次作答。首批实验将 Qwen 和 GLM 的 L3 复核方案与三组结果对比。GLM-5.2 单独作答时使用逐轮要求，按难度分配和自适应路由都使用最终条件。其他比较仅供探索，置信区间未做多重比较校正。",
          )}
        </p>
      </More>
    </>
  );
}

export function HybridBreakdown({ row, fallback }: { row: RouteRow; fallback: number }) {
  const { t } = useLocale();
  const failed = fallback - (row.fallbackPass ?? 0);
  const values = [
    [
      t("Checks per decision", "检查耗时（每次决策）"),
      row.checkMs === undefined ? "—" : row.checkMs.toFixed(4) + " ms",
    ],
    [
      t("Fallback per decision", "兜底耗时（每次决策）"),
      row.fallbackMs === undefined ? "—" : row.fallbackMs.toFixed(2) + " ms",
    ],
    [
      t("Fallback USD / 1k", "每千次决策的兜底费用"),
      row.fallbackCost === undefined ? "—" : "$" + row.fallbackCost.toFixed(4),
    ],
    [
      t("Correct after fallback", "兜底答对次数 / 兜底次数"),
      fallback === 0 || row.fallbackPass === undefined ? "—" : row.fallbackPass + " / " + fallback,
    ],
  ];
  return (
    <div className={css.breakdown + " " + s.breakdown}>
      <dl>
        {values.map(([label, v]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {failed > 0 && row.fallbackFalseNone !== undefined && (
        <p>
          {t(
            `Of ${failed} incorrect fallback answers, ${row.fallbackFalseNone} returned NONE despite a valid choice.`,
            `兜底模型答错 ${failed} 次，其中 ${row.fallbackFalseNone} 次把有解的题判为无解。`,
          )}
        </p>
      )}
      <p>
        {t(
          "Figures are averaged over all decisions and included in totals. Local time includes checks.",
          "检查和兜底开销按全部决策分摊，已计入总耗时和总费用。检查时间属于本地处理时间。",
        )}
      </p>
    </div>
  );
}

export function HybridRoutes({
  row,
  count,
  l3Count,
  title,
}: {
  row: RouteRow;
  count: number;
  l3Count: number;
  title: string;
}) {
  const { t } = useLocale();
  const escalated = Math.round((row.escalation * count) / 100);
  const luna = row.id === "luna-hybrid";
  const direct = luna ? "Luna" : "Max";
  const checked = luna ? "Luna" : "GLM-5.2";
  const fallback = luna ? "Sol" : "Max";
  const paths = [
    [t(`${direct} direct · L1/L2`, `L1、L2 · ${direct} 直接作答`), count - l3Count],
    [t(`${checked} accepted · L3`, `L3 · 采纳 ${checked} 首答`), l3Count - escalated],
    [t(`${checked} → ${fallback} fallback`, `L3 · ${fallback} 兜底`), escalated],
  ] as const;
  return (
    <section id="hybrid-routes" className={styles.trends + " " + s.panel}>
      <h2>{t("Checks and fallback", "复核与兜底开销")}</h2>
      <p>
        {t(row.name, luna ? "Luna → Sol · 混合路由" : "混合路由 · L3 复核")} · {title} · {t(`${count} decisions`, `${count} 次决策`)}
      </p>
      <div className={css.bar + " " + s.split} aria-hidden>
        {paths.map(([name, n]) => (
          <i key={name} style={{ width: (100 * n) / count + "%" }} />
        ))}
      </div>
      <dl className={css.key + " " + css.three}>
        {paths.map(([name, n]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {n} <small>{((100 * n) / count).toFixed(2)}%</small>
            </dd>
          </div>
        ))}
      </dl>
      <HybridBreakdown row={row} fallback={escalated} />
      <div className={s.pair}>
        <More title={t("Input by level", "各档由谁作答？")}>
          <p>
            {luna
              ? t(
                  "Luna answers every order first. It gets full L1 and L3 requests and compact L2 requests. Only L3 answers go through verification.",
                  "Luna 负责所有首答。L1 和 L3 使用逐轮要求，L2 使用最终条件。只有 L3 需要复核，未通过时由 Sol 兜底。",
                )
              : t(
                  "Max answers L1 with the full history and L2 with compact input. GLM-5.2 gets the full L3 order. Choose Mixed input above to compare this same routing without verification or fallback.",
                  "Max 回答 L1 和 L2，分别使用逐轮要求和最终条件。GLM-5.2 根据逐轮要求回答 L3。上方选择“混合路由 · 不复核”，可查看同一分配方案取消复核和兜底后的表现。",
                )}
          </p>
        </More>
        <More title={t("L3 retry rules", "L3 何时需要重答？")}>
          <p>
            {t(
              `The checker tests combinations against capacity, budget, delivery limits and excluded stores, charging shipping once per store. It checks priorities and tie breaks. NONE passes only if no pair qualifies. If the draft fails, ${fallback} answers independently once. We score that answer as submitted.`,
              `系统核对容量、预算、到货期限和排除的店铺，同店只算一次运费。再按用户的排序规则检查所选组合是否为九种组合中的最优解。只有全部不符合条件时才接受 NONE。首答未通过复核时，${fallback} 独立重答一次，按重答结果计分。`,
            )}
          </p>
        </More>
      </div>
    </section>
  );
}
