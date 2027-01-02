"use client";

import { useEffect, useRef } from "react";
import s from "./ReadingProgress.module.css";

/*
 * Barre de progression de lecture d'un article (anim 45).
 *
 * Elle se cale juste sous l'en-tête et se remplit au fil du défilement. Deux
 * pièges, tous deux dus au chrome partagé (PageContenu) :
 *
 *   • la hauteur de l'en-tête diffère selon l'écran (barre mobile ~56px +
 *     encoche, TopNav 66px sur ordinateur) : on la MESURE au runtime ;
 *
 *   • PageContenu rend ses enfants DEUX fois (un arbre mobile, un arbre web,
 *     l'autre masqué). L'article existe donc en double dans le DOM : on ne le
 *     cible pas par id mais par un sélecteur, et on suit la copie VISIBLE.
 *
 * Sur un article qui tient presque dans un écran, la barre s'efface. En fin
 * de lecture, elle verdit une fois. `prefers-reduced-motion` garde la barre
 * (c'est un repère, pas un ornement) mais coupe l'éclat final et les
 * transitions.
 */
type Props = {
  /** Sélecteur CSS de l'article à suivre (peut matcher les deux copies). */
  cible: string;
  /** Force la hauteur d'en-tête (px). Sinon, mesurée automatiquement. */
  top?: number;
};

/** Bas de l'en-tête fixe/sticky visible, en pixels (0 si aucun). */
function hauteurEntete(): number {
  let bas = 0;
  for (const el of document.querySelectorAll<HTMLElement>(".topbar, nav.sticky, header.sticky")) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.top <= 1) bas = Math.max(bas, r.bottom);
  }
  return bas;
}

/** La copie visible de l'article (l'arbre masqué a une hauteur nulle). */
function articleVisible(cible: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(cible)) {
    if (el.getBoundingClientRect().height > 0) return el;
  }
  return null;
}

export default function ReadingProgress({ cible, top }: Props) {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    let raf = 0;
    let haut = top ?? hauteurEntete();

    const draw = () => {
      raf = 0;
      const article = articleVisible(cible);
      if (!article) {
        el.classList.add(s.short);
        return;
      }
      el.style.top = `${haut}px`;
      const r = article.getBoundingClientRect();
      const route = r.height - (innerHeight - haut); // distance à parcourir
      const p = route <= 0 ? 1 : Math.min(1, Math.max(0, (haut - r.top) / route));
      el.style.setProperty("--p", String(p));
      el.classList.toggle(s.short, route < 200); // article trop court : pas de barre
      el.classList.toggle(s.end, p > 0.995);
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const onResize = () => {
      haut = top ?? hauteurEntete();
      ask();
    };

    draw();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", onResize);
    // Les images qui se chargent changent la hauteur de l'article.
    const ro = new ResizeObserver(ask);
    for (const a of document.querySelectorAll<HTMLElement>(cible)) ro.observe(a);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", ask);
      removeEventListener("resize", onResize);
      ro.disconnect();
    };
  }, [cible, top]);

  return (
    <div ref={bar} className={s.bar} aria-hidden="true">
      <i />
    </div>
  );
}
