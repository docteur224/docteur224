"use client";

import { useEffect, useState, type ReactNode } from "react";
import s from "@/components/mobile/CollapsingTitle.module.css";

/*
 * Titre de la barre haute mobile qui garde le nom visible : « Profil du
 * médecin » tant que le nom défile dans la page, puis photo + nom dès qu'il
 * passe sous la barre. Les deux titres occupent la même case et se croisent.
 */
type Props = {
  /** Titre de départ, ex. « Profil du médecin ». */
  title: string;
  name: string;
  /** Petite photo ou initiales, 32px. */
  photo: ReactNode;
  /** id de l'élément du nom dans la page, à surveiller. */
  watchId: string;
  /** Hauteur de la barre fixe, en pixels. */
  headerHeight?: number;
};

export default function CollapsingTitle({ title, name, photo, watchId, headerHeight = 56 }: Props) {
  const [passe, setPasse] = useState(false);

  useEffect(() => {
    const el = document.getElementById(watchId);
    if (!el) return;
    const io = new IntersectionObserver(
      // Le nom est-il passé SOUS la barre ?
      ([e]) => setPasse(!e.isIntersecting && e.boundingClientRect.top < headerHeight),
      { rootMargin: `-${headerHeight}px 0px 0px 0px` }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [watchId, headerHeight]);

  return (
    <div className={passe ? `${s.swap} ${s.passed}` : s.swap}>
      <span className={s.title} aria-hidden={passe}>
        {title}
      </span>
      <span className={s.doctor} aria-hidden={!passe}>
        {photo}
        <b>{name}</b>
      </span>
    </div>
  );
}
