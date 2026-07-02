import { useId } from "react";
import type { ReactNode } from "react";

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  id?: string;
  disabled?: boolean;
}

// Accessible on/off switch used for the "capture captions" control.
export function Toggle({ checked, onChange, label, id, disabled }: ToggleProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <span className="switch">
      <input
        id={inputId}
        className="switch__input"
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-label={typeof label === "string" ? label : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch__slider" />
    </span>
  );
}
