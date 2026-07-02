// Meet Captions Webhook - background service worker (MV3, module)
// Receives finalized utterances from content scripts and POSTs them to the
// user-configured webhook with retry + a persisted queue.

import type { RuntimeMessage, UtterancePayload, WebhookStatus } from "./types";
import {
  MAX_RETRIES,
  QUEUE_KEY,
  RETRY_BASE_MS,
  STATUS_DEFAULTS,
  STATUS_KEY,
} from "./lib/constants";
import { getLocal, getSettings, setLocal } from "./lib/storage";

interface QueueItem {
  payload: UtterancePayload;
  attempts: number;
  id: string;
}

let flushing = false;

async function updateStatus(patch: Partial<WebhookStatus>): Promise<void> {
  const current = await getLocal<WebhookStatus>(STATUS_KEY, STATUS_DEFAULTS);
  await setLocal<WebhookStatus>(STATUS_KEY, { ...current, ...patch });
}

async function enqueue(payload: UtterancePayload): Promise<void> {
  const queue = await getLocal<QueueItem[]>(QUEUE_KEY, []);
  queue.push({ payload, attempts: 0, id: crypto.randomUUID() });
  await setLocal(QUEUE_KEY, queue);
  await updateStatus({ queued: queue.length });
  void flushQueue();
}

async function postOnce(
  webhookUrl: string,
  headers: Record<string, string>,
  payload: UtterancePayload
): Promise<void> {
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
}

async function flushQueue(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    const settings = await getSettings();
    if (!settings.webhookUrl) {
      await updateStatus({ lastError: "No webhook URL configured." });
      return;
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (settings.authHeaderName && settings.authHeaderValue) {
      headers[settings.authHeaderName] = settings.authHeaderValue;
    }

    let queue = await getLocal<QueueItem[]>(QUEUE_KEY, []);
    while (queue.length > 0) {
      const item = queue[0];
      try {
        await postOnce(settings.webhookUrl, headers, item.payload);
        queue.shift();
        await setLocal(QUEUE_KEY, queue);
        const status = await getLocal<WebhookStatus>(
          STATUS_KEY,
          STATUS_DEFAULTS
        );
        await updateStatus({
          lastSentAt: new Date().toISOString(),
          lastError: null,
          sentCount: (status.sentCount || 0) + 1,
          queued: queue.length,
        });
      } catch (err) {
        item.attempts = (item.attempts || 0) + 1;
        const message = err instanceof Error ? err.message : String(err);
        await updateStatus({ lastError: message });
        if (item.attempts >= MAX_RETRIES) {
          // Drop poison message to avoid blocking the queue forever.
          queue.shift();
          await setLocal(QUEUE_KEY, queue);
          await updateStatus({ queued: queue.length });
        } else {
          await setLocal(QUEUE_KEY, queue);
          const delay = RETRY_BASE_MS * Math.pow(2, item.attempts - 1);
          setTimeout(() => void flushQueue(), delay);
          return; // stop; will resume after backoff
        }
      }
      queue = await getLocal<QueueItem[]>(QUEUE_KEY, []);
    }
  } finally {
    flushing = false;
  }
}

chrome.runtime.onMessage.addListener(
  (msg: RuntimeMessage, _sender, sendResponse) => {
    if (!msg) return undefined;
    switch (msg.kind) {
      case "utterance":
        void enqueue(msg.payload);
        sendResponse({ ok: true });
        return true;
      case "hint":
        void updateStatus({ lastError: msg.message });
        return undefined;
      case "getStatus":
        void getLocal<WebhookStatus>(STATUS_KEY, STATUS_DEFAULTS).then(
          sendResponse
        );
        return true; // async
      case "flush":
        void flushQueue();
        sendResponse({ ok: true });
        return true;
      default:
        return undefined;
    }
  }
);

// Resume any pending queue when the worker spins up.
chrome.runtime.onStartup.addListener(() => void flushQueue());
chrome.runtime.onInstalled.addListener(() => void flushQueue());
void flushQueue();
