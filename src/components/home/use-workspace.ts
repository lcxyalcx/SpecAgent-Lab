"use client";

import { useSyncExternalStore } from "react";

// Existing saved experiments use fragments. Public sections have their own
// anchors and never mount the studio or fetch an experiment.
function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
}

function workspace() {
  return (
    /^#(dataset|overview|history|compare|cases|review|settings)(?:\/|$)/.test(location.hash) ||
    (!location.hash && new URLSearchParams(location.search).has("experiment"))
  );
}
export function useWorkspace() {
  return useSyncExternalStore(subscribe, workspace, () => false);
}
