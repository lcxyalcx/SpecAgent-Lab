import type { Metadata } from "next";
import { TopNav } from "@/components/app/top-nav";
import { getPublicAppUrl } from "@/lib/env";

import "./globals.css";
import "@/components/studio/studio.css";

export const metadata: Metadata = {
  metadataBase: new URL(getPublicAppUrl()),
  title: "SpecAgent Lab · Agent 评测工作台",
  description: "在同一组多轮任务上比较模型和工具，追踪失败证据，进行人工盲评。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" className="h-full">
      <body className="min-h-full bg-background text-foreground antialiased">
        <TopNav />
        <main className="site-main">{children}</main>
      </body>
    </html>
  );
}
