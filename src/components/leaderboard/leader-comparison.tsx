import { ChevronRight } from "lucide-react";
import { useLocale } from "@/components/locale";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { valueFor, type LeaderRow } from "@/lib/suite/leaderboard";
import type { Scoring } from "./weighting";
import { display } from "./labels";
import { FrontierEvidence } from "./frontier-evidence";
import styles from "./leaderboard.module.css";

function points(value: number) {
  return (value > 0 ? "+" : value < 0 ? "−" : "") + Math.abs(value).toFixed(2);
}

export function LeaderComparison({
  first,
  second,
  scoring,
}: {
  first: LeaderRow;
  second: LeaderRow;
  scoring: Scoring;
}) {
  const { t } = useLocale();
  const gap = valueFor(first, "score") - valueFor(second, "score");
  const title =
    gap === 0
      ? t("Tied for first", "并列第一")
      : t(`Lead of ${gap.toFixed(2)} pts`, `榜首领先 ${gap.toFixed(2)} 分`);
  const components = [
    { key: "t4", label: t("Turn 4", "第 4 轮"), weight: scoring.values.overall },
    { key: "t7", label: t("Turn 7", "第 7 轮"), weight: scoring.values.advanced },
    { key: "paired", label: t("Joint pass", "末轮双过"), weight: scoring.values.paired },
  ] as const;
  return (
    <Dialog>
      <DialogTrigger className={styles.compare}>
        <b aria-live="polite">{title}</b>
        {t("Compare top two", "对比前两名")} <ChevronRight size={15} />
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg max-h-[88dvh] overflow-y-auto p-6 bg-[#fffefa]">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {t("Frontier 32 · Where the score gap comes from", "Frontier 32 · 分项对总分差的贡献")}
        </DialogDescription>
        <div className={styles.contenders}>
          {[first, second].map((row, index) => (
            <p key={row.model}>
              <b>{index === 0 ? "A" : "B"}</b>
              {row.live?.label}
              <strong>{display(valueFor(row, "score"), "score")}</strong>
            </p>
          ))}
        </div>
        <table className={styles.prices}>
          <thead>
            <tr>
              <th scope="col">{t("Weight", "权重")}</th>
              <th scope="col">A</th>
              <th scope="col">B</th>
              <th scope="col">{t("Gap (pts)", "分差")}</th>
            </tr>
          </thead>
          <tbody>
            {components.map(({ key, label, weight }) => {
              const a = valueFor(first, key),
                b = valueFor(second, key);
              return (
                <tr key={key}>
                  <th scope="row">
                    {label} · {Math.round(weight * 100)}%
                  </th>
                  <td>{Math.round(a * 32)}/32</td>
                  <td>{Math.round(b * 32)}/32</td>
                  <td>{points((a - b) * weight * 100)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-xs leading-relaxed text-stone-600">
          {t(
            "Each contribution is A’s pass rate minus B’s, multiplied by the allotted points. A pair counts once, only when both answers pass. Small gaps over 32 tasks may vary between runs.",
            "分差取 A 和 B 的通过率之差乘以该项满分。末轮和改题同时答对才计一组。样本仅 32 题，较小的差距可能随复测改变。",
          )}
        </p>
        <FrontierEvidence first={first} second={second} scoring={scoring} />
      </DialogContent>
    </Dialog>
  );
}
