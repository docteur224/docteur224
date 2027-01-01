"use client";

import type { CSSProperties } from "react";
import s from "./CodeInput.module.css";

type Props = {
  value: string;
  onChange: (code: string) => void;
  /** Appelé quand toutes les cases sont remplies */
  onComplete: (code: string) => void;
  status?: "idle" | "checking" | "ok" | "error";
  length?: number;
  name?: string;
  autoFocus?: boolean;
};

export default function CodeInput({ value, onChange, onComplete, status = "idle", length = 6, name, autoFocus }: Props) {
  return (
    <div className={`${s.box} ${s[status]}`} style={{ "--n": length } as CSSProperties}>
      {/* Un seul vrai champ, invisible : le code du SMS se remplit et se colle d'un coup */}
      <input
        className={s.input}
        name={name}
        value={value}
        autoFocus={autoFocus}
        readOnly={status === "checking" || status === "ok"}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label={`Code à ${length} chiffres`}
        aria-invalid={status === "error"}
        onChange={(e) => {
          const code = e.target.value.replace(/\D/g, "").slice(0, length);
          if (code === value) return;
          onChange(code);
          if (code.length === length) onComplete(code);
        }}
      />
      <div className={s.cells} aria-hidden="true">
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            className={`${s.cell} ${value[i] ? s.full : ""} ${i === Math.min(value.length, length - 1) ? s.here : ""}`}
            style={{ "--i": i } as CSSProperties}
          >
            {value[i] && <b>{value[i]}</b>}
          </span>
        ))}
      </div>
    </div>
  );
}
