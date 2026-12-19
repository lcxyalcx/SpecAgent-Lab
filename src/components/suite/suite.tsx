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
  ["coverage", "Coverage & gold", "覆盖与金标", Library],
  ["profiles", "Model profiles", "能力画像", ChartNoAxesCombined],
  ["failures", "Failure review", "失败归因", ScanSearch],
  ["judge", "Judge Lab", "Judge Lab 盲评", UsersRound],
  ["release", "Release check", "版本准入", GitCompareArrows],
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
          {baseline ? t("Clear baseline", "移除基线") : t("Restore sample", "恢复内置评测")}
        </button>
      )}
      {error && (
        <span role="alert">
          {t(
            "Import failed. Check the run format, version, fingerprint, IDs and 5 MB limit. The previous selection is still active.",
            "导入失败，已保留原选择。请检查评测格式、版本、指纹、样本 ID 和 5 MB 大小限制。",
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
    ["gold", t("Answer keys", "金标与验收点")],
    ["manifest", t("Manifest", "版本清单")],
  ];
  return (
    <details className={css.resources}>
      <summary>
        <ArrowDownToLine size={16} />
        {t("Data & reproduction", "数据与复现")}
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
        <p>{t("Score locally after installing dependencies", "安装依赖后可离线复算")}</p>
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
          <h1>{t("Multi-turn benchmark", "多轮能力评测中心")}</h1>
          <p>
            {t(
              "Trace a decision from the original request to the answer key, model evidence and release criteria.",
              "从原题和逐轮金标出发，核对模型表现、失败证据与上线条件。",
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
                {candidate ? t("Imported", "已导入") : t("Recorded inference", "内置实测")}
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
                      "For independent review, open this tab directly before inspecting results.",
                      "独立盲评请直接打开本页，提交前避免查阅结果。",
                    )
                  : t(
                      "Imports stay in this tab. Changing the interface language switches the built-in data.",
                      "导入的记录仅留在当前页面。切换界面语言会同步切换内置实测。",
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
                "无法验证内置评测。浏览器验证需要使用 localhost 或 HTTPS。",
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
