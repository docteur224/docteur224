"use client";

import { useState, type InputHTMLAttributes } from "react";
import s from "./PasswordField.module.css";

const WORDS = ["", "Trop faible", "Moyen", "Bon", "Très solide"];

/** Repère visuel seulement : la vraie règle reste vérifiée par le serveur. */
export function strength(p: string) {
  if (!p) return 0;
  if (p.length < 8 || /^(.)\1+$/.test(p) || /^(0?123456789?|azerty|qwerty|password|motdepasse|docteur224)/i.test(p)) return 1;
  const kinds = [/[a-zà-ÿ]/, /[A-ZÀ-Ý]/, /\d/, /[^\wÀ-ÿ]/].filter((r) => r.test(p)).length;
  return Math.min(4, 1 + (kinds > 1 ? 1 : 0) + (p.length >= 12 ? 1 : 0) + (p.length >= 16 || kinds > 2 ? 1 : 0));
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> & {
  value: string;
  /** La jauge : à l'inscription, pas à la connexion */
  meter?: boolean;
};

export default function PasswordField({ value, meter = false, className = "", ...rest }: Props) {
  const [show, setShow] = useState(false);
  const score = strength(value);

  return (
    <div>
      <div className={s.box}>
        <input {...rest} value={value} type={show ? "text" : "password"} className={className} />
        <button type="button" className={show ? `${s.eye} ${s.open}` : s.eye} aria-pressed={show} aria-label="Afficher le mot de passe" onClick={() => setShow(!show)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path className={s.lid} d="M2 12C5 7 8.500 5 12 5s7 2 10 7" />
            <path d="M2 12c3 5 6.500 7 10 7s7-2 10-7" />
            <circle className={s.pupil} cx="12" cy="12" r="3.200" />
            <path className={s.lashes} d="M12 19v3M5.500 17l-1.800 2.200M18.500 17l1.800 2.200" />
          </svg>
        </button>
      </div>
      {meter && (
        <div className={s.meter} data-score={score}>
          <div aria-hidden="true"><i /><i /><i /><i /></div>
          <span role="status">{WORDS[score]}</span>
        </div>
      )}
    </div>
  );
}
