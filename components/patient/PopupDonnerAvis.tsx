"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import BlocAvis from "@/components/patient/BlocAvis";

/*
 * Popup « Donner mon avis », ouverte depuis la carte « À faire » du tableau de
 * bord : noter une consultation honorée sans quitter l'accueil pour la page du
 * rendez-vous. Le formulaire est exactement celui du détail d'un RDV
 * (`BlocAvis`, donc mêmes règles et même policy `ins_avis`) ; seul l'habillage
 * en modale change. Même ossature que `PopupAvis` : portail vers <body>,
 * voile cliquable, Échap pour fermer, feuille en bas sur mobile.
 */
export default function PopupDonnerAvis({
  rendezVousId,
  medecinId,
  medecinNom,
  onFermer,
  onEnregistre,
}: {
  rendezVousId: string;
  medecinId: string;
  medecinNom: string;
  onFermer: () => void;
  /** Appelé après un dépôt réussi, pour rafraîchir la liste « À faire ». */
  onEnregistre: () => void;
}) {
  useEffect(() => {
    const auClavier = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    document.addEventListener("keydown", auClavier);
    return () => document.removeEventListener("keydown", auClavier);
  }, [onFermer]);

  return createPortal(
    <div
      className="ui-overlay-in fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
      onClick={onFermer}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Donner mon avis sur ${medecinNom}`}
        onClick={(e) => e.stopPropagation()}
        className="ui-modal-in relative max-h-[85vh] w-full max-w-[560px] overflow-auto"
      >
        <button
          type="button"
          onClick={onFermer}
          aria-label="Fermer"
          className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full text-lg text-muted transition-colors hover:bg-bg hover:text-ink"
        >
          ✕
        </button>
        <BlocAvis
          rendezVousId={rendezVousId}
          medecinId={medecinId}
          medecinNom={medecinNom}
          honore
          onEnregistre={() => {
            onEnregistre();
            onFermer();
          }}
        />
      </div>
    </div>,
    document.body
  );
}
