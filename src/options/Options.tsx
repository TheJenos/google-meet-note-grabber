import { useEffect, useRef, useState } from "react";
import { Button } from "../components/Button";
import { Fieldset } from "../components/Fieldset";
import { TextField } from "../components/TextField";
import { Toggle } from "../components/Toggle";
import { useSettings } from "../hooks/useSettings";
import {
  DEBOUNCE_MAX_MS,
  DEBOUNCE_MIN_MS,
  SETTINGS_DEFAULTS,
} from "../lib/constants";
import type { Settings } from "../types";

function clampDebounce(value: number): number {
  if (!Number.isFinite(value)) return SETTINGS_DEFAULTS.debounceMs;
  return Math.min(DEBOUNCE_MAX_MS, Math.max(DEBOUNCE_MIN_MS, value));
}

export function Options() {
  const { settings, loaded, update } = useSettings();
  const [form, setForm] = useState<Settings>(SETTINGS_DEFAULTS);
  const [saved, setSaved] = useState(false);
  const seededRef = useRef(false);
  const savedTimer = useRef<number | undefined>(undefined);

  // Seed the editable form once, then let the user drive it.
  useEffect(() => {
    if (loaded && !seededRef.current) {
      setForm(settings);
      seededRef.current = true;
    }
  }, [loaded, settings]);

  useEffect(() => () => window.clearTimeout(savedTimer.current), []);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSave = async () => {
    const debounceMs = clampDebounce(Number(form.debounceMs));
    const next: Settings = {
      webhookUrl: form.webhookUrl.trim(),
      authHeaderName: form.authHeaderName.trim(),
      authHeaderValue: form.authHeaderValue.trim(),
      enabled: form.enabled,
      autoCaptions: form.autoCaptions,
      debounceMs,
    };
    setForm(next);
    await update(next);
    setSaved(true);
    window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(false), 1500);
  };

  return (
    <>
      <h1 className="options__title">Meet Captions Webhook</h1>
      <p className="options__intro">
        Capture live Google Meet captions and send finalized conversation
        updates to your webhook.
      </p>

      <Fieldset legend="Webhook">
        <TextField
          type="url"
          label="Webhook URL"
          placeholder="https://example.com/webhook"
          hint="Finalized utterances are POSTed here as JSON."
          value={form.webhookUrl}
          onChange={(e) => set("webhookUrl", e.target.value)}
        />
        <TextField
          type="text"
          label="Auth header name (optional)"
          placeholder="Authorization"
          value={form.authHeaderName}
          onChange={(e) => set("authHeaderName", e.target.value)}
        />
        <TextField
          type="text"
          label="Auth header value (optional)"
          placeholder="Bearer <token>"
          value={form.authHeaderValue}
          onChange={(e) => set("authHeaderValue", e.target.value)}
        />
      </Fieldset>

      <Fieldset legend="Capture">
        <div className="options__toggle-row">
          <Toggle
            id="enabled"
            label="Enable caption capture"
            checked={form.enabled}
            onChange={(checked) => set("enabled", checked)}
          />
          <label htmlFor="enabled">Enable caption capture</label>
        </div>

        <div className="options__toggle-row">
          <Toggle
            id="autoCaptions"
            label="Auto-turn on captions in every meeting"
            checked={form.autoCaptions}
            onChange={(checked) => set("autoCaptions", checked)}
          />
          <label htmlFor="autoCaptions">
            Auto-turn on captions in every meeting
          </label>
        </div>
        <TextField
          type="number"
          label="Finalize debounce (ms)"
          min={DEBOUNCE_MIN_MS}
          max={DEBOUNCE_MAX_MS}
          step={100}
          hint={`How long a caption line must stop changing before it's sent as final. Default ${SETTINGS_DEFAULTS.debounceMs}.`}
          value={form.debounceMs}
          onChange={(e) => set("debounceMs", Number(e.target.value))}
        />
      </Fieldset>

      <div className="options__actions">
        <Button onClick={handleSave}>Save settings</Button>
        {saved ? <span className="options__saved">Saved</span> : null}
      </div>
    </>
  );
}
