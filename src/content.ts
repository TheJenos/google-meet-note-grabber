// Meet Captions Webhook - content script
// Observes Google Meet's on-screen captions and emits finalized per-speaker
// utterances (debounced) to the background service worker.
//
// CRXJS bundles this module (as an IIFE) so it can share types, constants, and
// helpers with the rest of the extension instead of duplicating them.

import type {
  CaptionEventType,
  ContentStatus,
  MeetingEventPayload,
  UtterancePayload,
} from "./types";
import { CAPTION_SELECTORS, SETTINGS_DEFAULTS } from "./lib/constants";
import { getSettings, onSyncChanged } from "./lib/storage";
import { sendMessage } from "./lib/messaging";

interface TrackRecord {
  timer: ReturnType<typeof setTimeout> | null;
  lastText: string;
  speaker: string;
  sentText: string;
  // Stable id for this conversation block across create + update events.
  blockId: string;
  // Whether the "caption.created" event has already been emitted.
  created: boolean;
}

interface ContentState {
  enabled: boolean;
  autoCaptions: boolean;
  debounceMs: number;
  sessionId: string | null;
  observer: MutationObserver | null;
  tracked: WeakMap<Element, TrackRecord>;
  scanInterval: ReturnType<typeof setInterval> | null;
  captionRoot: Element | null;
  autoInterval: ReturnType<typeof setInterval> | null;
  // Meeting path we've already auto-enabled captions for, so we don't fight
  // the user if they deliberately turn captions back off.
  autoEnabledFor: string | null;
  // Meeting lifecycle tracking so we can emit a single "meeting.ended" event.
  meetingMonitor: ReturnType<typeof setInterval> | null;
  inCall: boolean;
  // URL captured when the call started, so the end event matches the meeting
  // the captions were stored under (Meet's URL can change on the "left" screen).
  meetingUrl: string | null;
}

const state: ContentState = {
  enabled: SETTINGS_DEFAULTS.enabled,
  autoCaptions: SETTINGS_DEFAULTS.autoCaptions,
  debounceMs: SETTINGS_DEFAULTS.debounceMs,
  sessionId: null,
  observer: null,
  tracked: new WeakMap<Element, TrackRecord>(),
  scanInterval: null,
  captionRoot: null,
  autoInterval: null,
  autoEnabledFor: null,
  meetingMonitor: null,
  inCall: false,
  meetingUrl: null,
};

function log(...args: unknown[]): void {
  console.debug("[MeetCaptionsWebhook]", ...args);
}

function clean(s: string | null | undefined): string {
  return (s || "").replace(/\s+/g, " ").trim();
}

// --- Caption DOM discovery -------------------------------------------------
function findCaptionRoot(): Element | null {
  // Prefer a role="region" whose aria-label mentions captions.
  const regions = document.querySelectorAll<HTMLElement>('div[role="region"]');
  for (const r of regions) {
    const label = (r.getAttribute("aria-label") || "").toLowerCase();
    if (label.includes("caption")) return r;
  }
  // Fallback: any container that already holds caption entries.
  const entry = document.querySelector<HTMLElement>(CAPTION_SELECTORS.entry);
  if (entry) {
    const region = entry.closest<HTMLElement>('div[role="region"]');
    return region || entry.parentElement;
  }
  return null;
}

// Extract { speaker, text } from a single caption entry node.
function parseLine(
  lineNode: Element | null
): { speaker: string; text: string } | null {
  if (!lineNode) return null;
  let speaker = "";
  let text = "";

  const nameEl = lineNode.querySelector<HTMLElement>(CAPTION_SELECTORS.speaker);
  if (nameEl) speaker = clean(nameEl.textContent);

  const textEl = lineNode.querySelector<HTMLElement>(CAPTION_SELECTORS.text);
  if (textEl) {
    text = clean(textEl.textContent);
  } else {
    // Fallback: whole-node text minus the speaker name prefix.
    text = clean(lineNode.textContent);
  }

  // If the speaker name leaked into the text (fallback path), strip it.
  if (speaker && text.startsWith(speaker)) {
    text = clean(text.slice(speaker.length));
  }

  if (!text) return null;
  return { speaker: speaker || "Unknown", text };
}

// Identify individual caption entry nodes within the caption root.
function getLineNodes(root: Element | null): Element[] {
  if (!root) return [];

  // Preferred path: explicit caption entries. This naturally excludes the
  // non-caption children Meet renders in the region (e.g. the hidden control
  // and the "Jump to the most recent captions" button).
  const entries = Array.from(
    root.querySelectorAll<HTMLElement>(CAPTION_SELECTORS.entry)
  );
  if (entries.length > 0) return entries;

  // Fallback heuristic when the entry class changes: parse direct children
  // and keep only the outermost nodes that yield caption-like text.
  const candidates = root.querySelectorAll<HTMLElement>(":scope > div");
  const lines: Element[] = [];
  candidates.forEach((node) => {
    // Skip obvious controls/buttons.
    if (node.querySelector("button") && !node.querySelector(CAPTION_SELECTORS.text)) {
      return;
    }
    if (parseLine(node)) lines.push(node);
  });
  return lines.filter((n) => !lines.some((o) => o !== n && o.contains(n)));
}

// --- Finalize / debounce ---------------------------------------------------
function scheduleFinalize(lineNode: Element): void {
  const parsed = parseLine(lineNode);
  if (!parsed) return;

  let rec = state.tracked.get(lineNode);
  if (!rec) {
    rec = {
      timer: null,
      lastText: "",
      speaker: "",
      sentText: "",
      blockId: crypto.randomUUID(),
      created: false,
    };
    state.tracked.set(lineNode, rec);
  }
  rec.lastText = parsed.text;
  rec.speaker = parsed.speaker;

  if (rec.timer) clearTimeout(rec.timer);
  rec.timer = setTimeout(() => finalize(lineNode), state.debounceMs);
}

function finalize(lineNode: Element): void {
  const rec = state.tracked.get(lineNode);
  if (!rec) return;
  const parsed =
    parseLine(lineNode) || { speaker: rec.speaker, text: rec.lastText };
  const text = parsed.text || rec.lastText;
  if (!text) return;

  // Nothing changed since the last event for this block.
  if (text === rec.sentText) return;

  const speaker = parsed.speaker || rec.speaker || "Unknown";
  rec.speaker = speaker;
  rec.sentText = text;

  // First finalize = block created; any later change = block updated. The full
  // current text is sent each time so receivers can upsert by blockId.
  if (rec.created) {
    emit("caption.updated", rec, speaker, text);
  } else {
    rec.created = true;
    emit("caption.created", rec, speaker, text);
  }
}

function emit(
  type: CaptionEventType,
  rec: TrackRecord,
  speaker: string,
  text: string
): void {
  if (!state.enabled) return;
  const payload: UtterancePayload = {
    type,
    blockId: rec.blockId,
    sessionId: state.sessionId || crypto.randomUUID(),
    meetingUrl: location.href,
    speaker,
    text,
    timestamp: new Date().toISOString(),
  };
  log("emit", payload);
  void sendMessage({ kind: "utterance", payload });
}

// --- Observer lifecycle ----------------------------------------------------
function startObserving(): void {
  stopObserving();
  state.sessionId = state.sessionId || crypto.randomUUID();

  const attach = (): boolean => {
    const root = findCaptionRoot();
    state.captionRoot = root;
    if (!root) return false;

    state.observer = new MutationObserver(() => {
      getLineNodes(root).forEach(scheduleFinalize);
    });
    state.observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    getLineNodes(root).forEach(scheduleFinalize);
    log("observing caption root", root);
    return true;
  };

  if (!attach()) {
    state.scanInterval = setInterval(() => {
      if (attach() && state.scanInterval) {
        clearInterval(state.scanInterval);
        state.scanInterval = null;
      }
    }, 2000);
  }
}

function stopObserving(): void {
  if (state.observer) {
    state.observer.disconnect();
    state.observer = null;
  }
  if (state.scanInterval) {
    clearInterval(state.scanInterval);
    state.scanInterval = null;
  }
  state.tracked = new WeakMap<Element, TrackRecord>();
}

// --- Auto-enable captions --------------------------------------------------
// Finds Google Meet's captions toggle button. Its aria-label switches between
// "Turn on captions" and "Turn off captions" depending on state.
function findCaptionButton(): HTMLElement | null {
  const buttons = document.querySelectorAll<HTMLElement>(
    'button[aria-label], [role="button"][aria-label]'
  );
  for (const btn of buttons) {
    const label = (btn.getAttribute("aria-label") || "").toLowerCase();
    if (label.includes("caption")) return btn;
  }
  return null;
}

// One attempt to turn captions on for the current meeting. Clicks the toggle
// only when captions are currently off, and only once per meeting.
function maybeAutoEnableCaptions(): void {
  if (!state.autoCaptions) return;

  const meetingKey = location.pathname;
  if (state.autoEnabledFor === meetingKey) return;

  // Captions already rendering means they're on; mark handled.
  if (findCaptionRoot()) {
    state.autoEnabledFor = meetingKey;
    return;
  }

  const btn = findCaptionButton();
  if (!btn) return; // not in a call yet; keep polling

  const label = (btn.getAttribute("aria-label") || "").toLowerCase();
  if (label.includes("turn on")) {
    btn.click();
    state.autoEnabledFor = meetingKey;
    log("auto-enabled captions for", meetingKey);
  } else if (label.includes("turn off")) {
    state.autoEnabledFor = meetingKey; // already on
  }
}

function startAutoCaptions(): void {
  stopAutoCaptions();
  maybeAutoEnableCaptions();
  // Poll because the in-call UI (and the caption button) mounts asynchronously
  // after "Join now", and the user may move between meetings in the same tab.
  state.autoInterval = setInterval(maybeAutoEnableCaptions, 2000);
}

function stopAutoCaptions(): void {
  if (state.autoInterval) {
    clearInterval(state.autoInterval);
    state.autoInterval = null;
  }
}

function applyAutoCaptions(autoCaptions: boolean): void {
  state.autoCaptions = autoCaptions;
  if (autoCaptions) {
    state.autoEnabledFor = null; // re-evaluate current meeting immediately
    startAutoCaptions();
  } else {
    stopAutoCaptions();
  }
}

// --- Meeting lifecycle -----------------------------------------------------
// Google Meet's hang-up/leave control is a button whose aria-label mentions
// "leave call" (or "leave"). It only exists while you're in a call, so its
// presence is a reliable "in a call" signal.
function findLeaveButton(): HTMLElement | null {
  const buttons = document.querySelectorAll<HTMLElement>(
    'button[aria-label], [role="button"][aria-label]'
  );
  for (const btn of buttons) {
    const label = (btn.getAttribute("aria-label") || "").toLowerCase();
    if (label.includes("leave call") || label.includes("leave the call")) {
      return btn;
    }
  }
  return null;
}

function isInCall(): boolean {
  return !!findLeaveButton() || !!findCaptionRoot();
}

// Detects the in-call -> not-in-call transition and emits meeting.ended once.
function checkMeetingState(): void {
  const nowIn = isInCall();
  if (nowIn && !state.inCall) {
    state.inCall = true;
    state.meetingUrl = location.href;
    state.sessionId = state.sessionId || crypto.randomUUID();
  } else if (!nowIn && state.inCall) {
    state.inCall = false;
    emitMeetingEnded("left");
  }
}

function startMeetingMonitor(): void {
  if (state.meetingMonitor) return;
  checkMeetingState();
  state.meetingMonitor = setInterval(checkMeetingState, 2000);
}

function emitMeetingEnded(reason: MeetingEventPayload["reason"]): void {
  if (!state.enabled) return;
  const payload: MeetingEventPayload = {
    type: "meeting.ended",
    sessionId: state.sessionId || crypto.randomUUID(),
    meetingUrl: state.meetingUrl || location.href,
    timestamp: new Date().toISOString(),
    reason,
  };
  log("emit", payload);
  void sendMessage({ kind: "utterance", payload });
}

function notifyCaptionsHint(): void {
  setTimeout(() => {
    if (state.enabled && !findCaptionRoot()) {
      void sendMessage({
        kind: "hint",
        message:
          "Turn on captions in Google Meet (CC button) to start capturing.",
      });
    }
  }, 4000);
}

function applyEnabled(enabled: boolean): void {
  state.enabled = enabled;
  if (state.enabled) {
    startObserving();
    notifyCaptionsHint();
  } else {
    stopObserving();
  }
}

// --- Settings wiring -------------------------------------------------------
function loadSettings(): void {
  void getSettings().then((cfg) => {
    state.debounceMs = cfg.debounceMs || SETTINGS_DEFAULTS.debounceMs;
    applyEnabled(cfg.enabled);
    applyAutoCaptions(cfg.autoCaptions);
  });
}

onSyncChanged((changes) => {
  if (changes.debounceMs) {
    state.debounceMs =
      Number(changes.debounceMs.newValue) || SETTINGS_DEFAULTS.debounceMs;
  }
  if (changes.enabled) {
    applyEnabled(Boolean(changes.enabled.newValue));
  }
  if (changes.autoCaptions) {
    applyAutoCaptions(Boolean(changes.autoCaptions.newValue));
  }
});

chrome.runtime.onMessage.addListener((msg: { kind?: string }, _sender, sendResponse) => {
  if (msg && msg.kind === "getContentStatus") {
    const response: ContentStatus = {
      enabled: state.enabled,
      hasCaptionRoot: !!findCaptionRoot(),
      sessionId: state.sessionId,
    };
    sendResponse(response);
  }
  return true;
});

// Best-effort fallback: if the tab/page is torn down while still in a call
// (tab closed, hard navigation), try to flag the meeting as ended.
window.addEventListener("pagehide", () => {
  if (state.inCall) {
    state.inCall = false;
    emitMeetingEnded("unload");
  }
});

loadSettings();
startMeetingMonitor();
