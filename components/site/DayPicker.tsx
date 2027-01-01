"use client";

import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import s from "./DayPicker.module.css";

/** id au format AAAA-MM-JJ : il sert aussi à savoir si l'on avance ou recule */
export type Day = { id: string; top: string; number: string; bottom: string; disabled?: boolean };

type Props = {
  /** Les jours visibles (4 par exemple) */
  days: Day[];
  value: string;
  onChange: (id: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
  /** Les horaires du jour, dans des balises <section> */
  children: ReactNode;
};

/** Retient le sens du dernier changement : avant ou après */
function useDirection(id: string) {
  const [state, set] = useState({ id, dir: "" });
  if (state.id === id) return state.dir;
  const dir = id > state.id ? s.right : s.left;
  set({ id, dir });
  return dir;
}

export default function DayPicker({ days, value, onChange, onPrev, onNext, children }: Props) {
  const slide = useDirection(value);
  const page = useDirection(days[0]?.id ?? "");
  const at = days.findIndex((d) => d.id === value);

  return (
    <>
      <div className={s.row}>
        <button type="button" className={s.arrow} onClick={onPrev} disabled={!onPrev} aria-label="Jours précédents">‹</button>
        <div className={s.view}>
          <div
            key={days[0]?.id}
            className={`${s.strip} ${page}`}
            style={{ "--n": days.length, "--i": Math.max(at, 0) } as CSSProperties}
          >
            <span className={s.pill} style={{ opacity: at < 0 ? 0 : 1 }} aria-hidden="true" />
            {days.map((d) => (
              <button
                key={d.id}
                type="button"
                className={s.day}
                aria-pressed={d.id === value}
                disabled={d.disabled}
                onClick={() => onChange(d.id)}
              >
                {d.top}<b>{d.number}</b>{d.bottom}
              </button>
            ))}
          </div>
        </div>
        <button type="button" className={s.arrow} onClick={onNext} disabled={!onNext} aria-label="Jours suivants">›</button>
      </div>
      <div className={`${s.content} ${slide}`}>
        <Fragment key={value}>{children}</Fragment>
      </div>
    </>
  );
}
