"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import s from "./NextVisit.module.css";

// Numéro du jour en Guinée, quel que soit le réglage du téléphone
const dayNumber = (d: Date) =>
  Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Conakry", year: "numeric", month: "2-digit", day: "2-digit" }).format(d)) / 86400000;

type Props = {
  /** Date du rendez-vous au format ISO */
  date: string;
  /** L'anneau commence à se remplir ce nombre de jours avant */
  windowDays?: number;
  children: ReactNode;
};

export default function NextVisit({ date, windowDays = 14, children }: Props) {
  const [days, setDays] = useState<number | null>(null);

  // Calculé dans le navigateur, et à chaque retour dans l'app
  useEffect(() => {
    const update = () => setDays(dayNumber(new Date(date)) - dayNumber(new Date()));
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [date]);

  const full = days === null ? 0 : Math.min(1, Math.max(0.06, 1 - days / windowDays));
  const text = days === null ? "" : days < 0 ? "Passé" : days === 0 ? "Aujourd'hui" : days === 1 ? "Demain" : `Dans ${days} jours`;

  return (
    <div className={s.card}>
      <span className={s.ring} style={{ "--full": full } as CSSProperties} aria-hidden="true">
        <svg viewBox="0 0 64 64">
          <circle cx="32" cy="32" r="28" />
          <circle className={s.fill} cx="32" cy="32" r="28" pathLength={1} />
        </svg>
        <b>{days === null || days < 0 ? "" : days === 0 ? "J" : `J-${days}`}</b>
      </span>
      <div>
        <strong className={s.when}>{text}</strong>
        {children}
      </div>
    </div>
  );
}
