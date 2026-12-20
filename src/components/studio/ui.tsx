import { useLocale } from "@/components/locale";
import { studioLabels } from "./labels";
import {
  useRef,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  MessagesSquare,
  Play,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Download,
  FlaskConical,
  GitCompareArrows,
  KeyRound,
  LayoutDashboard,
  Menu,
  PanelLeft,
  BookOpen,
  Plus,
  ScanSearch,
  Trophy,
  TriangleAlert,
} from "lucide-react";

import { LanguageSwitch } from "@/components/locale";
import { translate } from "@/lib/locale";
import { getLegacyLinks, ScoutMark } from "@/components/app/top-nav";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const makeSections = (tr: ReturnType<typeof translate>) => ({
  overview: { title: tr("Overview", "概览"), icon: LayoutDashboard },
  dataset: { title: tr("Task library", "任务库"), icon: LayoutGrid },
  history: { title: tr("Experiment history", "实验记录"), icon: FlaskConical },
  compare: { title: tr("Compare", "对比分析"), icon: GitCompareArrows },
  cases: { title: tr("Case review", "案例诊断"), icon: ScanSearch },
  review: { title: tr("Blind review", "盲评"), icon: CheckCheck },
  settings: { title: tr("API settings", "API 设置"), icon: KeyRound },
});
export const sections = makeSections(translate("en"));
export type Section = keyof typeof sections;
export function readSection(path: string): Section {
  const key = path.split("/")[0];
  return Object.hasOwn(sections, key) ? (key as Section) : "dataset";
}

export function Action({
  primary,
  quiet,
  className = "",
  ...props
}: ComponentPropsWithRef<"button"> & {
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

function NavGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="ev-nav-group" open>
      <summary>
        {title}
        <ChevronDown size={14} aria-hidden />
      </summary>
      <div>{children}</div>
    </details>
  );
}

function Sidebar({ section, close }: { section: Section; close?: () => void }) {
  const { locale } = useLocale();
  const { tr } = studioLabels(locale);
  const home = usePathname() + "#top";

  const sections = makeSections(tr);
  const icons = {
    "/playground": MessagesSquare,
    "/benchmark": Play,
    "/dashboard": ChartNoAxesCombined,
    "/runs/demo-run": BookOpen,
  };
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
      <a className="ev-brand" href={home} onClick={close}>
        <ScoutMark />
        <span>
          SpecAgent <em>Lab</em>
        </span>
      </a>
      <nav className="ev-nav" aria-label={tr("Workspace", "工作台")}>
        {item("dataset")}
        <Link href="/leaderboard?run=hybrid" prefetch={false} onClick={close}>
          <Trophy size={17} />
          {tr("Leaderboard", "模型榜单")}
          <ArrowUpRight size={14} aria-hidden />
        </Link>
        <Link href="/suite" prefetch={false} onClick={close}>
          <ChartNoAxesCombined size={17} />
          {tr("Benchmark", "评测中心")}
          <ArrowUpRight size={14} aria-hidden />
        </Link>
        <NavGroup title={tr("Workflow evaluation", "工作流评测")}>
          {getLegacyLinks(locale)
            .filter((link) => !["/suite", "/leaderboard"].includes(link.href))
            .map(({ href, label }) => {
              const Icon = icons[href as keyof typeof icons] ?? BookOpen;
              return (
                <Link href={href} key={href} prefetch={false} onClick={close}>
                  <Icon size={17} />
                  {label}
                </Link>
              );
            })}
        </NavGroup>
        <NavGroup
          key={section === "dataset" || section === "settings" ? "idle" : "active"}
          title={tr("Shopping assistant", "购物助手")}
        >
          {item("overview")}
          {item("history")}
          {item("compare")}
          {item("cases")}
          {item("review")}
        </NavGroup>
      </nav>
      <nav className="ev-nav ev-settings" aria-label={tr("Settings", "设置")}>
        {item("settings")}
      </nav>
    </>
  );
}

export function Frame({
  section,
  create,
  toolbar,
  download,
  children,
  busy,
}: {
  section: Section;
  toolbar?: ReactNode;
  create: () => void;
  download?: () => void;
  children: ReactNode;
  busy: boolean;
}) {
  const { locale } = useLocale();
  const { tr } = studioLabels(locale);

  const [drawer, setDrawer] = useState(false);
  const [compact, setCompact] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <div className={"ev ev-layout" + (compact ? " ev-compact" : "")}>
      <aside className="ev-sidebar" id="ev-sidebar" inert={compact}>
        <Sidebar section={section} />
      </aside>
      <Dialog open={drawer} onOpenChange={setDrawer}>
        <DialogContent
          aria-describedby={undefined}
          onCloseAutoFocus={() => opener.current?.focus()}
          className="ev ev-drawer left-0 top-0 translate-x-0 translate-y-0"
        >
          <DialogTitle className="sr-only">{tr("Workspace navigation", "工作区导航")}</DialogTitle>
          <Sidebar section={section} close={() => setDrawer(false)} />
        </DialogContent>
      </Dialog>
      <div className="ev-work">
        <header className="ev-toolbar">
          <div className="ev-row">
            <Action
              quiet
              className="ev-menu"
              ref={opener}
              aria-haspopup="dialog"
              aria-expanded={drawer}
              aria-label={tr("Open navigation", "打开导航")}
              onClick={() => setDrawer(true)}
            >
              <Menu size={19} />
            </Action>
            <Action
              quiet
              className="ev-collapse"
              aria-controls="ev-sidebar"
              aria-expanded={!compact}
              aria-label={compact ? tr("Show sidebar", "展开侧栏") : tr("Hide sidebar", "收起侧栏")}
              onClick={() => setCompact(!compact)}
            >
              <PanelLeft size={18} />
            </Action>
            <span className="ev-crumb">
              {section === "dataset"
                ? tr("Workspace", "工作台")
                : section === "settings"
                  ? tr("Settings", "设置")
                  : tr("Shopping assistant", "购物助手")}
              <ChevronRight size={13} />
            </span>
            <strong>{makeSections(tr)[section].title}</strong>
          </div>
          <div className="ev-end">
            <LanguageSwitch />
            {section === "dataset"
              ? toolbar
              : section !== "settings" && (
                  <div className="ev-row">
                    {section !== "history" && section !== "review" && (
                      <Action
                        quiet
                        className="ev-export"
                        disabled={!download}
                        aria-label={tr("Export experiment", "导出实验")}
                        title={tr("Export experiment", "导出实验")}
                        onClick={download}
                      >
                        <Download size={15} />
                        <span className="ev-export-label">{tr("Export", "导出")}</span>
                      </Action>
                    )}
                    <Action
                      primary
                      onClick={create}
                      disabled={!download || busy}
                      aria-label={
                        busy ? tr("Loading…", "加载中…") : tr("New experiment", "新建实验")
                      }
                    >
                      <Plus size={16} />
                      <span>
                        {busy ? tr("Loading…", "加载中…") : tr("New experiment", "新建实验")}
                      </span>
                    </Action>
                  </div>
                )}
          </div>
        </header>
        <div className="ev-body">{children}</div>
      </div>
    </div>
  );
}
