"use client";

import { useEffect, useState, type CSSProperties } from "react";
import s from "./NextVisitRing.module.css";

// Numéro du jour en Guinée, quel que soit le réglage du téléphone
const dayNumber = (d: Date) =>
  Date.parse(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Conakry", year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
  ) / 86400000;

/** Nombre de jours avant le rendez-vous, calculé dans le navigateur (null avant). */
export function useDaysUntil(date: string) {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setDays(dayNumber(new Date(date)) - dayNumber(new Date()));
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [date]);
  return days;
}

const words = (days: number) =>
  days === 0 ? "Aujourd'hui" : days === 1 ? "Demain" : `Dans ${days} jours`;

/** Petite étiquette « Demain », « Dans 3 jours »… à placer près du titre. */
export function DaysLeft({ date }: { date: string }) {
  const days = useDaysUntil(date);
  if (days === null || days < 0) return null;
  return <span className={`${s.badge} ${days === 0 ? s.today : ""}`}>{words(days)}</span>;
}

type Props = {
  /** Date du rendez-vous au format ISO, avec son fuseau */
  date: string;
  /** L'anneau commence à se remplir ce nombre de jours avant */
  windowDays?: number;
};

/** Remplace le rond blanc avec la flèche. À mettre DANS le lien existant. */
export default function NextVisitRing({ date, windowDays = 14 }: Props) {
  const days = useDaysUntil(date);
  const full = days === null || days < 0 ? 0 : Math.min(1, Math.max(0.08, 1 - days / windowDays));

  return (
    <span
      className={`${s.ring} ${days !== null ? s.ready : ""} ${days === 0 ? s.today : ""}`}
      style={{ "--full": full } as CSSProperties}
      aria-hidden="true"
    >
      <svg viewBox="0 0 80 80">
        <circle className={s.track} cx="40" cy="40" r="36" />
        <circle className={s.fill} cx="40" cy="40" r="36" pathLength={1} />
      </svg>
      <span className={s.disc}>
        <svg className={s.arrow} viewBox="0 0 24 24">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </span>
    </span>
  );
}
