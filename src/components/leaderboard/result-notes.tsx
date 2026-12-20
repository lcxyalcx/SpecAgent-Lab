import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { useLocale } from "@/components/locale";
import s from "./result-notes.module.css";

export function More({
  title,
  children,
  expanded,
  className = "",
}: {
  title: ReactNode;
  children: ReactNode;
  expanded?: boolean;
  className?: string;
}) {
  return (
    <details className={s.more + " " + className} open={expanded}>
      <summary>
        {title}
        <Plus size={16} aria-hidden />
      </summary>
      <div>{children}</div>
    </details>
  );
}

export function ModelScore({ score, ci, count }: { score: number; ci: number[]; count: number }) {
  const { t } = useLocale();
  return (
    <div className={s.score}>
      <strong>{score.toFixed(2)}%</strong>
      <span>
        {t("Correct", "答对")} {Math.round((score * count) / 100)} / {count}
      </span>
      <span>
        {t("95% CI", "95% 区间")} {ci.map((x) => x.toFixed(2)).join("–")}%
      </span>
    </div>
  );
}
