"use client";

import { useState, type ReactNode } from "react";
import s from "./BellBadge.module.css";

/**
 * Cloche de notifications animée.
 * - La cloche se balance une seule fois, de moins en moins fort, quand le
 *   nombre de non-lues AUGMENTE (jamais au chargement, jamais à la baisse :
 *   une cloche qui s'agite sans arrêt finit ignorée).
 * - La pastille rebondit en même temps.
 * Respecte `prefers-reduced-motion` (tout s'affiche, rien ne bouge).
 */
export default function BellBadge({
  count,
  children,
  max = 9,
}: {
  /** Le vrai nombre de non-lues. */
  count: number;
  /** La cloche (icône) à animer. */
  children: ReactNode;
  /** Au-delà, on affiche « N+ ». */
  max?: number;
}) {
  const [last, setLast] = useState(count);
  const [rings, setRings] = useState(0);

  // Sonne seulement si le nombre augmente, jamais au chargement.
  if (count !== last) {
    setLast(count);
    if (count > last) setRings((n) => n + 1);
  }

  return (
    <span className={s.wrap}>
      <span key={rings} className={rings ? `${s.bell} ${s.ring}` : s.bell}>
        {children}
      </span>
      {count > 0 && (
        <span key={`n${rings}`} className={rings ? `${s.count} ${s.pop}` : s.count}>
          {count > max ? `${max}+` : count}
        </span>
      )}
    </span>
  );
}
