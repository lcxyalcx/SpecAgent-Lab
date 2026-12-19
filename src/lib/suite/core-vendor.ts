import { z } from "zod";
import {
  vendorArms,
  vendorReports,
  vendorTotals,
  type VendorGrid,
  type VendorReport,
} from "./vendor-comparison";

const trial = z.object({
  task: z.string().trim().min(1),
  lang: z.enum(["zh", "en"]),
  arm: z.string(),
  repeat: z.number().int().min(1).max(3),
  pass: z.boolean(),
  ms: z.number().finite().nonnegative(),
  tokens: z.number().int().nonnegative(),
  escalated: z.boolean(),
});
export type CoreVendorObservation = z.infer<typeof trial>;
export type CoreVendorComparison = Record<"all" | "en" | "zh", VendorReport<30>>;

/** Core has 30 bilingual tasks. The two translations share an ID and
 * stay together in each whole-task bootstrap draw. */
export function coreVendor(observations: CoreVendorObservation[], grid: VendorGrid): CoreVendorComparison {
  const arms = vendorArms(grid);
  if (observations.length !== 720) throw new Error("Expected 720 Core decisions");
  const tasks = new Map<string, { en: CoreVendorObservation[]; zh: CoreVendorObservation[] }>();
  for (const raw of observations) {
    const d = trial.parse(raw);
    const arm = arms.indexOf(d.arm);
    if (arm < 0) throw new Error("Unexpected Core arm");
    const pair = tasks.get(d.task) ?? { en: [], zh: [] };
    const slot = arm * 3 + d.repeat - 1;
    if (pair[d.lang][slot]) throw new Error("Duplicate Core task, language, arm and repeat");
    pair[d.lang][slot] = d;
    tasks.set(d.task, pair);
  }
  if (tasks.size !== 30) throw new Error("Expected 30 matched bilingual Core tasks");
  const ids = [...tasks.keys()].sort();
  const panel = (lang: "en" | "zh") => [ids.map((id) => vendorTotals(tasks.get(id)![lang]))];
  return vendorReports(grid, panel("en"), panel("zh"), 30, 30);
}
