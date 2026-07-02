// Single source of truth for defaults, storage keys, and DOM selectors shared
// across the background worker, content script, and React UIs.

import type { Settings, WebhookStatus } from "../types";

export const SETTINGS_DEFAULTS: Settings = {
  webhookUrl: "",
  enabled: false,
  autoCaptions: false,
  debounceMs: 1500,
  authHeaderName: "",
  authHeaderValue: "",
};

export const STATUS_DEFAULTS: WebhookStatus = {
  lastSentAt: null,
  lastError: null,
  sentCount: 0,
  queued: 0,
};

// chrome.storage.local keys used by the background worker.
export const STATUS_KEY = "status";
export const QUEUE_KEY = "queue";

// Delivery tuning.
export const MAX_RETRIES = 4;
export const RETRY_BASE_MS = 1000;

// Debounce bounds enforced by the options UI.
export const DEBOUNCE_MIN_MS = 300;
export const DEBOUNCE_MAX_MS = 10000;

// Google Meet's class names are obfuscated and change over time. These are the
// single place to update caption selectors. Each value is a comma-separated
// CSS selector list, ordered most-specific-first.
export const CAPTION_SELECTORS = {
  // A single spoken caption entry within the caption root.
  entry: ".nMcdL",
  // Speaker name element inside an entry.
  speaker: ".NWpY1d, .KcIKyf, [data-self-name], .zs7s8d",
  // Caption text element inside an entry.
  text: ".ygicle, .VbkSUe, .iTTPOb, .bh44bd",
} as const;
