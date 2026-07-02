// Promise-based, typed wrappers around chrome.storage. Centralizes the
// callback -> Promise conversion that was previously duplicated across files.

import type { Settings } from "../types";
import { SETTINGS_DEFAULTS } from "./constants";

export function getSettings(): Promise<Settings> {
  return new Promise((resolve) => {
    chrome.storage.sync.get(SETTINGS_DEFAULTS, (cfg) =>
      resolve(cfg as Settings)
    );
  });
}

export function setSettings(patch: Partial<Settings>): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.sync.set(patch, () => resolve());
  });
}

export function getLocal<T>(key: string, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    chrome.storage.local.get({ [key]: fallback }, (r) => resolve(r[key] as T));
  });
}

export function setLocal<T>(key: string, value: T): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: value }, () => resolve());
  });
}

type SyncChangeHandler = (
  changes: Record<string, chrome.storage.StorageChange>
) => void;

// Subscribe to chrome.storage.sync changes; returns an unsubscribe function.
export function onSyncChanged(handler: SyncChangeHandler): () => void {
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    area: string
  ) => {
    if (area === "sync") handler(changes);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
