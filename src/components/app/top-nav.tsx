"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { LanguageSwitch, useLocale } from "@/components/locale";
import type { Locale } from "@/lib/locale";

export const legacyLinks = [
  { href: "/leaderboard", label: "Leaderboard", zhLabel: "模型榜单" },
  { href: "/suite", label: "Benchmark", zhLabel: "评测中心" },
  { href: "/playground", label: "Playground", zhLabel: "试用台" },
  { href: "/benchmark", label: "Batch testing", zhLabel: "批量测试" },
  { href: "/dashboard", label: "Results", zhLabel: "评测结果" },
  { href: "/runs/demo-run", label: "Run preview", zhLabel: "运行预览" },
];

export function getLegacyLinks(locale: Locale = "en") {
  return legacyLinks.map(({ href, label, zhLabel }) => ({
    href,
    label: locale === "zh" ? zhLabel : label,
  }));
}

export function TopNav() {
  const path = usePathname();
  const { locale, t } = useLocale();
  if (path === "/") return null;
  return (
    <header className="border-b bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="ev-wordmark">
          SpecAgent <em>Lab</em>
        </Link>
        <nav
          aria-label={t("Main navigation", "主导航")}
          className="order-3 flex w-full flex-wrap gap-1 text-sm lg:order-2 lg:w-auto"
        >
          {getLegacyLinks(locale).map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
              className={`shrink-0 rounded-md px-2 py-2 hover:bg-orange-50 ${path === href ? "bg-orange-50 text-orange-900" : ""}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="order-2 flex items-center gap-3 lg:order-3">
          <Link href="/" className="flex items-center gap-1 text-sm text-orange-900">
            <ArrowLeft size={15} />
            <span className="max-[370px]:sr-only">{t("Task library", "任务库")}</span>
          </Link>
          <LanguageSwitch />
        </div>
      </div>
    </header>
  );
}
