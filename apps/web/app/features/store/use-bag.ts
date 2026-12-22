import { useMemo, useSyncExternalStore } from "react";
import type { SiteCatalog } from "../site/catalog-reader";
import { type BagEntry, bagLines, parseBag } from "./bag";

const key = "romantize-bag";
const listeners = new Set<() => void>();
/** Used only where the browser refuses to store anything. */
let unsaved = "";

function read() {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return unsaved;
  }
}

/** Changes the bag as it is now, even if another tab changed it meanwhile. Tells whether anything changed. */
export function changeBag(change: (bag: BagEntry[]) => BagEntry[]) {
  const before = parseBag(read());
  const after = change(before);
  if (after === before) return false;
  unsaved = JSON.stringify(after);
  try {
    localStorage.setItem(key, unsaved);
  } catch {
    // It stays only while this page is open.
  }
  for (const listener of listeners) listener();
  return true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Other tabs, and a page the browser brings back as it was left.
  window.addEventListener("storage", listener);
  window.addEventListener("pageshow", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener("pageshow", listener);
  };
}

/** What is in the bag. Null until the browser has read it, and while the catalog cannot be read. */
export function useBag({ products, state }: SiteCatalog) {
  const stored = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(
    () => (stored === null || state === "none" ? null : bagLines(parseBag(stored), products)),
    [stored, state, products],
  );
}
