/*
 * L'échange entre la page de l'accueil et la fenêtre de la TV, sur le même
 * ordinateur : BroadcastChannel, sans passer par internet.
 */
import type { EtatTv } from "@/lib/salle-attente/tv/etat";

export const PAGE_TV = "/ecran-appel";
const NOM = "d224-tv";
/** Gardé entre deux visites : la salle à montrer. Absent : pas de TV, et rien ne s'en occupe. */
const CHOIX = "d224-tv";

/** La TV signale sa présence à ce rythme. */
export const RYTHME_PRESENCE = 5_000;

export type VersLaTv =
  | {
    type: "etat";
    etat: EtatTv;
    /** Lecture de la base, puis dernier geste : le plus récent des deux onglets l'emporte. */
    lueA: number;
    geste: number;
    /** Heure du serveur moins heure de l'appareil. */
    decalage: number;
  }
  | { type: "fin" } | { type: "fermer" } | { type: "presence?" };

export interface PresenceTv {
  type: "presence";
  /** « a_demarrer » : la fenêtre a été rechargée, le navigateur y attend un clic avant tout son. */
  son: "actif" | "a_demarrer" | "coupe";
  /** Faux : plus de deuxième écran, ou mode « Dupliquer ». Null : ce navigateur ne le dit pas. */
  etendu: boolean | null;
  /** Clés des appels annoncés par une voix enregistrée. */
  annonces: string[];
}
export type DeLaTv = PresenceTv | { type: "partie" };

type Message = VersLaTv | DeLaTv;

const canal = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(NOM);
export const dire = (m: Message) => canal?.postMessage(m);
export function ecouter(faire: (m: Message) => void): () => void {
  const recu = (e: MessageEvent<Message>) => faire(e.data);
  canal?.addEventListener("message", recu);
  return () => canal?.removeEventListener("message", recu);
}

export function salleChoisie(): string | null {
  try {
    return localStorage.getItem(CHOIX);
  } catch {
    return null;
  }
}
export function choisirSalle(salle: string | null) {
  try {
    if (salle) localStorage.setItem(CHOIX, salle);
    else localStorage.removeItem(CHOIX);
  } catch { /* Stockage fermé : la TV sera à rouvrir après un rechargement. */ }
}

/** Fin de session : la TV ne garde aucun nom à l'écran. */
export function oublierTv() {
  if (!salleChoisie()) return;
  choisirSalle(null);
  dire({ type: "fin" });
}

/** Le deuxième écran est-il là ? Null : ce navigateur ne le dit pas. */
export function ecranEtendu(): boolean | null {
  return (window.screen as Screen & { isExtended?: boolean }).isExtended ?? null;
}
