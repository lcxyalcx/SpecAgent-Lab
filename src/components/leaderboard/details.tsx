import Link from "next/link";
import { ArrowUpRight, BookOpenText, ChevronRight, Download } from "lucide-react";
import { useLocale } from "@/components/locale";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { Locale } from "@/lib/locale";
import { cap, labelFor, models, policyVersion, prices, protocol } from "@/lib/suite/current";
import { challengeHeader, frontierHeader } from "@/lib/suite/current-record";
import type { LeaderRow } from "@/lib/suite/leaderboard";
import { CallEvidence } from "./call-evidence";
import { cloud, display, type Series } from "./labels";
import { Breakdown, type Scoring } from "./weighting";
import styles from "./leaderboard.module.css";

function FrontierRules({ scoring }: { scoring: Scoring }) {
  const { t } = useLocale();
  const { overall, advanced, paired } = scoring.values;
  return (
    <>
      <p>
        <b>{t("Ability score · 100 points", "能力分 · 满分 100 分")}</b>
        {t(
          `Turn 4 counts for ${Math.round(overall * 100)}%, turn 7 for ${Math.round(advanced * 100)}% and joint pass for ${Math.round(paired * 100)}%. We change one requirement after turn 10. Joint pass requires both answers to be correct. Each component covers 32 tasks. Each category uses four tasks with the same weights.`,
          `第 4 轮通过率占 ${Math.round(overall * 100)}%，第 7 轮占 ${Math.round(advanced * 100)}%，末轮双过占 ${Math.round(paired * 100)}%。第 10 轮之后只改一个条件，两次都答对才算双过。三项各评 32 题。每个品类 4 题，沿用相同权重。`,
        )}
      </p>
      <p>
        <b>{t("Cross-store orders", "跨店组合采购")}</b>
        {t(
          "Select one item per group. Apply each store’s discount and fee once. Check the total price, combined load, latest arrival, store limits and compatibility. Return the best feasible bundle under the current priority, using its letters in group order, or NONE if no bundle qualifies.",
          "每组商品各选一项。各店分别计算满减和费用，再核对总价、总载荷、最晚到货时间、店铺限制和兼容条件。按最新优先级选最优可行组合，按组号顺序连接字母作为组合码。无解答 NONE。",
        )}
      </p>
      <p>
        <b>
          {t("Routing", "组合策略")} · {policyVersion}
        </b>
        {t(
          "Luna answers first. At turn 4 we keep any correctly formed bundle code, even if the bundle fails a constraint. NONE or a malformed code triggers the second model. At turn 7, turn 10 and the edit, the second model always answers independently. Only the original input is passed on. We grade the last answer and count truncation as a failure.",
          "Luna 先答。第 4 轮若返回目录中的组合码，即使违反条件也保留。若返回 NONE 或无效组合码，交给第二个模型。第 7 轮、第 10 轮和改题均由第二个模型独立重答。它只看原始输入。按最终回答评分，截断计为失败。",
        )}
      </p>
      <p>
        <b>{t("Raw pass rate and efficiency", "原始通过率与效率")}</b>
        {t(
          `The raw pass rate counts all 128 decisions equally. Timing and cost always cover those 128 decisions. We use low reasoning effort, a ${frontierHeader.shape.maxTokens.value}-token completion limit including reasoning and up to 24 concurrent decisions. Times include all sequential calls and the network. Costs use standard API rates for all tokens without cache discounts. Neither affects the score.`,
          `原始通过率按全部 128 轮等权计算。耗时和费用也始终统计这 128 轮。推理强度为 low，含推理在内输出上限为 ${frontierHeader.shape.maxTokens.value} token，最多并发 24 个决策。耗时含网络及全部串行调用，费用按全部 token 和标准单价估算，不计缓存折扣。二者不计入能力分。`,
        )}
      </p>
    </>
  );
}

export function Rules({
  language,
  legacy,
  scoring,
}: {
  language: Locale;
  legacy: boolean;
  scoring: Scoring;
}) {
  const { locale, t } = useLocale();
  const { overall, advanced, paired } = scoring.values;
  return (
    <Dialog>
      <DialogTrigger className={styles.action}>
        <BookOpenText size={16} />
        {t("How we rank", "排名规则")}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]">
        <DialogTitle>{t("How we rank", "排名规则")}</DialogTitle>
        <DialogDescription>
          {scoring.frontier
            ? "Frontier 32 · " + frontierHeader.shape.protocolVersion.value
            : legacy
              ? "Core 30 · sku-replay-v1"
              : `Core 30 · ${protocol} / Challenge 30 · ${challengeHeader.shape.protocolVersion.value}`}
        </DialogDescription>
        <div className={styles.notes}>
          {scoring.frontier ? (
            <FrontierRules scoring={scoring} />
          ) : (
            <>
              {!legacy && (
                <>
                  <p>
                    <b>{t("Ability score · 100 points", "能力分 · 满分 100 分")}</b>
                    {t(
                      `We multiply the three pass rates by their weights and sum the points. Your current weights are ${Math.round(overall * 100)}% Core, ${Math.round(advanced * 100)}% Advanced and ${Math.round(paired * 100)}% Joint pass. Categories use the same weights. Cost and speed carry no points.`,
                      `三项通过率按权重折算为分数后相加。当前原主测占 ${Math.round(overall * 100)}%，进阶占 ${Math.round(advanced * 100)}%，进阶双过占 ${Math.round(paired * 100)}%。各品类沿用同一权重。耗时、费用不计入能力分。`,
                    )}
                  </p>
                  <p>
                    <b>{t("Challenge 30 · Volume orders", "进阶题 · 30 道批量采购任务")}</b>
                    {t(
                      "Each order requires one SKU. Check tags, stock and delivery. Apply any qualifying discount once to the subtotal, then add shipping once. Select the cheapest or fastest eligible offer as requested, or NONE. Advanced covers turns 3, 5 and 8 across 90 decisions. Joint pass requires a correct answer both at turn ten and after one edit, across 30 pairs.",
                      "整单只选一款商品。核对标签、库存和送达时限，单价乘数量达到门槛时减免一次，再加一次运费。按当前要求选预算内最便宜或最快的合格款，无解答 NONE。进阶通过率统计第 3、5、8 轮，共 90 轮。进阶双过统计第十轮及其改题均正确的比例，共 30 对。",
                    )}
                  </p>
                </>
              )}
              <p>
                {!legacy && (
                  <b>{t("Core 30 · Single-item orders", "原主测 · 30 道单件购物任务")}</b>
                )}
                {t(
                  "Every model sees the same user history and full category catalog. An answer passes if it gives one eligible SKU or, when nothing matches, NONE. We rank languages, single models, teams and legacy runs separately.",
                  "模型看到相同的用户历史和完整品类目录。答出任一满足全部要求的商品编号即可通过，无解时只能答 NONE。中英文题、单模型、模型组合与历史批次分别排名。",
                )}
              </p>
              <p>
                {legacy
                  ? t(
                      "Overall covers 300 main turns. Joint pass counts how often both turn ten and the edited task pass, across 30 pairs.",
                      "主测通过率基于 300 个回合。每题第十轮后只改一个条件，单独统计 30 对题中第十轮和改题都答对的比例。",
                    )
                  : t(
                      "Core covers 300 main turns. We also change one requirement after turn ten in each task. Core joint pass is reported separately and does not enter the score.",
                      "原主测通过率基于 300 个回合。每题第十轮后只改一个条件，原对照双过率单独统计，不计入能力分。",
                    )}
              </p>
              {legacy && (
                <p>
                  {t(
                    "The local models ran on an RTX 5060. We count only the original 4B run. API times include network and service latency, with up to four requests in flight. Compare speed within one runtime.",
                    "本地模型运行于 RTX 5060，4B 只计原始批次一次。云端计时含网络和服务端耗时，最多四个请求并发。建议在同一运行环境中比较速度。",
                  )}
                </p>
              )}
              {!legacy && (
                <>
                  <p>
                    {t(
                      `All four models use low reasoning effort and a ${cap}-token completion limit including reasoning. We ran up to 16 independent decisions concurrently on Core and 22 on Challenge.`,
                      `四款模型的推理强度均为 low，输出上限为 ${cap} token，含推理用量。原主测最多并发 16 个独立决策，进阶题最多并发 22 个。`,
                    )}
                  </p>
                  <p>
                    <b>
                      {t("Routing", "组合策略")} · {policyVersion}
                    </b>
                    {t(
                      "Single models answer once. In a team, Luna answers first. The second model answers independently from turn six onward, including the edit, or earlier if Luna returns anything other than a catalog SKU, including NONE. It sees the original input only. Routing never uses the answer key. We grade the last response and count truncated answers as failures.",
                      "单模型每轮独立回答一次。组合中 Luna 先答。第 6 轮起（含改题），以及前五轮未输出目录内商品编号时（含 NONE），第二个模型只看原始输入，独立重答一次。切换不使用金标，以最后一次回答评分，最终回答被截断计为失败。",
                    )}
                  </p>
                  <p>
                    <b>{t("Time and cost", "耗时与费用")}</b>
                    {t(
                      `The current selection covers ${scoring.decisions} turns. We count all 300 Core main turns when Core has weight and all 150 Challenge turns when either advanced measure has weight. Times include the network, routing and sequential calls. Escalation counts turns with a second call. Estimated USD per 1,000 turns uses all measured tokens at standard rates without cache discounts. Actual charges may differ.`,
                      `当前统计 ${scoring.decisions} 轮。原主测有权重时计入原主测 300 轮，任一进阶项有权重时计入全部进阶 150 轮。耗时包含网络、路由和串行调用。升级率表示调用第二个模型的回合占比。以全部调用的实测 token 数按标准单价估算每千轮费用，不计缓存折扣，实际账单可能不同。`,
                    )}
                  </p>
                </>
              )}
            </>
          )}
          {!legacy && (
            <table className={styles.prices}>
              <caption>{t("USD per million tokens", "每百万 token 单价（美元）")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("Model", "模型")}</th>
                  <th scope="col">{t("Input", "输入")}</th>
                  <th scope="col">{t("Output", "输出")}</th>
                </tr>
              </thead>
              <tbody>
                {models.map((model) => (
                  <tr key={model}>
                    <th scope="row">{labelFor(model)}</th>
                    <td>{prices[model].input.toFixed(2)}</td>
                    <td>{prices[model].output.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p>
            {t(
              "We rank complete runs by unrounded scores. Exact ties share a place and skip the next rank. Small gaps may be sampling noise.",
              "仅收录完整实测，按未舍入值排序。同分并列，后续名次顺延。小差异可能源于抽样波动。",
            )}
          </p>
          <div className={styles.links}>
            {!legacy && (
              <a
                href={`https://github.com/lcxyalcx/SpecAgent-Lab/blob/main/docs/${locale === "zh" ? "zh/" : ""}leaderboard.md`}
                target="_blank"
                rel="noreferrer"
              >
                {t("Score gaps and intervals", "分差与置信区间")} <ArrowUpRight size={14} />
              </a>
            )}
            {!legacy && (
              <a
                href="https://developers.openai.com/api/docs/pricing"
                target="_blank"
                rel="noreferrer"
              >
                {t("OpenAI pricing", "OpenAI 定价")} <ArrowUpRight size={14} />
              </a>
            )}
            <a download href={"/benchmark/README" + (locale === "zh" ? ".zh-CN" : "") + ".md"}>
              {t("Dataset guide", "题集说明")} <Download size={14} />
            </a>
            {scoring.frontier ? (
              <>
                <a download href={"/benchmark/frontier-inputs-" + language + ".jsonl"}>
                  {t("Frontier inputs", "跨店采购输入")} <Download size={14} />
                </a>
                <a download href={"/benchmark/frontier-gold-" + language + ".jsonl"}>
                  {t("Frontier answers", "跨店采购金标")} <Download size={14} />
                </a>
              </>
            ) : (
              <>
                <a download href={"/benchmark/inputs-" + language + ".jsonl"}>
                  {legacy ? t("Inputs", "模型输入") : t("Core inputs", "原主测输入")}{" "}
                  <Download size={14} />
                </a>
                <a download href={"/benchmark/gold-" + language + ".jsonl"}>
                  {legacy ? t("Answer keys", "验收金标") : t("Core answers", "原主测金标")}{" "}
                  <Download size={14} />
                </a>
                {!legacy && (
                  <>
                    <a download href={"/benchmark/challenge-inputs-" + language + ".jsonl"}>
                      {t("Challenge inputs", "进阶输入")} <Download size={14} />
                    </a>
                    <a download href={"/benchmark/challenge-gold-" + language + ".jsonl"}>
                      {t("Challenge answers", "进阶金标")} <Download size={14} />
                    </a>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Comparison({ row, reference }: { row: LeaderRow; reference: LeaderRow }) {
  const { t } = useLocale();
  if (!row.live || !reference.live) return null;
  const deltas = [
    {
      name: t("Ability score", "能力分"),
      value: Number(
        ((row.score ?? row.overall * 100) - (reference.score ?? reference.overall * 100)).toFixed(
          2,
        ),
      ),
      format: (v: number) => v.toFixed(2) + t(" pts", " 分"),
      lower: false,
    },
    {
      name: row.frontier ? t("Raw pass rate", "原始通过率") : t("Core pass rate", "原主测通过率"),
      value: Number(((row.overall - reference.overall) * 100).toFixed(1)),
      format: (v: number) => v.toFixed(1) + t(" pp", " 个百分点"),
      lower: false,
    },
    {
      name: t("Mean time", "平均耗时"),
      value: Math.round(row.latency - reference.latency),
      format: (v: number) => display(v, "latency"),
      lower: true,
    },
    {
      name: t("Cost / 1k turns", "每千轮费用"),
      value: Number((row.live.cost - reference.live.cost).toFixed(2)),
      format: (v: number) => display(v, "cost"),
      lower: true,
    },
  ];
  return (
    <section className={styles.comparison}>
      <h3>
        {t("Team vs. ", "对比 ")}
        {reference.live.label}
        {t(" alone · Same weights", " 单独运行 · 同权重")}
      </h3>
      <dl className={styles.stats}>
        {deltas.map(({ name, value, format, lower }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd data-improved={value === 0 ? undefined : lower ? value < 0 : value > 0}>
              {value === 0 ? "" : value > 0 ? "+" : "−"}
              {format(Math.abs(value))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Model({
  row,
  entry,
  labels,
  reference,
  scoring,
  language,
}: {
  row: LeaderRow;
  entry: Series;
  labels: Record<string, string>;
  reference?: LeaderRow;
  scoring: Scoring;
  language: Locale;
}) {
  const { t } = useLocale();
  const stats = row.frontier
    ? [
        [t("Raw pass rate", "原始通过率"), display(row.frontier.raw, "raw")],
        [t("Turn 10", "第 10 轮"), display(row.frontier.t10, "t10")],
        [t("Edit", "改题"), display(row.frontier.contrast, "contrast")],
        [t("Match", "有解选对"), display(row.solvable, "solvable")],
        [t("No match", "无解拒荐"), display(row.abstain, "abstain")],
        [t("Calls/turn", "每轮调用"), display(row.live!.calls, "calls")],
      ]
    : [
        [
          row.live ? t("Core", "原主测") : t("Overall", "主测通过率"),
          display(row.overall, "overall"),
        ],
        [t("T1–5", "前五轮"), display(row.early, "early")],
        [t("T6–10", "后五轮"), display(row.late, "late")],
        [
          row.live ? t("Core joint", "原对照双过") : t("Joint pass", "对照双过"),
          display(row.joint, "joint"),
        ],
        [t("Match", "有解选对"), display(row.solvable, "solvable")],
        [t("No match", "无解拒荐"), display(row.abstain, "abstain")],
      ];
  return (
    <Dialog>
      <DialogTrigger className={styles.model} aria-label={t("Inspect ", "查看 ") + entry.name}>
        <span>
          <b>{entry.name}</b>
          <ChevronRight size={14} />
        </span>
        <small>
          {cloud(row) ? "OpenAI API" : t("Local", "本地")}
          {entry.detail && " · " + entry.detail}
        </small>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]">
        <DialogTitle className="pr-5 leading-snug">{entry.name}</DialogTitle>
        <DialogDescription className="break-all">
          {row.model} · {row.createdAt.slice(0, 10)}
        </DialogDescription>
        <Breakdown row={row} scoring={scoring} />
        {reference && <Comparison row={row} reference={reference} />}
        {row.live && <CallEvidence row={row} language={language} />}
        {row.live && (
          <h3 className="-mb-2 font-semibold">
            {row.frontier
              ? t("All 128 decisions", "全部 128 轮决策")
              : t("Core 30 diagnostics", "原主测分项")}
          </h3>
        )}
        <dl className={styles.stats}>
          {stats.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <section className={styles.modelDetail}>
          <h3>
            {row.score == null
              ? t("Pass rate by category", "各品类通过率")
              : t("Weighted pass rate by category", "各品类加权通过率")}
          </h3>
          {Object.entries(row.categories)
            .sort((a, b) => b[1] - a[1])
            .map(([code, rate]) => (
              <div key={code}>
                <span>{labels[code]}</span>
                <span aria-hidden className={styles.track}>
                  <i style={{ width: rate * 100 + "%", backgroundColor: entry.color }} />
                </span>
                <strong>{display(rate, "overall")}</strong>
              </div>
            ))}
        </section>
        {row.frontier ? (
          <p>
            {t("Correct answers", "答对")} {Math.round(row.frontier.raw * 128)}/128 ·{" "}
            {t("Jointly correct pairs", "末轮双过")} {Math.round(row.frontier.paired * 32)}/32
          </p>
        ) : (
          <p>
            {t("Core turns passed", "原主测答对")} {Math.round(row.overall * 300)}/300 ·{" "}
            {t("Core pairs passed", "原对照双过")} {Math.round(row.joint * 30)}/30
          </p>
        )}
        <p className="text-xs text-stone-600">
          {row.live ? (
            <>
              {t("Truncated final answers", "最终回答被截断")} {row.live.truncated}/
              {scoring.decisions} ·{" "}
              {t(
                "The download includes all single and team traces for this language.",
                "下载文件含该语言的全部单模型与组合调用记录。",
              )}
            </>
          ) : (
            <>
              {t("This model is the ", "该模型在原始配对文件中对应 ")}
              <code>{row.size === "4B" || row.size === "mini" ? "large" : "small"}</code>
              {t(" entry in the paired file.", " 字段。")}
            </>
          )}
        </p>
        <div className={styles.links}>
          <a href={"/benchmark/" + row.file} download>
            <Download size={15} />
            {row.frontier
              ? t("Frontier traces", "跨店采购记录")
              : row.live
                ? t("Core traces", "原主测记录")
                : t("Download raw run", "下载实测记录")}
          </a>
          {row.weighted && (
            <a download href={"/benchmark/" + row.weighted.file}>
              <Download size={15} /> {t("Challenge traces", "进阶记录")}
            </a>
          )}
          {row.frontier ? (
            <a download href={"/benchmark/frontier-inputs-" + language + ".jsonl"}>
              <Download size={15} />
              {t("Frontier inputs", "跨店采购输入")}
            </a>
          ) : (
            <Link href="/suite">
              {t("Explore tasks", "查看题目")} <ArrowUpRight size={15} />
            </Link>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
