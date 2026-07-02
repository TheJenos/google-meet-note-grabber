import { useEffect, useRef, useState } from "react";
import { Button } from "../components/Button";
import { TextField } from "../components/TextField";
import { Toggle } from "../components/Toggle";
import { StatusPanel } from "../components/StatusPanel";
import { useSettings } from "../hooks/useSettings";
import { useStatus } from "../hooks/useStatus";

export function Popup() {
  const { settings, loaded, update } = useSettings();
  const status = useStatus();

  const [urlDraft, setUrlDraft] = useState("");
  const [saved, setSaved] = useState(false);
  const editedRef = useRef(false);
  const savedTimer = useRef<number | undefined>(undefined);

  // Seed the input once settings load, then leave user edits alone.
  useEffect(() => {
    if (loaded && !editedRef.current) setUrlDraft(settings.webhookUrl);
  }, [loaded, settings.webhookUrl]);

  useEffect(() => () => window.clearTimeout(savedTimer.current), []);

  const handleSave = async () => {
    await update({ webhookUrl: urlDraft.trim() });
    editedRef.current = false;
    setSaved(true);
    window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(false), 1200);
  };

  return (
    <>
      <h1 className="popup__title">
        <span className={`dot${settings.enabled ? " dot--on" : ""}`} />
        Meet Captions Webhook
      </h1>

      <div className="popup__row">
        <label htmlFor="enabled">Capture captions</label>
        <Toggle
          id="enabled"
          label="Capture captions"
          checked={settings.enabled}
          onChange={(checked) => void update({ enabled: checked })}
        />
      </div>

      <div className="popup__row">
        <label htmlFor="autoCaptions">Auto-on captions every meet</label>
        <Toggle
          id="autoCaptions"
          label="Automatically turn on captions in every meeting"
          checked={settings.autoCaptions}
          onChange={(checked) => void update({ autoCaptions: checked })}
        />
      </div>

      <TextField
        id="webhookUrl"
        type="url"
        label="Webhook URL"
        placeholder="https://example.com/webhook"
        value={urlDraft}
        onChange={(e) => {
          editedRef.current = true;
          setUrlDraft(e.target.value);
        }}
      />

      <Button className="popup__save" block onClick={handleSave}>
        {saved ? "Saved" : "Save"}
      </Button>

      <StatusPanel status={status} />

      <Button
        className="popup__advanced"
        variant="link"
        block
        onClick={() => chrome.runtime.openOptionsPage()}
      >
        Advanced settings
      </Button>
    </>
  );
}
