"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import s from "./WizardSteps.module.css";

type Props = {
  /** Ex. ["Compte", "Profil médical", "Lieu d'exercice", …] */
  steps: string[];
  /** Étape en cours, à partir de 0 */
  current: number;
  /** Le formulaire de l'étape */
  children: ReactNode;
};

export default function WizardSteps({ steps, current, children }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const before = useRef(current);
  const next = steps[current + 1];

  // Anime le contenu sans le recréer : aucune saisie n'est perdue
  useLayoutEffect(() => {
    const from = before.current;
    before.current = current;
    if (from === current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    panel.current?.animate(
      [{ opacity: 0, transform: `translateX(${current > from ? 44 : -44}px)` }, { opacity: 1, transform: "none" }],
      { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" },
    );
  }, [current]);

  return (
    <div className={s.wrap}>
      <div className={s.head}>
        <p className={s.count} aria-live="polite">
          Étape {current + 1} sur {steps.length}
          <b key={current}>{steps[current]}</b>
        </p>
        <span className={s.next}>{next ? `Ensuite : ${next}` : "Dernière étape"}</span>
      </div>
      <div className={s.bar} aria-hidden="true">
        <i style={{ transform: `scaleX(${(current + 1) / steps.length})` }} />
      </div>
      <div ref={panel}>{children}</div>
    </div>
  );
}
