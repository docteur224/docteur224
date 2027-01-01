"use client";

import { useEffect, useState, type InputHTMLAttributes } from "react";
import s from "./RotatingInput.module.css";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "placeholder"> & {
  /** Garde ce tableau hors du composant parent (constante) */
  examples: string[];
  /** Obligatoire : l'exemple animé n'est pas lu par les lecteurs d'écran */
  "aria-label": string;
};

export default function RotatingInput({ examples, className = "", ...rest }: Props) {
  const [n, setN] = useState(0);

  useEffect(() => {
    if (examples.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (!document.hidden) setN((v) => v + 1);
    }, 2300);
    return () => clearInterval(t);
  }, [examples.length]);

  const at = (i: number) => examples[i % examples.length];

  return (
    <span className={s.wrap}>
      {/* L'espace dans placeholder permet au CSS de savoir si le champ est vide */}
      <input {...rest} placeholder=" " className={`${s.input} ${className}`} />
      <span className={s.hint} aria-hidden="true">
        {n > 0 && <span key={n - 1} className={s.out}>{at(n - 1)}</span>}
        <span key={n} className={n > 0 ? s.in : undefined}>{at(n)}</span>
      </span>
    </span>
  );
}
