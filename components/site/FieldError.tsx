"use client";

import { useState, type ReactNode } from "react";
import s from "./FieldError.module.css";

type Props = {
  /** Utilise le même id dans aria-describedby sur le champ */
  id: string;
  /** Le message, ou rien si tout va bien */
  error?: string | null;
  /** Le libellé et le champ */
  children: ReactNode;
};

export default function FieldError({ id, error, children }: Props) {
  // Garde le dernier texte pendant que le message se replie
  const [last, setLast] = useState(error ?? "");
  if (error && error !== last) setLast(error);

  return (
    <div className={error ? `${s.field} ${s.bad}` : s.field}>
      {children}
      <div className={s.fold}>
        <div>
          <p id={id} className={s.text} role="alert">
            {error && <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.500" /><path d="M12 7v6M12 16.500v.1" /></svg>}
            <span aria-hidden={!error}>{error || last}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
