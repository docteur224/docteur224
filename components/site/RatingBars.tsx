"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import s from "./RatingBars.module.css";

type Props = {
  /** Nombre d'avis pour 5, 4, 3, 2 et 1 étoile, dans cet ordre */
  counts: [number, number, number, number, number];
};

export default function RatingBars({ counts }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const total = counts.reduce((a, b) => a + b, 0);
  const mean = total ? counts.reduce((sum, n, i) => sum + n * (5 - i), 0) / total : 0;

  // Se remplit une fois, quand le bloc arrive à l'écran
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      setSeen(true);
      io.disconnect();
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [total]);

  if (!total) return <p className={s.none}>Pas encore d&apos;avis. Seuls les patients venus en rendez-vous peuvent en laisser un.</p>;

  return (
    <div ref={ref} className={seen ? `${s.box} ${s.seen}` : s.box}>
      <div className={s.mean}>
        <b>{mean.toFixed(1).replace(".", ",")}<span className={s.sr}> sur 5</span></b>
        <span className={s.stars} style={{ "--w": `${(mean / 5) * 100}%` } as CSSProperties} aria-hidden="true">★★★★★</span>
        <small>{total} avis</small>
      </div>
      <ul>
        {counts.map((n, i) => (
          <li key={i} style={{ "--i": i, "--p": n / total } as CSSProperties}>
            <span aria-hidden="true">{5 - i} ★</span>
            <span className={s.bar} aria-hidden="true"><i /></span>
            <span aria-hidden="true">{n}</span>
            <span className={s.sr}>{5 - i} {i === 4 ? "étoile" : "étoiles"} : {n} avis</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
