"use client";

import { useEffect, useState, type ReactNode } from "react";
import s from "./CollapsingTitle.module.css";

type Props = {
  /** Titre de départ, ex. « Profil du médecin » */
  title: string;
  name: string;
  /** Petite photo ou initiales, 32px */
  photo: ReactNode;
  /** id du nom du médecin dans la page */
  watchId: string;
  /** Hauteur de l'en-tête fixe, en pixels */
  headerHeight?: number;
};

export default function CollapsingTitle({ title, name, photo, watchId, headerHeight = 66 }: Props) {
  const [passed, setPassed] = useState(false);

  useEffect(() => {
    const el = document.getElementById(watchId);
    if (!el) return;
    const io = new IntersectionObserver(
      // Le nom est-il passé sous l'en-tête ?
      ([e]) => setPassed(!e.isIntersecting && e.boundingClientRect.top < headerHeight),
      { rootMargin: `-${headerHeight}px 0px 0px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [watchId, headerHeight]);

  return (
    <div className={passed ? `${s.swap} ${s.passed}` : s.swap}>
      <span className={s.title} aria-hidden={passed}>{title}</span>
      <span className={s.doctor} aria-hidden={!passed}>{photo}<b>{name}</b></span>
    </div>
  );
}
