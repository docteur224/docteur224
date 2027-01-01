import type { CSSProperties } from "react";
import s from "./BookingSteps.module.css";

type Props = {
  /** Ex. ["Créneau", "Informations", "Confirmation"] */
  steps: string[];
  /** Étape en cours, à partir de 0. steps.length = tout est terminé. */
  current: number;
};

export default function BookingSteps({ steps, current }: Props) {
  return (
    <ol className={s.steps} style={{ "--n": steps.length } as CSSProperties} aria-label="Étapes de la réservation">
      {steps.map((label, i) => (
        <li
          key={label}
          className={i < current ? s.done : i === current ? s.now : undefined}
          aria-current={i === current ? "step" : undefined}
        >
          <span className={s.dot} aria-hidden="true">
            <b>{i + 1}</b>
            <svg viewBox="0 0 24 24"><path d="m6 12.500 4 4 8-9" pathLength={1} /></svg>
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}
