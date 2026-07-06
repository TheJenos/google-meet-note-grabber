# Meet Captions Webhook

A Chrome extension (Manifest V3, written in **TypeScript + React**) that captures **live Google Meet captions** from the on-screen UI and posts finalized, per-speaker conversation updates to a webhook you configure.

It does **not** record audio. It reads the captions Google Meet already renders in the page, groups them into finalized utterances (debounced), and sends each one as structured JSON.

The popup and options pages are **React apps**; the whole extension is bundled with **Vite + [CRXJS](https://crxjs.dev/)** from `src/` into a loadable extension in `dist/`.

## Features

- Reads Google Meet's live captions via the DOM (no audio/media permissions).
- Debounces caption lines so you get one clean event per finalized utterance instead of a flood of partial text.
- Sends structured JSON (speaker, text, timestamp, session id, meeting URL) to your webhook.
- Configurable webhook URL, debounce window, and optional auth header.
- Toggle capture on/off and see live status (sent count, queue, last error) from the popup.
- Retries with exponential backoff and a persisted queue so transient webhook failures don't drop data.

## Build

Requires Node.js 18+.

```bash
npm install     # install React, Vite, CRXJS, TypeScript, @types/*
npm run build   # type-check, then bundle src/ into dist/
```

Other scripts:

| Script | Description |
| --- | --- |
| `npm run dev` | Vite dev server with HMR for the React popup/options while iterating |
| `npm run build` | Type-check (`tsc --noEmit`) then bundle the extension into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | Type-check only (no emit) |

## Install (load unpacked)

1. Run `npm install && npm run build` to produce `dist/`.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top-right).
4. Click **Load unpacked** and select the **`dist/`** folder.
5. Pin the extension and open its popup to configure the webhook URL.

When you change source, re-run `npm run build` and click the reload icon on the extension card. For fast UI iteration, `npm run dev` serves the React popup/options with hot-module reload.

## Usage

1. Click the extension icon and paste your **Webhook URL**, then **Save**.
2. Toggle **Capture captions** on.
3. Join a Google Meet call and turn on captions (the **CC** / turn on captions button). Caption capture only works while Meet captions are visible.
4. As people speak, finalized utterances are POSTed to your webhook. Watch the popup for live status.

Advanced options (debounce window, auth header) are under **Advanced settings** / the extension's options page.

## Webhook payload

Each conversation block is sent as an HTTP `POST` with `Content-Type: application/json`. Every block has a stable `blockId` and is delivered as two possible event `type`s:

- `caption.created` — the first time a block is finalized.
- `caption.updated` — whenever that same block's text changes afterwards (same `blockId`, full updated `text`).

Receivers can **upsert by `blockId`** to keep a single, growing record per utterance.

```json
{
  "type": "caption.created",
  "blockId": "9d1c7c88-...",
  "sessionId": "b1f2c3d4-...",
  "meetingUrl": "https://meet.google.com/abc-defg-hij",
  "speaker": "Hari Loganathan",
  "text": "Okay, next time I was also going through that.",
  "timestamp": "2026-07-02T09:14:00.000Z"
}
```

When the user leaves the call (or the tab is closed), a single **meeting lifecycle** event is sent so receivers can finalize per-meeting processing (e.g. summarize the captured captions):

```json
{
  "type": "meeting.ended",
  "sessionId": "b1f2c3d4-...",
  "meetingUrl": "https://meet.google.com/abc-defg-hij",
  "reason": "left",
  "timestamp": "2026-07-02T09:45:00.000Z"
}
```

`reason` is `"left"` when Meet's in-call UI disappears (leave/hang-up) or `"unload"` for the best-effort tab-close fallback. The `meetingUrl` matches the value sent with that meeting's caption events.

If you set an auth header in options, it is added to every request (e.g. `Authorization: Bearer <token>`).

### Quick test webhook

You can use any request-capture service (e.g. a `https://webhook.site` URL) as the webhook to see events arrive live.

## Settings

Stored in `chrome.storage.sync`:

| Key | Meaning | Default |
| --- | --- | --- |
| `webhookUrl` | Destination URL for POSTs | `""` |
| `enabled` | Whether capture is active | `false` |
| `debounceMs` | Idle time before a line is finalized | `1500` |
| `authHeaderName` / `authHeaderValue` | Optional auth header | `""` |

## Project structure

```
manifest.json            MV3 manifest (CRXJS reads it; paths point at src/)
vite.config.ts           Vite + React + CRXJS build config
tsconfig.json            TypeScript config (bundler resolution, react-jsx, noEmit)
package.json             Build scripts + dependencies
src/types.ts             Shared TypeScript types (Settings, payload, messages)
src/lib/constants.ts     Defaults, storage keys, caption selectors (single source)
src/lib/storage.ts       Promise-based, typed chrome.storage helpers
src/lib/messaging.ts     Typed chrome.runtime.sendMessage wrapper
src/hooks/useSettings.ts React hook: load/persist/live-sync settings
src/hooks/useStatus.ts   React hook: poll webhook delivery status
src/components/          Reusable UI (Button, TextField, Toggle, Fieldset, StatusPanel)
src/popup/               React popup app (index.html + main.tsx + Popup.tsx)
src/options/             React options app (index.html + main.tsx + Options.tsx)
src/styles/theme.css     Shared design tokens + component styles
src/content.ts           Caption DOM observer + debounce/finalize
src/background.ts        Service worker: webhook POST + retry queue
icons/                   16/48/128 icons
dist/                    Build output (the loadable extension) - git-ignored
```

### Notes on the setup

- **React** renders the popup and options pages. UI is composed from small, reusable components in `src/components/` driven by hooks (`useSettings`, `useStatus`), instead of imperative DOM manipulation.
- **Vite + CRXJS** bundle everything from `src/`. CRXJS reads `manifest.json`, bundles the module service worker and content script, and emits React HTML entry points with a Chrome-safe CSP.
- `src/content.ts` is bundled (as an IIFE) by CRXJS, so it now shares types, constants, and helpers with the rest of the extension instead of duplicating them.
- `src/lib/` centralizes previously duplicated logic: defaults/selectors, `chrome.storage` access, and typed messaging.
- `@types/chrome` provides typings for the `chrome.*` extension APIs.

## Notes & limitations

- Capture is **DOM-based**: Google Meet captions must be turned on in the meeting.
- Google Meet's CSS class names are obfuscated and can change. The caption selectors are consolidated in [`src/lib/constants.ts`](src/lib/constants.ts) (`CAPTION_SELECTORS`) and use ARIA/structural hints with fallbacks, so they're easy to update if Meet changes its markup.
- Speaker attribution depends on what Meet renders; when unavailable it falls back to `"Unknown"`.
