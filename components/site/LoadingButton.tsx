"use client";

import type { ButtonHTMLAttributes } from "react";
import s from "./LoadingButton.module.css";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean;
  /** Boutons placés dans une rangée : le libellé s'efface et le spinner prend
   *  sa place sans que le bouton se rétrécisse en rond. */
  inline?: boolean;
};

export default function LoadingButton({
  loading = false,
  inline = false,
  className = "",
  children,
  onClick,
  ...rest
}: Props) {
  return (
    <button
      {...rest}
      className={`${s.btn} ${inline ? s.inline : ""} ${loading ? s.busy : ""} ${className}`}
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
