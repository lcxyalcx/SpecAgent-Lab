"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowDownToLine,
  ChartNoAxesCombined,
  ChevronDown,
  Files,
  GitCompareArrows,
  Library,
  LoaderCircle,
  ScanSearch,
  UsersRound,
} from "lucide-react";
import { useLocale } from "@/components/locale";
import { readRun } from "@/lib/suite/record";
import type { SuiteRun } from "@/lib/suite/types";
import { datasetVersion } from "@/lib/suite/protocol";
import { Analysis } from "./analysis";
import { Coverage } from "./coverage";
import { JudgeLab } from "./judge-lab";
import css from "./suite.module.css";

const views = [
  ["coverage", "Tasks & answers", "题目与答案", Library],
  ["profiles", "Model comparison", "模型对比", ChartNoAxesCombined],
  ["failures", "Error analysis", "错误分析", ScanSearch],
  ["judge", "Judge Lab", "Judge Lab 盲评", UsersRound],
  ["release", "Release check", "上线检查", GitCompareArrows],
] as const;

type Source = { run: SuiteRun; name: string };
function ImportRun({
  baseline,
  value,
  change,
}: {
  baseline?: boolean;
  value: Source | null;
  change: (source: Source | null) => void;
}) {
  const { t } = useLocale();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function load(file: File) {
    setBusy(true);
    setError(false);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error();
      const run = await readRun(JSON.parse(await file.text()));
      change({ name: file.name, run });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={css.importer}>
      <label>
        {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Files size={15} />}
        {baseline ? t("Import baseline", "导入基线") : t("Import run", "导入评测")}
        <input
          disabled={busy}
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void load(file);
          }}
        />
      </label>
      {value && (
        <button
          type="button"
          onClick={() => {
            setError(false);
            change(null);
          }}
        >
          {baseline ? t("Clear baseline", "移除基线") : t("Restore sample", "恢复示例")}
        </button>
      )}
      {error && (
        <span role="alert">
          {t(
            "Import failed. Check the format, version, fingerprint and task IDs. Files must be 5 MB or smaller. Your current selection is unchanged.",
            "导入失败，当前选择不变。请核对文件格式、版本、指纹和题号，文件不能超过 5 MB。",
          )}
        </span>
      )}
    </div>
  );
}

function Resources() {
  const { locale, t } = useLocale();
  const links = [
    ["tasks", t("Task index", "题目标签")],
    ["inputs", t("Model inputs", "模型输入")],
    ["gold", t("Answer keys", "参考答案与评分标准")],
    ["manifest", t("Manifest", "版本清单")],
  ];
  return (
    <details className={css.resources}>
      <summary>
        <ArrowDownToLine size={16} />
        {t("Data & scoring", "下载数据与复算")}
        <ChevronDown size={13} />
      </summary>
      <div>
        {(["en", "zh"] as const).map((lang) => (
          <section key={lang}>
            <b>{lang === "zh" ? "中文" : "English"}</b>
            {links.map(([id, label]) => (
              <a download key={id} href={`/benchmark/${id}-${lang}.jsonl`}>
                {label}
              </a>
            ))}
            <a download href={`/benchmark/qwen-${lang}.json`}>
              {t("Raw run", "实测记录")}
            </a>
          </section>
        ))}
        <p>{t("After installing dependencies, run this command to check the scores", "安装依赖后，运行以下命令即可离线复算得分")}</p>
        <code>corepack pnpm suite --score public/benchmark/qwen-{locale}.json</code>
        <a download href={`/benchmark/README${locale === "zh" ? ".zh-CN" : ""}.md`}>
          {t("Dataset card & protocol · Markdown", "数据集说明与评测协议 · Markdown")}
        </a>
      </div>
    </details>
  );
}

export function Suite() {
  const { locale, t } = useLocale();
  const query = useSearchParams();
  const view = views.find((v) => v[0] === query.get("view"))?.[0] ?? "coverage";
  const [sample, setSample] = useState<Source | null>(null);
  const [failed, setFailed] = useState("");
  const [candidate, setCandidate] = useState<Source | null>(null);
  const [base, setBase] = useState<Source | null>(null);
  const [retry, setRetry] = useState(0);
  const source = candidate ?? (sample?.run.locale === locale ? sample : null);
  const run = source?.run;
  const baseline = base?.run ?? null;
  const blind = view === "judge";
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const name = "qwen-" + locale + ".json";
      const res = await fetch("/benchmark/" + name, { signal: controller.signal });
      if (!res.ok) throw new Error();
      const result = await readRun(await res.json());
      if (!controller.signal.aborted) setSample({ run: result, name });
    }
    load().catch(() => {
      if (!controller.signal.aborted) setFailed(locale);
    });
    return () => controller.abort();
  }, [locale, retry]);

  return (
    <div className={css.shell}>
      <header className={css.hero}>
        <div>
          <div className={css.eyebrow}>
            SPECAGENT LAB <span>/</span> {datasetVersion}
          </div>
          <h1>{t("Multi-turn benchmark", "多轮对话评测")}</h1>
          <p>
            {t(
              "Each of the 30 core shopping tasks spans ten turns. Check both models’ choices against the answer key at each step.",
              "核心集有 30 道购物题，每题 10 轮。逐轮对照参考答案，检查两个模型的推荐是否符合用户要求。",
            )}
          </p>
        </div>
        <Resources />
      </header>
      <nav className={css.tabs} aria-label={t("Benchmark sections", "评测中心分区")}>
        {views.map(([key, en, zh, Icon]) => (
          <Link
            key={key}
            aria-current={view === key ? "page" : undefined}
            scroll={false}
            href={`/suite?view=${key}`}
          >
            <Icon size={16} />
            {t(en, zh)}
          </Link>
        ))}
      </nav>
      {view === "coverage" ? (
        <Coverage />
      ) : (
        <>
          <section className={css.toolbar} aria-label={t("Run selection", "选择评测记录")}>
            <div className={css.info}>
              <strong>
                {candidate ? t("Imported", "已导入") : t("Sample run", "实测示例")}
                {run && (
                  <>
                    {" "}
                    · {run.locale === "zh" ? "中文" : "English"} · {run.pairs.length}{" "}
                    {t("pairs", "对")} · {run.id.slice(0, 8)}
                  </>
                )}
              </strong>
              {!blind && source && (
                <span>
                  {source.name} · {source.run.models.small} / {source.run.models.large}
                </span>
              )}
              {view === "release" && base && (
                <span>
                  {t("Baseline", "基线")} · {base.name} · {base.run.locale} ·{" "}
                  {base.run.id.slice(0, 8)}
                </span>
              )}
              <small>
                {blind
                  ? t(
                      "Start here for a blind review. Wait until you’ve submitted your grades to check the results.",
                      "盲评请从本页开始，提交评分后再查看模型结果。",
                    )
                  : t(
                      "Imported files stay in this tab. The sample follows the language you select.",
                      "导入的记录只在当前标签页可用。切换界面语言时，示例也会切换。",
                    )}
              </small>
            </div>
            <div className={css.actions}>
              <ImportRun value={candidate} change={setCandidate} />
              {view === "release" && <ImportRun baseline value={base} change={setBase} />}
            </div>
          </section>
          {run ? (
            blind ? (
              <JudgeLab key={run.id} run={run} />
            ) : (
              <Analysis
                key={view + run.id + baseline?.id}
                view={view}
                run={run}
                baseline={baseline}
              />
            )
          ) : failed === locale ? (
            <p role="alert">
              {t(
                "Could not verify the sample. Use localhost or HTTPS for browser verification.",
                "示例校验失败。请用 localhost 或 HTTPS 打开此页。",
              )}{" "}
              <button
                className="underline"
                onClick={() => {
                  setFailed("");
                  setRetry((n) => n + 1);
                }}
              >
                {t("Retry", "重试")}
              </button>
            </p>
          ) : (
            <p role="status">{t("Verifying records…", "正在校验记录…")}</p>
          )}
        </>
      )}
    </div>
  );
}
