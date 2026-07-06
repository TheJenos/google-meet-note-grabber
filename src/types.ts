// Shared types for the Meet Captions Webhook extension.
// Imported with `import type` only, so this module is fully erased at runtime.

export interface Settings {
  webhookUrl: string;
  enabled: boolean;
  autoCaptions: boolean;
  debounceMs: number;
  authHeaderName: string;
  authHeaderValue: string;
}

// A conversation block is emitted when it's first finalized ("created") and
// again whenever its text changes afterwards ("updated"). The blockId is
// stable across both, so receivers can upsert by it.
export type CaptionEventType = "caption.created" | "caption.updated";

export interface UtterancePayload {
  type: CaptionEventType;
  blockId: string;
  sessionId: string;
  meetingUrl: string;
  speaker: string;
  text: string;
  timestamp: string;
}

// Emitted once when the user leaves / the meeting ends. Receivers can use this
// to finalize per-meeting processing (e.g. summarize the captured captions).
export type MeetingEventType = "meeting.ended";

export interface MeetingEventPayload {
  type: MeetingEventType;
  sessionId: string;
  meetingUrl: string;
  timestamp: string;
  reason: "left" | "unload";
}

// Anything the extension POSTs to the configured webhook.
export type WebhookPayload = UtterancePayload | MeetingEventPayload;

export interface WebhookStatus {
  lastSentAt: string | null;
  lastError: string | null;
  sentCount: number;
  queued: number;
}

export interface ContentStatus {
  enabled: boolean;
  hasCaptionRoot: boolean;
  sessionId: string | null;
}

export type RuntimeMessage =
  | { kind: "utterance"; payload: WebhookPayload }
  | { kind: "hint"; message: string }
  | { kind: "getStatus" }
  | { kind: "flush" }
  | { kind: "getContentStatus" };

export type MessageResponseMap = {
  utterance: { ok: true };
  hint: void;
  getStatus: WebhookStatus;
  flush: { ok: true };
  getContentStatus: ContentStatus;
};
