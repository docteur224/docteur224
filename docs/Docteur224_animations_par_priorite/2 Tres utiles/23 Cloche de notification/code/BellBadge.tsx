"use client";

import { useState, type ReactNode } from "react";
import s from "./BellBadge.module.css";

type Props = {
  /** Le vrai nombre, même au-dessus de 9 */
  count: number;
  /** L'icône de cloche actuelle */
  children: ReactNode;
};

export default function BellBadge({ count, children }: Props) {
  const [last, setLast] = useState(count);
  const [rings, setRings] = useState(0);

  // Sonne seulement si le nombre augmente, jamais au chargement de la page
  if (count !== last) {
    setLast(count);
    if (count > last) setRings(rings + 1);
  }

  return (
    <span className={s.wrap}>
      <span key={rings} className={rings ? `${s.bell} ${s.ring}` : s.bell}>{children}</span>
      {count > 0 && (
        <span key={`n${rings}`} className={rings ? `${s.count} ${s.pop}` : s.count}>{count > 9 ? "9+" : count}</span>
      )}
    </span>
  );
}
