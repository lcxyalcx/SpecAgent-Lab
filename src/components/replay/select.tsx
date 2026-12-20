import { ChevronDown } from "lucide-react";
import type { Choice } from "@/lib/replay/types";
import s from "./replay.module.css";

export function Select({
  value,
  choices,
  label,
  change,
  model = false,
}: {
  value: string;
  choices: Choice[];
  label: string;
  change: (value: string) => void;
  model?: boolean;
}) {
  const name = choices.find((c) => c.id === value)?.label;
  return (
    <label className={model ? s.modelSelect : s.select} title={name}>
      <span>{name}</span>
      {choices.length > 1 && (
        <>
          <ChevronDown size={14} aria-hidden />
          <select aria-label={label} value={value} onChange={(e) => change(e.currentTarget.value)}>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </>
      )}
    </label>
  );
}
