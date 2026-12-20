import type { LucideIcon } from "lucide-react";

type StatGridProps = {
  items: Array<{
    label: string;
    value: string;
    hint?: string;
    icon?: LucideIcon;
  }>;
};

export function StatGrid({ items }: StatGridProps) {
  const visible = items.filter(({ value }) => value && value !== "—");
  if (!visible.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-5 border-y border-border py-5 sm:flex sm:flex-wrap">
      {visible.map(({ label, value, hint }) => (
        <div key={label} className="min-w-0 flex-1">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-xl font-medium tabular-nums wrap-anywhere sm:text-2xl">
            {value}
            {hint && <p className="mt-1 text-xs font-normal text-muted-foreground">{hint}</p>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
