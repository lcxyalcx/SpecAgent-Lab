"use client";

import { useEffect, useRef, useState } from "react";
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
import { EvaluationHeader } from "@/components/app/evaluation-header";
import { useLocale } from "@/components/locale";
import { readRun } from "@/lib/suite/record";
import type { SuiteRun } from "@/lib/suite/types";
import { Analysis } from "./analysis";
import { Coverage } from "./coverage";
import { JudgeLab } from "./judge-lab";
import css from "./suite.module.css";

const views = [
  ["coverage", "Coverage", "能力覆盖", Library],
  ["profiles", "Models", "模型对比", ChartNoAxesCombined],
  ["failures", "Errors", "错误分析", ScanSearch],
  ["judge", "Judge Lab", "人工盲评", UsersRound],
  ["release", "Release", "上线检查", GitCompareArrows],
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
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const el = menu.current;
    function close(e: Event) {
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    }
    function dismiss(e: KeyboardEvent) {
      if (el?.open && e.key === "Escape") {
        el.open = false;
        el.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  const links = [
    ["tasks", t("Task index", "题目标签")],
    ["inputs", t("Model inputs", "模型输入")],
    ["gold", t("Answer keys", "参考答案与评分标准")],
    ["manifest", t("Manifest", "版本清单")],
  ];
  return (
    <details className={css.resources} ref={menu}>
      <summary>
        <ArrowDownToLine size={16} />
        {t("Data & scoring", "数据与复算")}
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
        <p>
          {t(
            "After installing dependencies, run this command to check the scores",
            "安装依赖后，运行以下命令即可离线复算得分",
          )}
        </p>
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
      <EvaluationHeader
        kind="suite"
        title={t("Benchmark", "评测中心")}
        description={t(
          "102 tasks · 8 skills · 30 tasks with turn-by-turn answer keys",
          "102 道题 · 8 项能力 · 30 道核心题附逐轮答案",
        )}
      />
      <div className={css.tools}>
        <nav className={css.tabs} aria-label={t("Benchmark sections", "评测中心分区")}>
          {views.map(([key, en, zh, Icon]) => (
            <Link
              key={key}
              aria-current={view === key ? "page" : undefined}
              prefetch={false}
              onNavigate={(e) => {
                e.preventDefault();
                if (key !== view) window.history.pushState(null, "", "/suite?view=" + key);
              }}
              href={`/suite?view=${key}`}
            >
              <Icon size={16} />
              {t(en, zh)}
            </Link>
          ))}
        </nav>
        <Resources />
      </div>
      {view === "coverage" ? (
        <Coverage />
      ) : (
        <>
          <section className={css.toolbar} aria-label={t("Run selection", "选择评测记录")}>
            <div className={css.info}>
              <strong>{candidate ? t("Imported", "已导入") : t("Sample", "实测示例")}</strong>
              {run && (
                <span>
                  {run.locale === "zh" ? "中文" : "English"} · {run.pairs.length} {t("pairs", "对")}
                </span>
              )}
              {!blind && source && (
                <span>
                  {source.run.models.small} / {source.run.models.large}
                </span>
              )}
              <details>
                <summary>{t("Run details", "记录详情")}</summary>
                <div>
                  {source && (
                    <p>
                      {!blind && source.name + " · "}
                      {source.run.id.slice(0, 8)}
                    </p>
                  )}
                  {view === "release" && base && (
                    <p>
                      {t("Baseline", "基线")} · {base.name} · {base.run.locale} ·{" "}
                      {base.run.id.slice(0, 8)}
                    </p>
                  )}
                  <p>
                    {blind
                      ? t(
                          "Grade each pair before checking model names and results.",
                          "提交评分后再查看模型名称与结果。",
                        )
                      : t(
                          "Imports stay in this tab. Samples follow the interface language.",
                          "导入记录仅本标签页可见。示例随界面语言切换。",
                        )}
                  </p>
                </div>
              </details>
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
