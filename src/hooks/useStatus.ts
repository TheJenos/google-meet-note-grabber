import { useEffect, useState } from "react";
import type { WebhookStatus } from "../types";
import { sendMessage } from "../lib/messaging";

// Polls the background worker for the current webhook delivery status.
export function useStatus(pollMs = 1500): WebhookStatus | null {
  const [status, setStatus] = useState<WebhookStatus | null>(null);

  useEffect(() => {
    let active = true;

    const refresh = async () => {
      const next = await sendMessage({ kind: "getStatus" });
      if (active && next) setStatus(next);
    };

    void refresh();
    const timer = window.setInterval(refresh, pollMs);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pollMs]);

  return status;
}
