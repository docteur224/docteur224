"use client";

import type { ButtonHTMLAttributes } from "react";
import s from "./LoadingButton.module.css";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean };

export default function LoadingButton({ loading = false, className = "", children, onClick, ...rest }: Props) {
  return (
    <button
      {...rest}
      className={`${s.btn} ${loading ? s.busy : ""} ${className}`}
      aria-busy={loading}
      aria-disabled={loading || undefined}
      // Bloque le double envoi sans perdre le focus clavier
      onClick={(e) => (loading ? e.preventDefault() : onClick?.(e))}
    >
      <span className={s.label}>{children}</span>
      <span className={s.spinner} aria-hidden="true" />
    </button>
  );
}
