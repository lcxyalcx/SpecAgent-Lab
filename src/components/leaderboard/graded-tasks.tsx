import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, BookOpen } from "lucide-react";
import type { Grade, Language } from "@/lib/suite/graded-types";
import release from "../../../public/benchmark/graded.json";
import { useLocale } from "@/components/locale";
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
  messages: { content: string }[];
  previous: string;
  answer: string;
};
const path = "/benchmark/graded-tasks.json";
const itemPath = "/benchmark/graded-items.json";
type Results = { mixed: boolean; hits: Record<string, number> };
type Item = Example & Results;
export const grades = ["L1", "L2", "L3"] as const;

type BrowserProps = {
  level: Grade | "all";
  language: Language | "all";
  teams: boolean;
  defaultMixed?: boolean;
};
async function loadItems(signal: AbortSignal): Promise<Item[]> {
  const [tasks, scores] = await Promise.all(
    [path, itemPath].map(async (url) => {
      const response = await fetch(url, { signal });
      if (!response.ok) throw Error("Task download failed");
      const file = await response.json();
      if (file.datasetHash !== release.datasetHash) throw Error("Unexpected task release");
      return file;
    }),
  );
  if (scores.recordHash !== release.recordHash || !Array.isArray(tasks.tasks))
    throw Error("Unexpected recording");
  return tasks.tasks.map((task: Example) => {
    const result: Results = scores.items[task.id];
    if (
      typeof result?.mixed !== "boolean" ||
      !release.reports.all.all.rows.every(({ id }) => {
        const count = result.hits[id];
        return Number.isInteger(count) && count >= 0 && count <= release.repeats;
      })
    )
      throw Error("Incomplete item results");
    return { ...task, mixed: result.mixed, hits: result.hits };
  });
}
function Browser({ level, language, teams, defaultMixed = false }: BrowserProps) {
  const { locale, t } = useLocale();
  const [grade, setGrade] = useState<Grade>(level === "all" ? "L1" : level);
  const [lang, setLang] = useState(language === "all" && !defaultMixed ? locale : language);
  const [mixedOnly, setMixedOnly] = useState(defaultMixed);
  const [index, setIndex] = useState(0);
  const [data, setData] = useState<Item[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    loadItems(controller.signal)
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setData(null);
      });
    return () => controller.abort();
  }, []);

  if (!data) {
    return (
      <p role="status">
        {data === undefined
          ? t("Loading tasks…", "正在读取题面…")
          : t(
              "The matching tasks could not be loaded. Reopen to retry.",
              "未能读取这批题。请重新打开。",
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
              <option value="all">{t("Both", "中英合计")}</option>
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
          {t("Disagreements only", "只看分歧题")}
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
        <TaskDetails key={task.id} task={task} teams={teams} />
      ) : (
        <p role="status">
          {t(
            "No disagreements here. Clear the filter to see all tasks.",
            "这个范围内没有分歧题。取消勾选即可查看全部题目。",
          )}
        </p>
      )}
    </>
  );
}

function TaskDetails({ task, teams }: { task: Item; teams: boolean }) {
  const { t } = useLocale();
  const [catalog, ...turns] = task.messages;
  const [intro, choice, fees, format, fields] = catalog.content.split("\n");
  const models = release.reports[task.lang][task.level].rows.filter((r) => r.team === teams);
  return (
    <div className={css.example}>
      <h3>
        {t("Catalog and rules", "目录和规则")} · {task.id}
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
      <h3>{t("Requests in order", "逐轮需求")}</h3>
      <ol>
        {turns.map(({ content }, i) => (
          <li key={i}>{content}</li>
        ))}
      </ol>
      <details>
        <summary>{t("Show reference answers and results", "查看参考答案与实测")}</summary>
        <dl>
          <div>
            <dt>{t("Before the last change", "最后一次变更前")}</dt>
            <dd>{task.previous}</dd>
          </div>
          <div>
            <dt>{t("Final answer", "最终答案")}</dt>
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
              <span>{name}</span>
              <b>
                {task.hits[id]} / {release.repeats}
              </b>
            </div>
          ))}
        </div>
      </details>
      <details>
        <summary>{t("Original model input", "模型收到的原始输入")}</summary>
        {task.input.map(({ role, content }) => (
          <pre key={role}>{role + "\n" + content}</pre>
        ))}
      </details>
    </div>
  );
}

export function GradedTasks(props: BrowserProps) {
  const { t } = useLocale();
  return (
    <Dialog>
      <DialogTrigger
        className={props.defaultMixed ? css.readMixed : css.read}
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
          {t(
            "A disagreement means some single models answered correctly at least twice in three runs and others did not.",
            "同一题三次作答中至少答对两次算通过。分歧题指四个单模型中有的通过、有的未通过。",
          )}
        </DialogDescription>
        <Browser {...props} />
        <div className={styles.links}>
          <a href={path} download>
            <Download size={14} />
            {t("Download all tasks and answers", "下载全部题面与答案")}
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
