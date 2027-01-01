"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import SlotTaken, { type FreeSlot } from "@/components/site/SlotTaken";
import { useDisponibilites } from "@/lib/disponibilites";
import { creneauReservable, formatDateRelative, versISO } from "@/lib/dates";

/*
 * Écran « créneau déjà pris » : affiché quand le serveur refuse la réservation
 * parce que l'horaire vient d'être réservé par quelqu'un d'autre (index unique
 * `uniq_rdv_creneau_occupe` + contrainte anti-chevauchement, migrations 0003 et
 * 0113). Le hook de disponibilités n'est monté QUE lorsque ce composant est
 * rendu — sur le chemin normal, la page de réservation ne le charge pas.
 *
 * Les créneaux proposés sont RELUS côté serveur (mêmes disponibilités que la
 * grille), jamais inventés : l'heure perdue est exclue, et seuls les créneaux
 * encore réservables (délai de prévenance) sont gardés.
 */
const FENETRE_JOURS = 21;

export default function CreneauxProches({
  medecinId,
  date,
  heure,
}: {
  medecinId: string;
  /** Jour de l'horaire perdu (ISO). */
  date: string;
  /** Heure perdue, ex. « 08:30 ». */
  heure: string;
}) {
  const router = useRouter();
  const { creneauxJour } = useDisponibilites(medecinId, { joursAvance: FENETRE_JOURS });
  // Figé au montage : « aujourd'hui » ne doit pas changer d'un rendu à l'autre.
  const [aujourdhui] = useState(() => new Date());

  const slots = useMemo<FreeSlot[]>(() => {
    const out: FreeSlot[] = [];
    for (let i = 0; i < FENETRE_JOURS && out.length < 3; i++) {
      const j = new Date(aujourdhui);
      j.setDate(j.getDate() + i);
      const iso = versISO(j);
      for (const c of creneauxJour(iso)) {
        if (c.statut !== "ouvert") continue;
        if (iso === date && c.heure === heure) continue; // l'horaire perdu
        if (!creneauReservable(iso, c.heure)) continue;
        out.push({ id: `${iso}|${c.heure}`, day: formatDateRelative(iso), time: c.heure });
        if (out.length >= 3) break;
      }
    }
    return out;
  }, [creneauxJour, date, heure, aujourdhui]);

  return (
    <SlotTaken
      time={heure}
      slots={slots}
      onPick={(s) => {
        const iso = s.id.split("|")[0];
        router.push(`/reservation?medecin=${medecinId}&date=${iso}&heure=${encodeURIComponent(s.time)}`);
      }}
      onSeeAll={() => router.push(`/medecin/${medecinId}/creneaux`)}
    />
  );
}
