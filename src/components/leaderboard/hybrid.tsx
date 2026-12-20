import type { RouteRelease } from "@/lib/suite/adaptive-types";
import raw from "../../../public/benchmark/hybrid-expanded.json";
import { RoutingBoard, type RoutingFilters } from "./routing-board";

const release: RouteRelease = {
  ...raw,
  // JSON widens confidence intervals to number[] and infers different first-call maps per arm.
  reports: raw.reports as unknown as RouteRelease["reports"],
};

export default function HybridLeaderboard(props: RoutingFilters) {
  return <RoutingBoard {...props} run="hybrid" release={release} />;
}
