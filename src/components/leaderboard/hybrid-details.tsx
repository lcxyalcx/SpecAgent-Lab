import { useLocale } from "@/components/locale";
import type { RouteRow } from "@/lib/suite/adaptive-types";
import styles from "./leaderboard.module.css";
import css from "./adaptive.module.css";

export function HybridRules() {
  const { t } = useLocale();
  return (
    <>
      <p>
        <b>{t("Mixed input and Hybrid", "混合输入与质检")}</b>
        {t(
          "Both policies send full L1 requests and compact L2 requests straight to Qwen3.8-Max. GLM-5.2 gets the full L3 history. Mixed input accepts its answer. Hybrid checks it and, if needed, asks Max once with the original request and a reminder to review all nine bundles. Max never sees the draft or a reference answer. Its answer is checked for the record and stands as submitted.",
          "两组都由 Qwen3.8-Max 直答 L1 原文和 L2 精简题，L3 原文交给 GLM-5.2。无质检组直接采纳。质检组只检查 L3，未通过时由 Max 独立重答一次。Max 收到完整原文及核对九种组合的提示，看不到首答和参考答案。终答再检查一次，只记录结果，不改写。",
        )}
      </p>
      <p>
        <b>{t("Earlier policies", "上一轮方案")}</b>
        {t(
          "Level only uses Max on L1 and L2, then GLM-5.2 on L3. Adaptive also sends L1 capacity changes to AirX first, with Max as fallback for incomplete, infeasible or suboptimal answers. Both policies run again with original and compact inputs.",
          "仅按难度分配时，L1、L2 用 Max，L3 用 GLM-5.2。自适应版在 L1 修改容量时先问 AirX，回答不完整、不符合条件或存在更优选择时由 Max 兜底。两种方案都在本批新题上分别重测原文和精简版。",
        )}
      </p>
      <p>
        <b>{t("Paired 95% intervals", "配对 95% 区间")}</b>
        {t(
          "We resample whole orders 20,000 times within level and language, keeping all runs paired. The three main comparisons test Hybrid against GLM-5.2 with full history, compact Level only and compact Adaptive. Other comparisons and subsets are exploratory. Intervals are unadjusted for multiple comparisons.",
          "按难度和语言分层，整题重采样 20,000 次，保留同一题的全部配置和复测。主对照为 GLM-5.2 原文、仅按难度分配精简版和自适应路由精简版。其他对照和分组仅供探索。区间未做多重比较校正。",
        )}
      </p>
    </>
  );
}

export function HybridBreakdown({ row, fallback }: { row: RouteRow; fallback: number }) {
  const { t } = useLocale();
  const failed = fallback - (row.fallbackPass ?? 0);
  const values = [
    [
      t("Checks per decision", "质检耗时 / 次"),
      row.checkMs === undefined ? "—" : row.checkMs.toFixed(4) + " ms",
    ],
    [
      t("Fallback per decision", "兜底耗时 / 次"),
      row.fallbackMs === undefined ? "—" : row.fallbackMs.toFixed(2) + " ms",
    ],
    [
      t("Fallback USD / 1k", "兜底美元 / 千次"),
      row.fallbackCost === undefined ? "—" : "$" + row.fallbackCost.toFixed(4),
    ],
    [
      t("Correct after fallback", "兜底答对次数"),
      fallback === 0 || row.fallbackPass === undefined ? "—" : row.fallbackPass + " / " + fallback,
    ],
  ];
  return (
    <div className={css.breakdown}>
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
            `兜底后仍有 ${failed} 次答错，其中 ${row.fallbackFalseNone} 次把有解的题判为无解。`,
          )}
        </p>
      )}
      <p>
        {t(
          "Time and cost are spread over all decisions in this view and already included in the totals. Checks are part of local time.",
          "耗时和费用按当前范围内的全部决策分摊，均已计入总数。质检耗时包含在本地处理时间内。",
        )}
      </p>
    </div>
  );
}

export function HybridRoutes({
  row,
  count,
  title,
}: {
  row: RouteRow;
  count: number;
  title: string;
}) {
  const { t } = useLocale();
  const escalated = Math.round((row.escalation * count) / 100);
  const paths = [
    [t("Max direct", "Max 直答"), row.first["Qwen3.8-Max"]],
    [t("GLM-5.2 accepted", "采纳 GLM-5.2"), row.first["GLM-5.2"] - escalated],
    [t("GLM-5.2 → Max fallback", "GLM-5.2 → Max 兜底"), escalated],
  ] as const;
  return (
    <section id="hybrid-routes" className={styles.trends}>
      <h2>{t("How much do checks and fallback add?", "质检与兜底花了多少？")}</h2>
      <p>
        Hybrid · {title} · {t(`${count} decisions`, `${count} 次决策`)}
      </p>
      <div className={css.bar} aria-hidden>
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
      <div className={css.notes}>
        <div>
          <h3>{t("Which input each model sees", "各档模型与输入")}</h3>
          <p>
            {t(
              "Max answers L1 with the full history and L2 with compact input. GLM-5.2 gets the full L3 order. Choose Mixed input above to compare this same routing without verification or fallback.",
              "L1 用原文，L2 用精简输入，均由 Max 直答。L3 原文交给 GLM-5.2。上方选择“混合输入 · 无质检”可对比相同分配方式下取消质检和兜底后的表现。",
            )}
          </p>
        </div>
        <div>
          <h3>{t("When Max retries an L3 order", "L3 何时由 Max 重答")}</h3>
          <p>
            {t(
              "The checker tests combinations against capacity, budget, delivery limits and excluded stores, charging shipping once per store. It checks priorities and tie breaks. NONE passes only if no pair qualifies. If the draft fails, Max answers independently once. We record the final check without changing the answer.",
              "逐对核对容量、预算、时限和禁店，同店运费只计一次。再按指定优先级和并列规则检查，所有组合均不符合条件才接受 NONE。首答未通过时由 Max 独立重答一次，终答检查只记录结果。",
            )}
          </p>
        </div>
      </div>
    </section>
  );
}
