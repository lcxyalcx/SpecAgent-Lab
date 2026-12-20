import { useEffect, useState } from "react";
import Link from "next/link";
import { replayHref } from "@/lib/replay/links";
import { ChevronLeft, ChevronRight, Download, BookOpen } from "lucide-react";
import type { Grade, Language } from "@/lib/suite/graded-types";
import release from "../../../public/benchmark/graded-expanded.json";
import { useLocale } from "@/components/locale";
import { grades } from "./difficulty";
import type { RoutingRun } from "./board-controls";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import styles from "./leaderboard.module.css";
import css from "./graded.module.css";

type Example = {
  id: string;
  level: Grade;
  lang: Language;
  items: { id: string; store: string; price: number; days: number; capacity: number }[];
  input: { role: string; content: string }[];
  compactInput?: { role: string; content: string }[];
  retryInput?: { role: string; content: string }[];
  messages: { content: string }[];
  previous: string;
  answer: string;
};
type TaskSource = {
  run: "graded" | RoutingRun;
  datasetHash: string;
  recordHash: string;
  repeats: number;
  rows: { id: string; name: string; team: boolean }[];
};
const gradedSource: TaskSource = {
  run: "graded",
  datasetHash: release.datasetHash,
  recordHash: release.recordHash,
  repeats: release.repeats,
  rows: release.reports.all.all.rows,
};
type Results = { mixed: boolean; hits: Record<string, number> };
type Item = Example & Results;

type BrowserProps = {
  level: Grade | "all";
  language: Language | "all";
  teams: boolean;
  defaultMixed?: boolean;
  source?: TaskSource;
};
async function loadItems(signal: AbortSignal, source: TaskSource): Promise<Item[]> {
  const [tasks, scores] = await Promise.all(
    ["tasks", "expanded-items"].map(async (kind) => {
      const response = await fetch("/benchmark/" + source.run + "-" + kind + ".json", { signal });
      if (!response.ok) throw Error("Task download failed");
      const file = await response.json();
      if (file.datasetHash !== source.datasetHash) throw Error("Unexpected task release");
      return file;
    }),
  );
  if (scores.recordHash !== source.recordHash || !Array.isArray(tasks.tasks))
    throw Error("Unexpected recording");
  return tasks.tasks.map((task: Example) => {
    const result: Results = scores.items[task.id];
    if (
      typeof result?.mixed !== "boolean" ||
      !source.rows.every(({ id }) => {
        const count = result.hits[id];
        return Number.isInteger(count) && count >= 0 && count <= source.repeats;
      })
    )
      throw Error("Incomplete item results");
    return { ...task, mixed: result.mixed, hits: result.hits };
  });
}
function Browser({
  level,
  language,
  teams,
  defaultMixed = false,
  source = gradedSource,
}: BrowserProps) {
  const { locale, t } = useLocale();
  const [grade, setGrade] = useState<Grade>(level === "all" ? "L1" : level);
  const [lang, setLang] = useState(language === "all" && !defaultMixed ? locale : language);
  const [mixedOnly, setMixedOnly] = useState(defaultMixed);
  const [index, setIndex] = useState(0);
  const [data, setData] = useState<Item[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    loadItems(controller.signal, source)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setData(null);
      });
    return () => controller.abort();
  }, [source]);

  if (!data) {
    return (
      <p role="status">
        {data === undefined
          ? t("Loading tasks…", "正在加载题目…")
          : t(
              "The matching tasks could not be loaded. Reopen to retry.",
              "题目加载失败，请重新打开。",
            )}
      </p>
    );
  }
  const items = data.filter(
    (task) =>
      task.level === grade && (lang === "all" || task.lang === lang) && (!mixedOnly || task.mixed),
  );
  const task = items[index];
  return (
    <>
      <div className={css.navigator}>
        <div className={styles.filters}>
          <label>
            {t("Level", "难度")}
            <select
              value={grade}
              onChange={(e) => {
                setGrade(e.target.value as Grade);
                setIndex(0);
              }}
            >
              {grades.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Task language", "题目语言")}
            <select
              value={lang}
              onChange={(e) => {
                setLang(e.target.value as Language | "all");
                setIndex(0);
              }}
            >
              <option value="all">{t("Both", "中英文")}</option>
              <option value="zh">{t("Chinese", "中文")}</option>
              <option value="en">{t("English", "英文")}</option>
            </select>
          </label>
        </div>
        <label className={css.mixed}>
          <input
            type="checkbox"
            checked={mixedOnly}
            onChange={(e) => {
              setMixedOnly(e.target.checked);
              setIndex(0);
            }}
          />
          {t("Disagreements only", "只看单模型有分歧的题")}
        </label>
        <div className={css.pager}>
          <button
            aria-label={t("Previous task", "上一题")}
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span aria-live="polite">
            {task ? index + 1 : 0} / {items.length}
          </span>
          <button
            aria-label={t("Next task", "下一题")}
            disabled={index + 1 >= items.length}
            onClick={() => setIndex(index + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      {task ? (
        <TaskDetails key={task.id} task={task} teams={teams} source={source} />
      ) : (
        <p role="status">
          {t(
            "No disagreements here. Clear the filter to see all tasks.",
            "当前筛选范围内没有分歧题。取消勾选可查看其他题目。",
          )}
        </p>
      )}
    </>
  );
}

function TaskDetails({ task, teams, source }: { task: Item; teams: boolean; source: TaskSource }) {
  const { t } = useLocale();
  const [catalog, ...turns] = task.messages;
  const [intro, choice, fees, format, fields] = catalog.content.split("\n");
  const models = (
    source.run === "graded" ? release.reports[task.lang][task.level].rows : source.rows
  ).filter((r) => r.team === teams);
  return (
    <div className={css.example}>
      <h3>
        {t("Catalog and rules", "商品表与选购规则")} · {task.id}{" "}
        <Link
          className={styles.compare}
          prefetch={false}
          href={replayHref({ run: source.run, task: task.id, lang: task.lang })}
        >
          {t("Compare runs", "同题对比")} ↗
        </Link>
      </h3>
      <p>{[intro, choice, fees, format].join("\n")}</p>
      <table>
        <thead>
          <tr>
            {fields.split("|").map((label) => (
              <th key={label} scope="col">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {task.items.map((item) => (
            <tr key={item.id}>
              <th scope="row">{item.id}</th>
              <td>{item.store}</td>
              <td>{item.price}</td>
              <td>{item.days}</td>
              <td>{item.capacity}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>{t("Requests in order", "逐轮要求")}</h3>
      <ol>
        {turns.map(({ content }, i) => (
          <li key={i}>{content}</li>
        ))}
      </ol>
      <details>
        <summary>{t("Show reference answers and results", "查看参考答案和答对次数")}</summary>
        <dl>
          <div>
            <dt>{t("Before the last change", "最后一次修改前")}</dt>
            <dd>{task.previous}</dd>
          </div>
          <div>
            <dt>{t("Final answer", "修改后的答案")}</dt>
            <dd>{task.answer}</dd>
          </div>
        </dl>
        <h3>
          {teams
            ? t("Correct answers by team", "各组合答对次数")
            : t("Correct answers by model", "各模型答对次数")}
        </h3>
        <div className={css.hits}>
          {models.map(({ id, name }) => (
            <div key={id}>
              <Link
                className={styles.compare}
                prefetch={false}
                href={replayHref({
                  run: source.run,
                  task: task.id,
                  lang: task.lang,
                  ...(teams ? { team: id } : { single: id }),
                })}
              >
                {name} ↗
              </Link>
              <b>
                {task.hits[id]} / {source.repeats}
              </b>
            </div>
          ))}
        </div>
      </details>
      <details>
        <summary>{t("Original model input", "模型输入 · 逐轮要求")}</summary>
        {task.input.map(({ role, content }) => (
          <pre key={role}>{role + "\n" + content}</pre>
        ))}
      </details>
      {task.compactInput && (
        <details>
          <summary>{t("Compact model input", "模型输入 · 最终条件")}</summary>
          {task.compactInput.map(({ role, content }) => (
            <pre key={role}>{role + "\n" + content}</pre>
          ))}
        </details>
      )}
      {task.retryInput && (
        <details>
          <summary>
            {t("Hybrid fallback input if needed", "兜底模型输入 · L3 复核未通过时")}
          </summary>
          {task.retryInput.map(({ role, content }) => (
            <pre key={role}>{role + "\n" + content}</pre>
          ))}
        </details>
      )}
    </div>
  );
}

export function GradedTasks(props: BrowserProps) {
  const { t } = useLocale();
  return (
    <Dialog>
      <DialogTrigger
        className={props.defaultMixed ? css.readMixed : styles.action}
        aria-label={
          props.defaultMixed
            ? props.level + " · " + t("Browse disagreements", "查看分歧题")
            : undefined
        }
      >
        <BookOpen size={15} />
        {props.defaultMixed ? t("Disagreements", "查看分歧题") : t("Browse tasks", "逐题浏览")}
      </DialogTrigger>
      <DialogContent className={"sm:max-w-2xl max-h-[90dvh] bg-[#fffefa] " + css.browser}>
        <DialogTitle>{t("Browse tasks", "逐题浏览")}</DialogTitle>
        <DialogDescription>
          {props.source?.run === "hybrid"
            ? t(
                "These orders are separate from Graded 120 and Route 120. ",
                "本套题使用与 Graded 120、Route 120 不同的商品表。",
              )
            : props.source?.run === "adaptive"
              ? t("These orders are separate from Graded 120. ", "本套题使用与 Graded 120 不同的商品表。")
              : null}
          {t(
            "A disagreement means some single models passed at least two of three trials with full input and others did not.",
            "只比较使用逐轮要求的单模型。每题答对至少两次（共三次）算通过。部分模型通过、部分未通过的题记为分歧题。",
          )}
        </DialogDescription>
        <Browser {...props} />
        <div className={styles.links}>
          <a href={"/benchmark/" + (props.source ?? gradedSource).run + "-tasks.json"} download>
            <Download size={14} />
            {t("Download all tasks and answers", "下载全部题目和参考答案")}
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
