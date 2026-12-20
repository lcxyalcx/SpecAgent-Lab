import type { Replay, ReplayTurn } from "./types";
import { translate, type Locale } from "@/lib/locale";
import { elapsed, amount } from "@/lib/runs/turn-path";

export function price(n: number | null | undefined, unit: Replay["unit"]) {
  if (n == null || unit === "none") return "—";
  if (unit === "units") return amount(n, true);
  if (n > 0 && n < 1e-7) return "<$0.0000001";
  return "$" + n.toFixed(7).replace(/0$/, "");
}

export function differences(
  { single: a, team: b }: ReplayTurn,
  unit: Replay["unit"],
  locale: Locale,
) {
  if (!a || !b || a.failed || b.failed) return [];
  const t = translate(locale);
  const change = (
    x: number,
    y: number,
    format: (n: number) => string,
    less: string,
    more: string,
    same: string,
  ) => (Math.abs(x - y) < 1e-12 ? same : (y < x ? less : more) + format(Math.abs(y - x)));
  const items: string[] = [];
  if (a.pass != null && b.pass != null) {
    items.push(
      a.pass === b.pass
        ? a.pass
          ? t("Both correct", "均答对")
          : t("Both incorrect", "均答错")
        : b.pass
          ? t("Only team correct", "仅组合答对")
          : t("Only single correct", "仅单模型答对"),
    );
  }
  if (a.ms != null && b.ms != null)
    items.push(
      change(
        a.ms,
        b.ms,
        elapsed,
        t("Faster by ", "快 "),
        t("Slower by ", "慢 "),
        t("Same time", "耗时相同"),
      ),
    );
  if (a.cost != null && b.cost != null && unit !== "none") {
    const suffix = unit === "units" ? t(" units", " 单位") : "";
    items.push(
      change(
        a.cost,
        b.cost,
        (n) => price(n, unit) + suffix,
        t("Saves ", "节省 "),
        t("Adds ", "多花 "),
        t("Same cost", "成本相同"),
      ),
    );
  } else if (a.tokens != null && b.tokens != null) {
    items.push(
      change(
        a.tokens,
        b.tokens,
        (n) => n.toLocaleString("en-US") + " tokens",
        t("Uses fewer tokens · ", "少用 "),
        t("Uses more tokens · ", "多用 "),
        t("Same tokens", "用量相同"),
      ),
    );
  }
  return items;
}
