"use client";

import { useState, type CSSProperties, type PointerEvent } from "react";
import s from "./StarRating.module.css";

const WORDS = ["", "Décevant", "Moyen", "Bien", "Très bien", "Excellent"];

type Props = { value: number; onChange: (note: number) => void; name?: string; legend?: string };

export default function StarRating({ value, onChange, name = "note", legend = "Votre note" }: Props) {
  const [last, setLast] = useState({ value, from: value });
  if (last.value !== value) setLast({ value, from: last.value });

  // Le doigt peut glisser d'une étoile à l'autre
  function slide(e: PointerEvent<HTMLDivElement>) {
    if (e.type === "pointermove" && !e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    const note = Math.min(5, Math.max(1, Math.ceil(((e.clientX - r.left) / r.width) * 5)));
    if (note !== value) onChange(note);
  }

  return (
    <fieldset className={s.box}>
      <legend>{legend}</legend>
      <div
        className={s.stars}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); slide(e); }}
        onPointerMove={slide}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= value ? `${s.star} ${s.on}` : s.star} style={{ "--i": Math.max(0, n - last.from - 1) } as CSSProperties}>
            <input type="radio" name={name} value={n} checked={n === value} onChange={() => onChange(n)} aria-label={`${n} sur 5, ${WORDS[n]}`} />
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.800 2.850 5.900 6.450.9-4.700 4.500 1.150 6.400L12 17.400l-5.750 3.100 1.150-6.400L2.700 9.600l6.450-.9z" /></svg>
          </label>
        ))}
      </div>
      <p className={s.word} aria-hidden="true"><span key={value}>{WORDS[value]}</span></p>
    </fieldset>
  );
}
