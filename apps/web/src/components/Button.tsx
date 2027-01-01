import type { ReactNode } from "react";

interface ButtonProps {
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  type?: "button" | "submit";
  loading?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export function Button({
  children,
  variant = "primary",
  type = "button",
  loading = false,
  disabled = false,
  onClick,
}: ButtonProps) {
  return (
    <button type={type} onClick={onClick} disabled={disabled || loading} className={"btn btn-" + variant}>
      {loading ? "Chargement..." : children}
    </button>
  );
}
