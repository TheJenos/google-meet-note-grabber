// Typed helper around chrome.runtime.sendMessage so callers get the correct
// response type for each message kind and don't repeat the callback dance.

import type { MessageResponseMap, RuntimeMessage } from "../types";

export function sendMessage<K extends RuntimeMessage["kind"]>(
  message: Extract<RuntimeMessage, { kind: K }>
): Promise<MessageResponseMap[K] | undefined> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        // Reading lastError avoids "Unchecked runtime.lastError" noise when
        // there is no receiver (e.g. background asleep, no content script).
        void chrome.runtime.lastError;
        resolve(response as MessageResponseMap[K] | undefined);
      });
    } catch {
      resolve(undefined);
    }
  });
}
