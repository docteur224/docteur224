"use client";

import type { CSSProperties } from "react";
import s from "./CompteARebours.module.css";

/** « Dans 2 jours », « Demain », « Aujourd'hui » — texte simple du rebours. */
export function motsJours(jours: number | null): string {
  if (jours === null) return "";
  if (jours < 0) return "Passé";
  if (jours === 0) return "Aujourd'hui";
  if (jours === 1) return "Demain";
  return `Dans ${jours} jours`;
}

/**
 * Anneau de compte à rebours (présentational : reçoit le nombre de jours,
 * calculé une seule fois par la carte via useJoursAvant). Vide deux semaines
 * avant, plein le jour du rendez-vous. Au centre : « J-3 », puis « J ».
 */
export default function CompteARebours({
  jours,
  windowDays = 14,
}: {
  jours: number | null;
  windowDays?: number;
}) {
  const plein = jours === null ? 0 : Math.min(1, Math.max(0.06, 1 - jours / windowDays));
  const centre = jours === null || jours < 0 ? "" : jours === 0 ? "J" : `J-${jours}`;
  return (
    <span className={s.ring} style={{ "--full": plein } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="28" />
        <circle className={s.fill} cx="32" cy="32" r="28" pathLength={1} />
      </svg>
      <b>{centre}</b>
    </span>
  );
}
