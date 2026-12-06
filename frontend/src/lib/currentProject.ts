import { useSyncExternalStore } from "react";

/** Project chosen in the sidebar ("all" = every project). Default filter of the board and the item lists; kept per browser. */
const KEY = "sf.currentProject";
const listeners = new Set<() => void>();

function read(): string {
  try { return localStorage.getItem(KEY) || "all"; } catch { return "all"; }
}

export function setCurrentProject(id: string) {
  try { if (id === "all") localStorage.removeItem(KEY); else localStorage.setItem(KEY, id); } catch { /* storage blocked */ }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) l(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(l); window.removeEventListener("storage", onStorage); };
}

export function useCurrentProject(): [string, (id: string) => void] {
  return [useSyncExternalStore(subscribe, read, () => "all"), setCurrentProject];
}

/** True when an item belongs to the current project (or no project is selected). */
export function inProject(current: string, projectId?: string | null) {
  return current === "all" || projectId === current;
}
