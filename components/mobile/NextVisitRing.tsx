"use client";

import { useEffect, useState, type CSSProperties } from "react";
import s from "./NextVisitRing.module.css";

// Numéro du jour en Guinée, quel que soit le réglage du téléphone.
const numeroJour = (d: Date) =>
  Date.parse(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Conakry",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d),
  ) / 86400000;

/** Nombre de jours avant le rendez-vous, calculé au navigateur (null avant). */
export function useJoursAvant(date: string) {
  const [jours, setJours] = useState<number | null>(null);
  useEffect(() => {
    const maj = () => setJours(numeroJour(new Date(date)) - numeroJour(new Date()));
    maj();
    document.addEventListener("visibilitychange", maj);
    return () => document.removeEventListener("visibilitychange", maj);
  }, [date]);
  return jours;
}

const mots = (jours: number) =>
  jours === 0 ? "Aujourd'hui" : jours === 1 ? "Demain" : `Dans ${jours} jours`;

/** Étiquette « Demain », « Dans 3 jours »… à placer près du titre. */
export function JoursRestants({ date }: { date: string }) {
  const jours = useJoursAvant(date);
  if (jours === null || jours < 0) return null;
  return (
    <span className={`${s.badge} ${jours === 0 ? s.today : ""}`}>{mots(jours)}</span>
  );
}

type Props = {
  /** Date du rendez-vous au format ISO, avec son fuseau. */
  date: string;
  /** L'anneau commence à se remplir ce nombre de jours avant. */
  windowDays?: number;
};

/** Remplace le rond blanc avec la flèche. À mettre DANS le lien existant. */
export default function NextVisitRing({ date, windowDays = 14 }: Props) {
  const jours = useJoursAvant(date);
  const plein =
    jours === null || jours < 0 ? 0 : Math.min(1, Math.max(0.08, 1 - jours / windowDays));

  return (
    <span
      className={`${s.ring} ${jours !== null ? s.ready : ""} ${jours === 0 ? s.today : ""}`}
      style={{ "--full": plein } as CSSProperties}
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
