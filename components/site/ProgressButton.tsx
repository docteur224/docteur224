"use client";

import type { ButtonHTMLAttributes, CSSProperties } from "react";
import s from "./ProgressButton.module.css";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Nombre de champs obligatoires, cases à cocher comprises. */
  total: number;
  /** Nombre de champs déjà valides. */
  done: number;
  /** Touché trop tôt : place le curseur dans le premier champ manquant. */
  onMissing?: () => void;
};

/**
 * Bouton qui se remplit au fil des champs valides. Tant qu'il manque un champ,
 * il dit lequel (« Encore 3 champs ») ; une fois complet, il devient le libellé
 * d'action avec un petit rebond. Respecte prefers-reduced-motion.
 */
export default function ProgressButton({
  total,
  done,
  onMissing,
  onClick,
  children,
  className = "",
  ...rest
}: Props) {
  const left = Math.max(0, total - done);
  const ready = left === 0;
  const text = ready ? children : left === 1 ? "Encore 1 champ" : `Encore ${left} champs`;

  return (
    <button
      {...rest}
      className={`${s.btn} ${ready ? s.ready : ""} ${className}`}
      style={{ "--p": total ? Math.min(1, done / total) : 1 } as CSSProperties}
      aria-disabled={!ready}
      onClick={(e) => {
        if (ready) return onClick?.(e);
        e.preventDefault();
        onMissing?.();
      }}
    >
      <i aria-hidden="true" />
      <span key={ready ? "pret" : left}>{text}</span>
    </button>
  );
}
