"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import s from "./VerifiedBadge.module.css";

/**
 * Badge « Vérifié ».
 * - `anime` (défaut true) : le sceau se pose et la coche se dessine une fois,
 *   quand le badge arrive à l'écran. À false (listes), badge immobile.
 * - `explication` : au toucher, ouvre une courte explication de ce qui a été
 *   contrôlé (le badge devient un bouton).
 */
export default function VerifiedBadge({
  label = "Vérifié",
  anime = true,
  explication,
}: {
  label?: string;
  anime?: boolean;
  explication?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  const [ouvert, setOuvert] = useState(false);

  // Se dessine une fois, quand le badge arrive à l'écran (si animé).
  useEffect(() => {
    if (!anime) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setSeen(true);
        io.disconnect();
      },
      { threshold: 1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [anime]);

  // Positionner l'explication (position: fixed) pour qu'elle reste dans l'écran
  // et échappe à tout conteneur qui masque le débordement.
  useLayoutEffect(() => {
    if (!ouvert) return;
    const pop = popRef.current;
    const wrap = ref.current;
    if (!pop || !wrap) return;
    const caler = () => {
      const wr = wrap.getBoundingClientRect();
      const larg = pop.offsetWidth;
      const marge = 8;
      const gauche = Math.min(Math.max(marge, wr.left), window.innerWidth - larg - marge);
      pop.style.left = `${Math.round(gauche)}px`;
      pop.style.top = `${Math.round(wr.bottom + 6)}px`;
    };
    caler();
    window.addEventListener("scroll", caler, true);
    window.addEventListener("resize", caler);
    return () => {
      window.removeEventListener("scroll", caler, true);
      window.removeEventListener("resize", caler);
    };
  }, [ouvert]);

  // Refermer l'explication au clic ailleurs et à Échap.
  useEffect(() => {
    if (!ouvert) return;
    const ailleurs = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOuvert(false);
    };
    const echap = (e: KeyboardEvent) => e.key === "Escape" && setOuvert(false);
    document.addEventListener("click", ailleurs);
    document.addEventListener("keydown", echap);
    return () => {
      document.removeEventListener("click", ailleurs);
      document.removeEventListener("keydown", echap);
    };
  }, [ouvert]);

  const classe = seen ? `${s.badge} ${s.seen}` : s.badge;
  const contenu = (
    <>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          className={s.seal}
          d="m12 1.800 2.900 2.300 3.700-.300.900 3.600 3 2.200-1.400 3.400 1.400 3.400-3 2.200-.900 3.600-3.700-.300L12 24.200l-2.900-2.300-3.700.300-.900-3.600-3-2.200L2.900 13 1.500 9.600l3-2.200.900-3.600 3.700.300z"
          transform="translate(0 -1)"
        />
        <path className={s.tick} pathLength={1} d="m7.500 12.300 3.200 3.200 5.900-6.500" />
      </svg>
      {label}
    </>
  );

  if (!explication) {
    return (
      <span ref={ref} className={classe}>
        {contenu}
      </span>
    );
  }

  return (
    <span ref={ref} className={s.wrap}>
      <button
        type="button"
        className={`${classe} ${s.bouton}`}
        aria-expanded={ouvert}
        onClick={() => setOuvert((v) => !v)}
      >
        {contenu}
      </button>
      {ouvert && (
        <span ref={popRef} className={s.pop} role="status">
          {explication}
        </span>
      )}
    </span>
  );
}
