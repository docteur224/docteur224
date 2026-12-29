"use client";

import { useState } from "react";
import Icone from "@/components/site/Icone";

/*
 * Les informations médicales n'ont pas pu être lues.
 *
 * Ne jamais remplacer ce bloc par « aucune allergie » : un échec de lecture ne
 * dit rien du patient, et le taire ferait prescrire à l'aveugle.
 */
export default function AllergiesNonLues({
  suite,
  onRelire,
}: {
  /** Ce que l'échec empêche, sur l'écran où l'on se trouve. */
  suite: string;
  onRelire: () => Promise<void>;
}) {
  const [enCours, setEnCours] = useState(false);

  async function relire() {
    if (enCours) return;
    setEnCours(true);
    await onRelire();
    setEnCours(false);
  }

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-2 rounded-[10px] border border-red-line bg-red-soft px-3 py-2.5 text-[12.5px] font-bold text-red"
    >
      <Icone nom="alerte" taille={15} className="flex-none" />
      <span className="min-w-[180px] flex-1">Allergies non lues : la lecture du dossier a échoué. {suite}</span>
      <button
        type="button"
        onClick={relire}
        disabled={enCours}
        className="min-h-11 flex-none rounded-[9px] border-[1.5px] border-red-line bg-white px-3 text-[12px] font-bold text-red disabled:opacity-60"
      >
        {enCours ? "Lecture…" : "Réessayer"}
      </button>
    </div>
  );
}
