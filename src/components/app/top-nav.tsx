"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, ChevronDown, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useWorkspace } from "../home/use-workspace";
import styles from "./top-nav.module.css";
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

export const repository = "https://github.com/lcxyalcx/SpecAgent-Lab";

export function ScoutMark() {
  return (
    <svg
      viewBox="0 0 45 38"
      width="39"
      height="34"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="2.15"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="rotate(-8 21 20)">
        <path d="M23 9l5-6" />
        <circle cx="29" cy="3.8" r="2.5" fill="#d57956" strokeWidth="1.8" />
        <path d="M5 17q-5 1-3 8l4 1M38 17q6 0 4 7l-4 1" fill="#efba98" />
        <path d="M5 15q0-6 6-6h21q7 0 7 7v10q0 7-7 7H11q-6 0-6-7Z" fill="#de805d" />
        <path
          d="M9 18q0-4 4-4h17q4 0 4 4v7q0 4-4 4H13q-4 0-4-4Z"
          fill="#fffaf1"
          strokeWidth="1.7"
        />
        <path d="M15 20v2m12-2v2m-8 2q2 2 4 0" strokeWidth="2" />
      </g>
    </svg>
  );
}

export function Signature() {
  return (
    <Link href="/" className={styles.wordmark} aria-label="SpecAgent Lab">
      <ScoutMark />
      <span>
        SpecAgent <em>Lab</em>
      </span>
    </Link>
  );
}

export function TopNav() {
  const path = usePathname();
  const inStudio = useWorkspace();
  if (path === "/" && inStudio) return null;
  return <Masthead key={path} path={path} />;
}

function Masthead({ path }: { path: string }) {
  const home = path === "/" ? "" : "/";
  const { t } = useLocale();
  const evaluation = legacyLinks.filter(({ href }) =>
    ["/suite", "/playground", "/benchmark", "/dashboard"].includes(href),
  );
  const section = path.startsWith("/runs/") || path === "/compare" ? "/dashboard" : path;
  const inEvaluation = evaluation.some((link) => link.href === section);
  const [open, setOpen] = useState(false),
    [expanded, setExpanded] = useState(false);
  const wrapper = useRef<HTMLElement>(null),
    menu = useRef<HTMLButtonElement>(null),
    toggle = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    setExpanded(false);
  }
  useEffect(() => {
    const root = wrapper.current;
    const scroll = () => root?.toggleAttribute("data-scrolled", window.scrollY > 5);
    scroll();
    const outside = (event: Event) => {
      if (!root?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (expanded) {
          setExpanded(false);
          toggle.current?.focus();
        } else if (open) {
          close();
          menu.current?.focus();
        }
      }
    };
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, expanded]);
  return (
    <header ref={wrapper} className={styles.mast} data-mast="">
      <div className={styles.row} data-workflow={inEvaluation}>
        <Signature />
        <nav
          className={styles.nav}
          id="primary"
          aria-label={t("Main navigation", "主导航")}
          data-open={open}
        >
          <div className={styles.drop}>
            <button
              type="button"
              ref={toggle}
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
              aria-controls="board-menu"
              data-current={path === "/leaderboard"}
            >
              {t("Leaderboards", "模型榜单")} <ChevronDown size={14} />
            </button>
            <div id="board-menu" hidden={!expanded} className={styles.pop}>
              <Link href="/leaderboard?run=hybrid" onClick={close}>
                {t("Single models", "单模型榜")}
              </Link>
              <Link href="/leaderboard?run=hybrid&board=teams" onClick={close}>
                {t("Model teams", "模型组合榜")}
              </Link>
              <Link href="/leaderboard" onClick={close}>
                Frontier 100
              </Link>
            </div>
          </div>
          {inEvaluation ? (
            evaluation.map(({ href, label, zhLabel }) => (
              <Link
                href={href}
                key={href}
                prefetch={false}
                onClick={close}
                aria-current={path === href ? "page" : section === href ? "location" : undefined}
              >
                {t(label, zhLabel)}
              </Link>
            ))
          ) : (
            <>
              <a href={home + "#benchmarks"} onClick={close}>
                {t("Benchmarks", "测试集")}
              </a>
              <a href={home + "#method"} onClick={close}>
                {t("Methodology", "评测方法")}
              </a>
              <a href={repository} target="_blank" rel="noreferrer" onClick={close}>
                GitHub <ArrowUpRight size={14} />
              </a>
            </>
          )}
          <a className={styles.mobileOnly} href={home + "#dataset"} onClick={close}>
            {t("Workspace", "工作台")} <ArrowUpRight size={15} />
          </a>
        </nav>
        <div className={styles.actions}>
          <LanguageSwitch />
          <a href={home + "#dataset"} className={styles.workspace}>
            {t("Workspace", "工作台")}
            <ArrowUpRight size={16} />
          </a>
          <button
            ref={menu}
            className={styles.toggle}
            type="button"
            aria-label={open ? t("Close menu", "关闭菜单") : t("Menu", "导航菜单")}
            aria-expanded={open}
            aria-controls="primary"
            onClick={() => {
              setOpen(!open);
              setExpanded(false);
            }}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
