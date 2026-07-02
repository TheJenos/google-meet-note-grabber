import { useCallback, useEffect, useState } from "react";
import type { Settings } from "../types";
import { SETTINGS_DEFAULTS } from "../lib/constants";
import { getSettings, onSyncChanged, setSettings } from "../lib/storage";

export interface UseSettings {
  settings: Settings;
  loaded: boolean;
  /** Persist a partial update to chrome.storage.sync. */
  update: (patch: Partial<Settings>) => Promise<void>;
}

// Loads settings, keeps them in sync with storage changes made elsewhere
// (e.g. popup toggle reflected in the options page), and exposes a setter.
export function useSettings(): UseSettings {
  const [settings, setLocalState] = useState<Settings>(SETTINGS_DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    getSettings().then((cfg) => {
      if (!active) return;
      setLocalState(cfg);
      setLoaded(true);
    });

    const unsubscribe = onSyncChanged((changes) => {
      setLocalState((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(changes) as (keyof Settings)[]) {
          const change = changes[key];
          if (change) next[key] = change.newValue as never;
        }
        return next;
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const update = useCallback(async (patch: Partial<Settings>) => {
    setLocalState((prev) => ({ ...prev, ...patch }));
    await setSettings(patch);
  }, []);

  return { settings, loaded, update };
}
