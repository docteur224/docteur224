"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AvatarMedecin from "@/components/site/AvatarMedecin";
import PanneauReservation from "@/components/site/PanneauReservation";

/*
 * Liste des médecins d'un établissement, sur sa fiche publique.
 *
 * Deux accès par carte :
 *   · le nom/l'avatar ET un lien explicite « Voir le profil » ouvrent la fiche
 *     complète du médecin (/medecin/[id]) ;
 *   · « Prendre rendez-vous » n'ouvre PLUS une page : il déploie une popup qui
 *     embarque le vrai panneau de réservation (PanneauReservation), le même que
 *     la fiche médecin. Le patient choisit date + horaire sans quitter la fiche
 *     de l'établissement ; « Continuer » poursuit vers /reservation comme avant.
 *
 * Composant client (état de la popup) ; les données des médecins sont calculées
 * côté serveur et passées en props sérialisables.
 */

export interface MedecinCarteEtab {
  id: string;
  /** Nom complet, « Dr Fatoumata Camara ». */
  nom: string;
  specialite: string;
  photoUrl: string | null;
  initiales: string;
  gradient: string;
  dispoTexte: string | null;
  dispoAujourdhui: boolean;
  joursFermes: number[];
  horizonMois: number;
}

export default function MedecinsEtablissement({
  medecins,
}: {
  medecins: MedecinCarteEtab[];
}) {
  const [actif, setActif] = useState<MedecinCarteEtab | null>(null);

  // Verrou de défilement + Échap tant que la popup est ouverte.
  useEffect(() => {
    if (!actif) return;
    document.body.style.overflow = "hidden";
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActif(null);
    };
    document.addEventListener("keydown", surTouche);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", surTouche);
    };
  }, [actif]);

  if (medecins.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-white px-4 py-10 text-center">
        <div className="mb-2 text-3xl" aria-hidden>
          🩺
        </div>
        <b className="block text-[14px] font-extrabold">
          Aucun médecin en ligne pour le moment
        </b>
        <p className="mt-1 text-[12.5px] text-muted">
          Cet établissement n’a pas encore de praticien réservable sur Docteur 224.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {medecins.map((m) => (
          <article
            key={m.id}
            className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4"
          >
            <Link href={`/medecin/${m.id}`} className="flex items-center gap-3">
              <AvatarMedecin
                photoUrl={m.photoUrl}
                initiales={m.initiales}
                gradient={m.gradient}
                taille={54}
                arrondi={16}
              />
              <span className="min-w-0">
                <b className="block truncate text-[14px] font-extrabold">{m.nom}</b>
                <span className="block truncate text-[12.5px] font-bold text-teal">
                  {m.specialite}
                </span>
                {m.dispoTexte ? (
                  <span
                    className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      m.dispoAujourdhui
                        ? "bg-green-soft text-green"
                        : "bg-teal-soft text-blue"
                    }`}
                  >
                    🕐 {m.dispoTexte}
                  </span>
                ) : (
                  <span className="mt-1 inline-block text-[11px] font-semibold text-muted">
                    Aucun créneau en ligne
                  </span>
                )}
              </span>
            </Link>

            <div className="mt-auto flex items-center gap-2">
              <Link
                href={`/medecin/${m.id}`}
                className="inline-flex flex-none items-center justify-center rounded-xl border-[1.5px] border-line bg-white px-3 py-2.5 text-[13px] font-bold text-blue transition-colors hover:bg-bg"
              >
                Voir le profil
              </Link>
              <button
                type="button"
                onClick={() => setActif(m)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal px-4 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-teal-hover"
              >
                📅 Prendre rendez-vous
              </button>
            </div>
          </article>
        ))}
      </div>

      {actif && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Réserver avec ${actif.nom}`}
          onClick={() => setActif(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[22px] bg-white sm:max-h-[88vh] sm:rounded-[22px]"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center gap-3 border-b border-line px-4 py-3">
              <AvatarMedecin
                photoUrl={actif.photoUrl}
                initiales={actif.initiales}
                gradient={actif.gradient}
                taille={42}
                arrondi={13}
              />
              <div className="min-w-0 flex-1">
                <b className="block truncate text-[14px] font-extrabold">{actif.nom}</b>
                <span className="block truncate text-[12px] font-bold text-teal">
                  {actif.specialite}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActif(null)}
                aria-label="Fermer"
                className="grid h-9 w-9 flex-none place-items-center rounded-full border border-line text-lg text-muted transition-colors hover:bg-bg"
              >
                ✕
              </button>
            </header>

            <div className="overflow-y-auto p-4">
              {/* Le panneau porte déjà sa propre carte (bordure/ombre) ; dans la
                  popup on le laisse tel quel, il reste autonome. */}
              <PanneauReservation
                medecinId={actif.id}
                joursFermes={actif.joursFermes}
                horizonMois={actif.horizonMois}
              />
              <Link
                href={`/medecin/${actif.id}`}
                className="mt-3 block text-center text-[12.5px] font-bold text-teal hover:underline"
              >
                Voir le profil complet du médecin →
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
