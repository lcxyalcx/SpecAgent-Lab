import type { ReactNode } from "react";

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
};

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pt-3 pb-6">
      <div className="min-w-0 max-w-3xl space-y-2">
        <h1 className="font-[family-name:var(--font-editorial)] text-4xl leading-tight font-normal tracking-tight wrap-anywhere sm:text-5xl">
          {title}
        </h1>
        <p className="text-sm leading-6 text-muted-foreground sm:text-base">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
