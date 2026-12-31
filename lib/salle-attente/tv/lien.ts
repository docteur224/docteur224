"use client";

/*
 * La TV vue de l'accueil : ouvrir sa fenêtre, lui envoyer l'écran à montrer,
 * savoir si elle est toujours là.
 *
 * Chaque page ouverte de l'espace envoie l'état : la TV reste à jour même si
 * l'assistante passe sur « Rendez-vous ». Sans salle choisie, ce module ne lit,
 * n'envoie et n'affiche rien.
 */
import { useSyncExternalStore } from "react";
import { journeeActuelle, relireSiVieux, surJournee } from "@/lib/salle-attente/donnees";
import {
  choisirSalle, dire, ecouter, ecranEtendu, PAGE_TV, RYTHME_PRESENCE, salleChoisie, type PresenceTv,
} from "@/lib/salle-attente/tv/canal";
import { etatTv } from "@/lib/salle-attente/tv/etat";

export interface EtatLien {
  /** La salle montrée. Null : pas de TV. */
  salle: string | null;
  /**
   * attente : on vient d'ouvrir la page ou la fenêtre, la TV n'a pas encore répondu.
   * perdue : fermée, débranchée ou muette. L'accueil doit annoncer à voix haute.
   */
  etat: "attente" | "active" | "perdue";
  presence: PresenceTv | null;
}

const SANS: EtatLien = { salle: null, etat: "attente", presence: null };
let lien = SANS;
const abonnes = new Set<() => void>();
function poser(suite: EtatLien) {
  if (JSON.stringify(suite) === JSON.stringify(lien)) return;
  lien = suite;
  abonnes.forEach((prevenir) => prevenir());
}

/** Au-delà, la TV est tenue pour perdue. */
const SILENCE_MAX = 2.5 * RYTHME_PRESENCE;
/** Une TV rechargée part et revient aussitôt. */
const DELAI_RETOUR = 4_000;

let echeance: ReturnType<typeof setTimeout> | undefined;
/** Sans signe de la TV d'ici là, elle est perdue. */
function attendre(ms: number) {
  clearTimeout(echeance);
  echeance = setTimeout(() => lien.salle && poser({ ...lien, etat: "perdue", presence: null }), ms);
}

function envoyer() {
  const { journee, lueA, decalage, geste } = journeeActuelle();
  if (!lien.salle || !journee) return;
  const etat = etatTv(journee, lien.salle, Date.now() + decalage);
  // Droit retiré, salle fermée ou autre compte : la TV se vide.
  dire(etat ? { type: "etat", etat, lueA: lueA ?? 0, geste, decalage } : { type: "fin" });
}

if (typeof window !== "undefined") {
  const reprendre = () => {
    const salle = salleChoisie();
    if (salle === lien.salle) return;
    poser(salle ? { salle, etat: "attente", presence: null } : SANS);
    clearTimeout(echeance);
    if (!salle) return;
    attendre(DELAI_RETOUR);
    dire({ type: "presence?" });
  };
  reprendre();
  // Un autre onglet a ouvert ou arrêté la TV.
  window.addEventListener("storage", reprendre);

  ecouter((m) => {
    if (m.type === "presence") {
      reprendre();
      // Une fenêtre restée ouverte après la fin de la session : rien à lui montrer.
      if (!lien.salle) return dire({ type: "fin" });
      attendre(SILENCE_MAX);
      poser({ ...lien, etat: "active", presence: m });
      envoyer();
      // Un appel fait depuis un téléphone arrive à la TV par cet ordinateur, même
      // si cette page est derrière une autre et que ses minuteurs dorment.
      relireSiVieux(RYTHME_PRESENCE - 1_000);
    } else if (m.type === "partie" && lien.salle) attendre(DELAI_RETOUR);
  });
  surJournee(envoyer);
}

/* ---- Ouvrir et arrêter ----------------------------------------------------------- */

interface EcranDetaille { availLeft: number; availTop: number; availWidth: number; availHeight: number; isInternal?: boolean }
type AvecEcrans = Window & { getScreenDetails?: () => Promise<{ screens: EcranDetaille[]; currentScreen: EcranDetaille }> };

/**
 * placee : la fenêtre est sur la TV. a_glisser : à l'assistante de la déplacer.
 * un_seul_ecran : rien n'est ouvert, la TV montrerait les noms et les motifs.
 * bloquee : le navigateur a refusé la fenêtre.
 */
export type Ouverture = "placee" | "a_glisser" | "un_seul_ecran" | "bloquee";

/** À appeler dans un clic. */
export async function ouvrirTv(salle: string): Promise<Ouverture> {
  if (ecranEtendu() === false) return "un_seul_ecran";
  let place = "";
  const { getScreenDetails } = window as AvecEcrans;
  if (getScreenDetails) {
    // Autorisation refusée : on ouvre quand même, à glisser vers la TV.
    const details = await getScreenDetails.call(window).catch(() => null);
    const autres = details?.screens.filter((e) => e !== details.currentScreen) ?? [];
    const tv = autres.find((e) => e.isInternal === false) ?? autres[0];
    if (tv) place = `,left=${tv.availLeft},top=${tv.availTop},width=${tv.availWidth},height=${tv.availHeight}`;
  }
  const fenetre = window.open(PAGE_TV, "d224-tv", `popup${place || ",width=960,height=540"}`);
  if (!fenetre) return "bloquee";
  choisirSalle(salle);
  poser({ salle, etat: "attente", presence: null });
  // Le premier chargement peut être lent : on ne crie pas à la panne tout de suite.
  attendre(20_000);
  return place ? "placee" : "a_glisser";
}

export function arreterTv() {
  clearTimeout(echeance);
  choisirSalle(null);
  poser(SANS);
  dire({ type: "fermer" });
}

/** L'état du lien avec la TV. À appeler dans la coquille de l'espace : c'est ce qui la garde à jour. */
export function useTv(): EtatLien {
  return useSyncExternalStore(
    (prevenir) => {
      abonnes.add(prevenir);
      return () => abonnes.delete(prevenir);
    },
    () => lien,
    () => SANS,
  );
}
