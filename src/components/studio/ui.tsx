import {
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Blocks,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  FlaskConical,
  GitCompareArrows,
  KeyRound,
  LayoutDashboard,
  Menu,
  Plus,
  ScanSearch,
  TriangleAlert,
} from "lucide-react";

import { legacyLinks } from "@/components/app/top-nav";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export const sections = {
  overview: { title: "评测总览", icon: LayoutDashboard },
  dataset: { title: "评测集", icon: Database },
  history: { title: "实验记录", icon: FlaskConical },
  compare: { title: "配对比较", icon: GitCompareArrows },
  cases: { title: "案例诊断", icon: ScanSearch },
  review: { title: "人工盲评", icon: CheckCheck },
  settings: { title: "API 配置", icon: KeyRound },
};
export type Section = keyof typeof sections;
export function readSection(): Section {
  const key = window.location.hash.slice(1);
  return Object.hasOwn(sections, key) ? (key as Section) : "overview";
}

export function Action({
  primary,
  quiet,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  primary?: boolean;
  quiet?: boolean;
}) {
  return (
    <button
      type="button"
      className={`ev-btn ${primary ? "ev-primary" : quiet ? "ev-quiet" : ""} ${className}`}
      {...props}
    />
  );
}

export function Pick({
  onPick,
  children,
  ...props
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "onChange"> & {
  onPick: (value: string) => void;
}) {
  return (
    <span className="ev-pick">
      <select onChange={(e) => onPick(e.currentTarget.value)} {...props}>
        {children}
      </select>
      <ChevronDown size={14} />
    </span>
  );
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "blue";
export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  return <span className={"ev-tag ev-" + tone}>{children}</span>;
}

export function Heading({
  title,
  info,
  children,
}: {
  title: ReactNode;
  info: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="ev-heading">
      <div>
        <h1>{title}</h1>
        <div className="ev-info">{info}</div>
      </div>
      {children}
    </div>
  );
}

export function Panel({
  title,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"ev-panel " + className}>
      {(title || actions) && (
        <div className="ev-panel-bar">
          <h2>{title}</h2>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Popup({
  title,
  close,
  children,
  wide,
}: {
  title: ReactNode;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className={"ev ev-pop " + (wide ? "ev-wide" : "")}
      >
        <DialogTitle className="pr-8 text-lg font-semibold">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Failure({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="ev-alert">
      <TriangleAlert size={16} />
      <div>{children}</div>
    </div>
  );
}

function Sidebar({ section, close }: { section: Section; close?: () => void }) {
  const item = (key: Section) => {
    const { title, icon: Icon } = sections[key];
    return (
      <a
        key={key}
        href={"#" + key}
        aria-current={section === key ? "page" : undefined}
        onClick={close}
      >
        <Icon size={17} />
        {title}
      </a>
    );
  };
  return (
    <>
      <a className="ev-brand" href="#overview" onClick={close}>
        <svg viewBox="0 0 36 36" width="30" height="30" aria-hidden="true">
          <rect width="36" height="36" rx="9" fill="#087e76" />
          <path d="m6 24 7-15h5l-7 15Zm8 3 9-19h5l-9 19Zm8 0 6-13 2.6 5.4L27 27Z" fill="white" />
        </svg>
        SpecAgent Lab
      </a>
      <nav className="ev-nav" aria-label="评测工作台">
        <span>工作空间</span>
        {item("overview")}
        {item("dataset")}
        {item("history")}
        <span>分析与复核</span>
        {item("compare")}
        {item("cases")}
        {item("review")}
      </nav>
      <nav className="ev-nav ev-legacy" aria-label="经典工具">
        <span>经典工具</span>
        {legacyLinks.map(({ href, label }) => (
          <Link href={href} key={href} prefetch={false}>
            {label}
            <ArrowUpRight size={14} />
          </Link>
        ))}
      </nav>
      <nav className="ev-nav ev-settings">{item("settings")}</nav>
    </>
  );
}

export function Frame({
  section,
  create,
  download,
  children,
  busy,
}: {
  section: Section;
  create: () => void;
  download?: () => void;
  children: ReactNode;
  busy: boolean;
}) {
  const [drawer, setDrawer] = useState(false);
  return (
    <div className="ev ev-layout">
      <aside className="ev-sidebar">
        <Sidebar section={section} />
      </aside>
      {drawer && (
        <Dialog open onOpenChange={setDrawer}>
          <DialogContent aria-describedby={undefined} className="ev ev-drawer">
            <DialogTitle className="sr-only">工作台导航</DialogTitle>
            <Sidebar section={section} close={() => setDrawer(false)} />
          </DialogContent>
        </Dialog>
      )}
      <div className="ev-work">
        <header className="ev-toolbar">
          <div className="ev-row">
            <Action quiet className="ev-menu" aria-label="打开导航" onClick={() => setDrawer(true)}>
              <Menu size={19} />
            </Action>
            <span className="ev-crumb">
              <Blocks size={16} />
              Agent 评测
              <ChevronRight size={13} />
            </span>
            <strong>{sections[section].title}</strong>
          </div>
          <div className="ev-row">
            <Action disabled={!download} aria-label="导出实验" title="导出实验" onClick={download}>
              <Download size={15} />
              <span className="ev-export-label">导出</span>
            </Action>
            <Action primary onClick={create} disabled={!download || busy}>
              <Plus size={16} />
              {busy ? "运行中" : "新建实验"}
            </Action>
          </div>
        </header>
        <div className="ev-body">{children}</div>
      </div>
    </div>
  );
}
