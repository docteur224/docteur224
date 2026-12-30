"use client";

import { useEffect, useState } from "react";
import { Bouton } from "@/components/vitalis/base";
import { ShieldAlert } from "@/components/vitalis/icones";
import type { DossierPatient } from "@/lib/pro";

/**
 * Au-delà, la liste occuperait trop de hauteur pour rester collée en haut
 * d'un téléphone : elle reste entière, en tête de page.
 */
const LONGUEUR_COLLANTE = 90;

const ID_LISTE = "allergies-du-patient";

/** Le bandeau peut-il rester collé en haut de l'écran avec les onglets ? */
export const bandeauCollant = (dossier: DossierPatient | null) =>
  (dossier?.infos?.allergies.join(", ").length ?? 0) <= LONGUEUR_COLLANTE;

/**
 * Allergies d'un patient : dossier, ordonnance, relecture d'un document.
 *
 * Quatre états, tous écrits : en cours de lecture, NON LUES, aucune
 * renseignée, ou la liste entière. Ne jamais dire « aucune » après un échec :
 * il ne dit rien du patient, et ferait prescrire à l'aveugle. Ne jamais
 * replier ni tronquer. Les couleurs sont celles des statuts, qu'aucune
 * couleur personnalisée ne change.
 */
export function Allergies({ id, allergies, consigne, onRelire }: {
  id?: string;
  /** `undefined` : lecture en cours ; `null` : lecture échouée. */
  allergies: string[] | null | undefined;
  /** Ce que l'échec empêche, sur l'écran où l'on se trouve. */
  consigne: string;
  onRelire: () => Promise<void>;
}) {
  const [enCours, setEnCours] = useState(false);

  if (allergies === undefined) return <div className="vt-allergies"><p>Allergies : lecture en cours…</p></div>;
  if (allergies === null) {
    return (
      <div className="vt-allergies" data-alerte="" role="alert">
        <ShieldAlert />
        <p>Allergies non lues : la lecture du dossier a échoué. {consigne}</p>
        <Bouton
          enCours={enCours}
          onClick={async () => {
            setEnCours(true);
            await onRelire();
            setEnCours(false);
          }}
        >
          Réessayer
        </Bouton>
      </div>
    );
  }
  if (allergies.length === 0) return <div className="vt-allergies"><p>Allergies : aucune renseignée</p></div>;
  return (
    <div id={id} className="vt-allergies" data-alerte="">
      <ShieldAlert />
      <p>{allergies.length > 1 ? "Allergies" : "Allergie"} : {allergies.join(", ")}</p>
    </div>
  );
}

/** En tête du dossier, dans toutes ses rubriques. */
export default function BandeauAllergies({ dossier, onRelire }: {
  dossier: DossierPatient | null;
  onRelire: () => Promise<void>;
}) {
  return (
    <Allergies
      id={ID_LISTE} allergies={dossier ? (dossier.infos?.allergies ?? null) : undefined}
      consigne="Ne prescrivez pas sans les avoir vérifiées." onRelire={onRelire}
    />
  );
}

/** Liste trop longue pour rester collée : dès qu'elle sort de l'écran, un rappel prend sa place et y ramène. */
export function RappelAllergies({ nombre }: { nombre: number }) {
  const [sortie, setSortie] = useState(false);
  useEffect(() => {
    const liste = document.getElementById(ID_LISTE);
    if (!liste) return;
    // Entière sous l'en-tête (64 px), ou considérée comme sortie.
    const observateur = new IntersectionObserver(([e]) => setSortie(e.intersectionRatio < 0.99), {
      rootMargin: "-64px 0px 0px", threshold: [0, 0.99, 1],
    });
    observateur.observe(liste);
    return () => observateur.disconnect();
  }, []);
  if (!sortie) return null;
  return (
    <button
      type="button" className="vt-allergies" data-alerte=""
      onClick={() => document.getElementById(ID_LISTE)?.scrollIntoView({ block: "center" })}
    >
      <ShieldAlert />
      <p>{nombre} allergies : relire la liste</p>
    </button>
  );
}
