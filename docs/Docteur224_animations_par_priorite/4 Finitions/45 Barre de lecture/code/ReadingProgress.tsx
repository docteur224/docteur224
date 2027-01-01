"use client";

import { useEffect, useRef } from "react";
import s from "./ReadingProgress.module.css";

type Props = {
  /** id de la balise <article> */
  articleId: string;
  /** Hauteur de l'en-tête fixe, en pixels */
  top?: number;
};

export default function ReadingProgress({ articleId, top = 66 }: Props) {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const article = document.getElementById(articleId);
    const el = bar.current;
    if (!article || !el) return;
    let raf = 0;

    const draw = () => {
      raf = 0;
      const r = article.getBoundingClientRect();
      const road = r.height - (innerHeight - top); // distance à parcourir
      const p = road <= 0 ? 1 : Math.min(1, Math.max(0, (top - r.top) / road));
      el.style.setProperty("--p", String(p));
      el.classList.toggle(s.short, road < 200); // article trop court : pas de barre
      el.classList.toggle(s.end, p > 0.995);
    };
    const ask = () => { raf ||= requestAnimationFrame(draw); };

    draw();
    addEventListener("scroll", ask, { passive: true });
    const ro = new ResizeObserver(ask); // les images chargées changent la hauteur
    ro.observe(article);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", ask); ro.disconnect(); };
  }, [articleId, top]);

  return <div ref={bar} className={s.bar} style={{ top }} aria-hidden="true"><i /></div>;
}
