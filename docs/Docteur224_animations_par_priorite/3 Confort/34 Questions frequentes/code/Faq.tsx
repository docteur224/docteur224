"use client";

import { useId, useState, type ReactNode } from "react";
import s from "./Faq.module.css";

export type Question = { q: string; a: ReactNode };

export default function Faq({ items }: { items: Question[] }) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className={s.faq}>
      {items.map(({ q, a }, i) => {
        const on = open === i;
        return (
          <div key={q} className={on ? `${s.item} ${s.on}` : s.item}>
            <h3>
              <button type="button" id={`${id}q${i}`} aria-expanded={on} aria-controls={`${id}a${i}`} onClick={() => setOpen(on ? null : i)}>
                {q}
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
              </button>
            </h3>
            <div id={`${id}a${i}`} role="region" aria-labelledby={`${id}q${i}`} className={s.fold}>
              <div><div className={s.answer}>{a}</div></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
