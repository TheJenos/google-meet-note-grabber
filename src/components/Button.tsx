import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "link" | "ghost";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  block?: boolean;
}

const VARIANT_CLASS: Record<Variant, string> = {
  primary: "",
  link: "btn--link",
  ghost: "btn--ghost",
};

export function Button({
  variant = "primary",
  block = false,
  className = "",
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = ["btn", VARIANT_CLASS[variant], block ? "btn--block" : "", className]
    .filter(Boolean)
    .join(" ");
  return <button type={type} className={classes} {...rest} />;
}
