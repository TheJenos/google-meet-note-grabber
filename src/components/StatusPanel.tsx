import type { WebhookStatus } from "../types";

interface StatusPanelProps {
  status: WebhookStatus | null;
}

function formatTime(iso: string | null): string {
  if (!iso) return "never";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "never" : date.toLocaleTimeString();
}

// Read-only summary of webhook delivery: counts, last send, last error.
export function StatusPanel({ status }: StatusPanelProps) {
  const sentCount = status?.sentCount ?? 0;
  const queued = status?.queued ?? 0;

  return (
    <div className="status">
      <div className="status__row muted">Status</div>
      <div className="status__row">
        Sent: {sentCount} &middot; Queued: {queued}
      </div>
      <div className="status__row">
        Last sent:{" "}
        <span className={status?.lastSentAt ? undefined : "muted"}>
          {formatTime(status?.lastSentAt ?? null)}
        </span>
      </div>
      {status?.lastError ? (
        <div className="status__row status__row--err">
          Last error: {status.lastError}
        </div>
      ) : null}
    </div>
  );
}
