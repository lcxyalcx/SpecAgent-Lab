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
import { ModelMarks } from "./model-marks";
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
          `Turn 4 counts for ${Math.round(overall * 100)}%, turn 7 for ${Math.round(advanced * 100)}% and joint pass for ${Math.round(paired * 100)}%. Joint pass requires correct answers both before and after a single change at turn 10. We use the same weights for all 32 tasks and for each category’s four tasks.`,
          `第 4 轮通过率占 ${Math.round(overall * 100)}%，第 7 轮占 ${Math.round(advanced * 100)}%，末轮两题均对的比例占 ${Math.round(paired * 100)}%。每题改动第 10 轮的一项要求，让模型再答一次。修改前后都答对才算这组通过。共 32 题，每个品类 4 题，权重相同。`,
        )}
      </p>
      <p>
        <b>{t("Cross-store orders", "跨店组合采购")}</b>
        {t(
          "Select one item per group. Apply each store’s discount and fee once. Check the total price, combined load, latest arrival, store limits and compatibility. Return the best feasible bundle under the current priority, using its letters in group order, or NONE if no bundle qualifies.",
          "每组各选一件商品。各店分别计算满减和费用，总载荷取各项之和，整套到货时间以最晚到货的商品为准。按用户最新偏好选出满足全部条件的最佳组合，按组号顺序写出选项字母。无解时答 NONE。",
        )}
      </p>
      <p>
        <b>
          {t("Routing", "组合策略")} · {policyVersion}
        </b>
        {t(
          "Luna answers first. At turn 4 we keep any correctly formed bundle code, even if the bundle fails a constraint. NONE or a malformed code triggers the second model. At turn 7, turn 10 and the edit, the second model always answers independently. Only the original input is passed on. We grade the last answer and count truncation as a failure.",
          "Luna 先答。第 4 轮只检查组合码格式，不核对采购条件。返回 NONE 或组合码无效时，第二个模型才会重答。第 7 轮、第 10 轮和修改后的题目都由第二个模型独立重答。它只能看到题目，看不到首答。只评最终答案，截断算错。",
        )}
      </p>
      <p>
        <b>{t("Raw pass rate and efficiency", "等权通过率与效率")}</b>
        {t(
          `The raw pass rate counts all 128 decisions equally. Timing and cost always cover those 128 decisions. We use low reasoning effort, a ${frontierHeader.shape.maxTokens.value}-token completion limit including reasoning and up to 24 concurrent decisions. Times include all sequential calls and the network. Costs use standard API rates for all tokens without cache discounts. Neither affects the score.`,
          `等权通过率、耗时和费用均统计全部 128 轮，每轮权重相同。推理强度设为低，输出上限为 ${frontierHeader.shape.maxTokens.value} token（含推理），最多同时处理 24 轮。耗时含网络延迟和全部串行调用。费用按标准单价估算，不计缓存折扣。耗时和费用不影响得分。`,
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
                      `能力分按三项通过率加权计算。基础题占 ${Math.round(overall * 100)}%，进阶题占 ${Math.round(advanced * 100)}%，进阶题修改前后都答对的比例占 ${Math.round(paired * 100)}%。各品类沿用同一权重。耗时、费用不计入能力分。`,
                    )}
                  </p>
                  <p>
                    <b>{t("Challenge 30 · Volume orders", "进阶题 · 30 道批量采购任务")}</b>
                    {t(
                      "Each bulk order uses a single product. Models check tags, stock, discounts, shipping and delivery before choosing the cheapest or fastest eligible offer, or NONE. The advanced score covers 90 answers at turns 3, 5 and 8. Joint pass counts how often both answers are correct before and after an edit to turn 10, across 30 pairs.",
                      "整单只选一款商品。核对标签、库存和送达时限，按总货款计算一次满减，再加运费。根据用户要求，从符合条件的商品中选价格最低或到货最快的款式，无解时答 NONE。进阶通过率统计第 3、5、8 轮，共 90 轮。每题另设一道对照题，只改动第 10 轮的一项要求。统计修改前后都答对的比例，共 30 对。",
                    )}
                  </p>
                </>
              )}
              <p>
                {!legacy && (
                  <b>{t("Core 30 · Single-item orders", "基础题 · 30 道单件选购题")}</b>
                )}
                {t(
                  "Every model sees the same user history and full category catalog. An answer passes if it gives one eligible SKU or, when nothing matches, NONE. We rank languages, single models, teams and legacy runs separately.",
                  "各模型收到相同的逐轮要求和该品类的完整商品表。答出任一满足全部要求的商品编号即可通过，无解时只能答 NONE。中英文题、单模型、模型组合与历史批次分别排名。",
                )}
              </p>
              <p>
                {legacy
                  ? t(
                      "Overall covers 300 main turns. Joint pass counts how often both turn ten and the edited task pass, across 30 pairs.",
                      "基础题共 300 轮。每题另设一道对照题，只改动第 10 轮的一项要求。单独统计 30 对题中修改前后都答对的比例。",
                    )
                  : t(
                      "Core covers 300 main turns. We also change one requirement after turn ten in each task. Core joint pass is reported separately and does not enter the score.",
                      "基础题通过率按全部 300 轮计算。每题另设一道对照题，只改动第 10 轮的一项要求。修改前后都答对的比例单独统计，不计入能力分。",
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
                      `四款模型的推理强度均设为低，输出上限为 ${cap} token，含推理用量。基础题最多并发 16 个独立决策，进阶题最多并发 22 个。`,
                    )}
                  </p>
                  <p>
                    <b>
                      {t("Routing", "组合策略")} · {policyVersion}
                    </b>
                    {t(
                      "Single models answer once. In a team, Luna answers first. The second model answers independently from turn six onward, including the edit, or earlier if Luna returns anything other than a catalog SKU, including NONE. It sees the original input only. Routing never uses the answer key. We grade the last response and count truncated answers as failures.",
                      "单模型每轮独立回答一次。组合由 Luna 先答。前五轮中，首答为 NONE 或商品编号无效时，第二个模型才会重答。从第 6 轮起，第二个模型每轮都要重答，包括修改后的题目。重答时只能看到题目，路由也不会读取参考答案。只评最终答案，截断算错。",
                    )}
                  </p>
                  <p>
                    <b>{t("Time and cost", "耗时与费用")}</b>
                    {t(
                      `The current selection covers ${scoring.decisions} turns. We count all 300 Core main turns when Core has weight and all 150 Challenge turns when either advanced measure has weight. Times include the network, routing and sequential calls. Escalation counts turns with a second call. Estimated USD per 1,000 turns uses all measured tokens at standard rates without cache discounts. Actual charges may differ.`,
                      `当前统计 ${scoring.decisions} 轮。基础题权重高于 0 时，计入全部 300 轮基础题。任一进阶项权重高于 0 时，计入全部 150 轮进阶题。耗时包含网络、路由和串行调用。兜底率指调用第二个模型的轮次占比。以全部调用的实测 token 数按标准单价估算每千轮费用，不计缓存折扣，实际账单可能不同。`,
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
              "We rank complete runs before rounding scores. If two models tie for first, the next ranks third. Small gaps may reflect sampling variation.",
              "榜单只收录完整记录，按四舍五入前的得分排序。两款模型并列第一时，下一名排第三。小幅分差可能来自抽样波动。",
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
                  {t("Frontier answers", "跨店采购参考答案")} <Download size={14} />
                </a>
              </>
            ) : (
              <>
                <a download href={"/benchmark/inputs-" + language + ".jsonl"}>
                  {legacy ? t("Inputs", "模型输入") : t("Core inputs", "基础题输入")}{" "}
                  <Download size={14} />
                </a>
                <a download href={"/benchmark/gold-" + language + ".jsonl"}>
                  {legacy ? t("Answer keys", "参考答案") : t("Core answers", "基础题参考答案")}{" "}
                  <Download size={14} />
                </a>
                {!legacy && (
                  <>
                    <a download href={"/benchmark/challenge-inputs-" + language + ".jsonl"}>
                      {t("Challenge inputs", "进阶输入")} <Download size={14} />
                    </a>
                    <a download href={"/benchmark/challenge-gold-" + language + ".jsonl"}>
                      {t("Challenge answers", "进阶题参考答案")} <Download size={14} />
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
      name: row.frontier ? t("Raw pass rate", "等权通过率") : t("Core pass rate", "基础题通过率"),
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
        {t(" alone · Same weights", " 单独作答的结果（相同权重）")}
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
        [t("Raw pass rate", "等权通过率"), display(row.frontier.raw, "raw")],
        [t("Turn 10", "第 10 轮"), display(row.frontier.t10, "t10")],
        [t("Edit", "修改后"), display(row.frontier.contrast, "contrast")],
        [t("Match", "有解时选对"), display(row.solvable, "solvable")],
        [t("No match", "无解时答对"), display(row.abstain, "abstain")],
        [t("Calls/turn", "平均每轮调用次数"), display(row.live!.calls, "calls")],
      ]
    : [
        [
          row.live ? t("Core", "基础题") : t("Overall", "基础题通过率"),
          display(row.overall, "overall"),
        ],
        [t("T1–5", "前五轮"), display(row.early, "early")],
        [t("T6–10", "后五轮"), display(row.late, "late")],
        [
          row.live ? t("Core joint", "两题均对") : t("Joint pass", "两题均对"),
          display(row.joint, "joint"),
        ],
        [t("Match", "有解时选对"), display(row.solvable, "solvable")],
        [t("No match", "无解时答对"), display(row.abstain, "abstain")],
      ];
  return (
    <Dialog>
      <DialogTrigger className={styles.model} aria-label={t("Inspect ", "查看 ") + entry.name}>
        <ModelMarks name={entry.name} />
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
        <DialogTitle className={styles.modelHeading}>
          <ModelMarks name={entry.name} />
          {entry.name}
        </DialogTitle>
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
              : t("Core 30 diagnostics", "基础题分项")}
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
            {t("Jointly correct pairs", "末轮两题均对")} {Math.round(row.frontier.paired * 32)}/32
          </p>
        ) : (
          <p>
            {t("Core turns passed", "基础题答对")} {Math.round(row.overall * 300)}/300 ·{" "}
            {t("Core pairs passed", "两题均对")} {Math.round(row.joint * 30)}/30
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
                ? t("Core traces", "基础题记录")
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
