"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { creerRessourceSession } from "@/lib/ressource-session";
import { fusionner, type Journee, type OrdreFile, type PatientSalle, type Seuils } from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";
import { creerClientNavigateur } from "@/lib/supabase/client";

/*
 * Salle d'attente : lecture de la journée et envoi des gestes.
 *
 * Une seule journée en mémoire pour toute la page, relue à intervalle régulier
 * tant qu'un écran la regarde. Les règles sont dans la base (migration 0114) :
 * ici, on envoie un geste et on affiche ce qu'elle répond.
 */

/* ---- Mes médecins ------------------------------------------------------------ */

export interface MedecinConfie {
  id: string;
  nom: string;
  principal: boolean;
  statut: "invite" | "accepte";
  droits: Record<string, boolean>;
  /** Absente tant qu'aucune salle n'est active pour ce médecin. */
  salle?: { id: string; retard_min: number } | null;
}

const ressourceMedecins = creerRessourceSession<MedecinConfie[]>(async () => {
  const client = creerClientNavigateur();
  const { data: auth } = await client.auth.getSession();
  if (!auth.session) return null;
  const { data, error } = await client.rpc("mes_medecins");
  if (error) throw new Error(error.message);
  return data as MedecinConfie[];
});

/** Les médecins du compte connecté, invitations comprises. Vide en cas de panne : les écrans gardent le médecin principal. */
export function useMesMedecins() {
  const { valeur, chargement } = ressourceMedecins.useValeur();
  const tous = valeur ?? AUCUN;
  return { tous, acceptes: tous.filter((m) => m.statut === "accepte"), chargement, relire: ressourceMedecins.rafraichir };
}
const AUCUN: MedecinConfie[] = [];

/* ---- Appels à la base ----------------------------------------------------------- */

interface Echec { message: string; code?: string }
export type Reponse<R> = { valeur: R; erreur?: undefined } | { erreur: string; conflit: boolean; valeur?: undefined };

const estReseau = (e: Echec) => !e.code && /fetch|network|load failed/i.test(e.message);

/** Appelle une fonction de la base. Coupure passagère : un second essai, sans risque si `args` porte un `p_action`. */
export async function appeler<R>(fonction: string, args: Record<string, unknown> = {}): Promise<Reponse<R>> {
  const client = creerClientNavigateur();
  let { data, error } = await client.rpc(fonction, args);
  if (error && estReseau(error) && args.p_action) {
    await new Promise((r) => setTimeout(r, 800));
    ({ data, error } = await client.rpc(fonction, args));
  }
  if (!error) return { valeur: data as R };
  return {
    erreur: estReseau(error) ? T.erreurs.reseau : error.code === "PGRST202" ? T.erreurs.indisponible : error.message,
    conflit: error.code === "PT409",
  };
}

/* ---- La journée, partagée par toute la page ---------------------------------------- */

interface Etat {
  journee: Journee | null;
  /** La dernière lecture a échoué : ce qui est affiché peut dater. */
  erreur: string | null;
  /** Dernière lecture réussie, à l'heure du serveur. */
  lueA: number | null;
  /** Heure du serveur moins heure de l'appareil : une horloge mal réglée ne fausse pas les attentes. */
  decalage: number;
}

const DEPART: Etat = { journee: null, erreur: null, lueA: null, decalage: 0 };
let etat = DEPART;
let compte: string | null = null;
/** Une lecture partie avant un geste rapporterait l'état d'avant : elle ne compte pas. */
let tour = 0;
const abonnes = new Map<() => void, number>();
let minuteur: ReturnType<typeof setTimeout> | undefined;

function poser(suivant: Etat) {
  etat = suivant;
  abonnes.forEach((_, prevenir) => prevenir());
}

export async function relireJournee(): Promise<void> {
  const mien = ++tour;
  const { data: auth } = await creerClientNavigateur().auth.getSession();
  const qui = auth.session?.user.id ?? null;
  // Un autre compte s'est connecté : rien de l'ancien ne reste à l'écran.
  if (qui !== compte) {
    compte = qui;
    poser(DEPART);
  }
  if (!qui) return;
  const parti = Date.now();
  const lu = await appeler<Journee>("salle_journee");
  if (mien !== tour) return;
  if (lu.erreur !== undefined) return poser({ ...etat, erreur: lu.erreur });
  const serveur = Date.parse(lu.valeur.maintenant);
  poser({ journee: lu.valeur, erreur: null, lueA: serveur, decalage: serveur - (parti + Date.now()) / 2 });
}

function programmer() {
  clearTimeout(minuteur);
  if (abonnes.size === 0) return;
  minuteur = setTimeout(async () => {
    if (document.visibilityState === "visible") await relireJournee();
    programmer();
  }, Math.min(...abonnes.values()));
}

const auRetour = () => {
  if (document.visibilityState === "visible") void relireJournee();
};

/** La journée, relue toutes les `rythme` ms. `null` : ne rien lire. */
export function useJournee(rythme: number | null): Etat & { chargement: boolean } {
  const lu = useSyncExternalStore(
    (prevenir) => {
      if (rythme === null) return () => {};
      if (abonnes.size === 0) {
        document.addEventListener("visibilitychange", auRetour);
        window.addEventListener("online", auRetour);
      }
      abonnes.set(prevenir, rythme);
      if (!etat.lueA || Date.now() + etat.decalage - etat.lueA > 5000) void relireJournee();
      programmer();
      return () => {
        abonnes.delete(prevenir);
        if (abonnes.size === 0) {
          document.removeEventListener("visibilitychange", auRetour);
          window.removeEventListener("online", auRetour);
        }
        programmer();
      };
    },
    () => etat,
    () => DEPART,
  );
  return { ...lu, chargement: !lu.journee && !lu.erreur };
}

/** Pour le menu : la salle est-elle ouverte, et combien de patients attendent. */
export function useAttenteSalle(actif: boolean) {
  const { tous, acceptes } = useMesMedecins();
  const ouverte = actif && acceptes.some((m) => m.salle);
  const { journee } = useJournee(ouverte ? 60_000 : null);
  return {
    ouverte,
    // Avant la migration 0116, la base ne dit rien de la salle : ne rien proposer.
    connue: actif && tous.some((m) => m.salle !== undefined),
    enAttente: ouverte && journee ? journee.rdvs.filter((p) => p.statut === "present" || p.statut === "appele").length : 0,
  };
}

/** L'heure du serveur, rafraîchie toutes les cinq secondes. */
export function useMaintenant(decalage: number): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setT(Date.now()), 5000);
    return () => clearInterval(i);
  }, []);
  return t + decalage;
}

/* ---- Gestes -------------------------------------------------------------------------- */

export interface ResultatGeste {
  issue: "applique" | "deja" | "ignore" | "conflit";
  rdvs: (Partial<PatientSalle> & { id: string })[];
  /** Patient dont l'appel vient d'être remplacé. */
  remplace?: string;
  /** Patient dont la consultation vient de se terminer. */
  termine?: string;
}

/** Un geste sur un patient. Le numéro de version refuse un clic fait sur un état dépassé. */
export async function geste(
  fonction: string, p: Pick<PatientSalle, "id" | "version">, plus: Record<string, unknown> = {},
): Promise<Reponse<ResultatGeste> & { action: string }> {
  const action = crypto.randomUUID();
  const res = await appeler<ResultatGeste>(fonction, {
    p_action: action, p_rdv: p.id, p_version: p.version, p_clic: new Date(Date.now() + etat.decalage).toISOString(), ...plus,
  });
  if (res.valeur && etat.journee) {
    tour++;
    poser({ ...etat, journee: fusionner(etat.journee, res.valeur.rdvs) });
  }
  // La réponse suffit à l'affichage ; la relecture apporte ce qu'ont fait les autres.
  void relireJournee();
  return { ...res, action };
}

/** Annule un geste qui devait prévenir le patient, avant que le message parte. */
export const defaire = async (action: string) => {
  const res = await appeler<ResultatGeste>("salle_defaire", { p_action: crypto.randomUUID(), p_cible: action });
  await relireJournee();
  return res;
};

export const choisirOrdre = async (medecin: string, ordre: OrdreFile) => {
  const res = await appeler<null>("regler_medecin_salle", { p_medecin: medecin, p_ordre: ordre });
  await relireJournee();
  return res;
};

export interface PatientConnu { cle: string; prenom: string; nom: string; fin_telephone: string }
export const chercherPatient = (medecin: string, recherche: string) =>
  appeler<PatientConnu[]>("salle_chercher_patient", { p_medecin: medecin, p_recherche: recherche });

/* ---- Réglages -------------------------------------------------------------------------- */

export interface ReglagesSalle {
  salle: (Seuils & { id: string; nom: string; active: boolean }) | null;
  administrable: boolean;
  /** Médecin rattaché : c'est le gestionnaire qui règle. */
  etablissement: boolean;
  medecins: { id: string; nom: string; statut: "invite" | "accepte"; cabinet: number | null; ordre: OrdreFile }[];
  invitations: { salle_id: string; nom: string; de: string }[];
}

export function useReglagesSalle(etablissement: string | null | undefined) {
  const [version, setVersion] = useState(0);
  const [lu, setLu] = useState<{ reglages: ReglagesSalle | null; erreur: string | null } | null>(null);
  useEffect(() => {
    if (etablissement === undefined) return;
    let actif = true;
    appeler<ReglagesSalle>("salle_reglages", { p_etablissement: etablissement }).then((r) => {
      if (actif) setLu((avant) => ({ reglages: r.valeur ?? avant?.reglages ?? null, erreur: r.erreur ?? null }));
    });
    return () => { actif = false; };
  }, [etablissement, version]);
  return {
    reglages: lu?.reglages ?? null, erreur: lu?.erreur ?? null, chargement: lu === null,
    recharger: () => {
      setVersion((v) => v + 1);
      ressourceMedecins.rafraichir();
    },
  };
}
