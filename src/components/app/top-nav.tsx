"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, FlaskConical } from "lucide-react";

export const legacyLinks = [
  { href: "/playground", label: "试运行" },
  { href: "/benchmark", label: "批量测试" },
  { href: "/dashboard", label: "结果总览" },
  { href: "/runs/demo-run", label: "运行详情" },
];

export function TopNav() {
  const path = usePathname();
  if (path === "/") return null;
  return (
    <header className="border-b bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2 font-bold">
          <FlaskConical size={18} className="text-teal-700" /> SpecAgent Lab
        </Link>
        <nav className="order-3 flex w-full gap-2 overflow-x-auto text-sm md:order-2 md:w-auto">
          {legacyLinks.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={`shrink-0 rounded-md px-2 py-2 hover:bg-slate-100 ${path.split("/")[1] === href.split("/")[1] ? "bg-teal-50 text-teal-800" : ""}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <Link href="/" className="order-2 flex items-center gap-1 text-sm text-teal-700 md:order-3">
          <ArrowLeft size={15} />
          返回评测工作台
        </Link>
      </div>
    </header>
  );
}
