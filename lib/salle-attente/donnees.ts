"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { notifier } from "@/components/vitalis/notifications";
import { pousserEmails } from "@/lib/pousser-emails";
import {
  CoupureReseau, creerRessourceSession, estCoupure, lireSession, relireApresCoupure, surChangementDeCompte,
} from "@/lib/ressource-session";
import {
  avecActions, journeeVide, lettreAuHasard, simuler, ticketLocal, type ActionLocale,
} from "@/lib/salle-attente/hors-ligne/simuler";
import {
  deposer, effacerListes, effacerListesAvant, garderInfo, lireActions, lireInfo, modifier, pageGardee, retirer, secoursLocal,
  servirSalle, surChangement, titulaireLocal,
} from "@/lib/salle-attente/hors-ligne/stockage";
import type { Destination } from "@/lib/salle-attente/repartition";
import {
  fusionner, nomComplet, type Journee, type OrdreFile, type PatientSalle, type Seuils, type StatutSalle,
} from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";
import { PAGE_TV } from "@/lib/salle-attente/tv/canal";
import { creerClientNavigateur } from "@/lib/supabase/client";

/*
 * Salle d'attente : lecture de la journée et envoi des gestes.
 *
 * Une seule journée en mémoire pour toute la page, relue à intervalle régulier
 * tant qu'un écran la regarde. Les règles sont dans la base (migration 0114) :
 * ici, on envoie un geste et on affiche ce qu'elle répond.
 *
 * Sans réseau, le geste est gardé sur l'appareil et appliqué à l'écran
 * (hors-ligne/simuler.ts), puis envoyé avec son heure de clic au retour. La
 * base reste juge.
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
  if (!(await lireSession())) return null;
  const { data, error } = await client.rpc("mes_medecins");
  if (error) throw new Error(error.message);
  return data as MedecinConfie[];
}, () => true, secoursLocal<MedecinConfie[]>("medecins"));

/** Les médecins du compte connecté, invitations comprises. Vide en cas de panne : les écrans gardent le médecin principal. */
export function useMesMedecins() {
  const { valeur, chargement } = ressourceMedecins.useValeur();
  const tous = valeur ?? AUCUN;
  return { tous, acceptes: tous.filter((m) => m.statut === "accepte"), chargement, relire: ressourceMedecins.rafraichir };
}
const AUCUN: MedecinConfie[] = [];

/* ---- Appels à la base ----------------------------------------------------------- */

export type Reponse<R> =
  | { valeur: R; erreur?: undefined; coupure?: undefined }
  | { erreur: string; conflit: boolean; coupure: boolean; interne?: boolean; valeur?: undefined };

const COUPURE = { erreur: T.erreurs.reseau, conflit: false, coupure: true } as const;
/** Au-delà, une connexion présente mais muette compte comme une coupure. */
const PATIENCE = { lecture: 15_000, geste: 8_000 };

/** Rend `null` si la promesse n'a pas répondu à temps. */
const borner = <R>(p: Promise<R>, ms: number): Promise<R | null> => Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);

async function demander<R>(fonction: string, args: Record<string, unknown>, ms: number): Promise<Reponse<R>> {
  const r = await borner(Promise.resolve(creerClientNavigateur().rpc(fonction, args)), ms).catch(() => null);
  // 401 : le jeton n'a pas pu être renouvelé, la base ne sait pas qui parle. Rien n'est refusé, on recommence.
  if (!r || (r.error && (estCoupure(r.status) || r.status === 401))) return COUPURE;
  if (!r.error) return { valeur: r.data as R };
  return {
    erreur: r.error.code === "PGRST202" ? T.erreurs.indisponible : r.error.message, conflit: r.error.code === "PT409", coupure: false,
    interne: r.status >= 500,
  };
}

/** Appelle une fonction de la base. Coupure passagère : un second essai, sans risque si `args` porte un `p_action`. */
export async function appeler<R>(fonction: string, args: Record<string, unknown> = {}): Promise<Reponse<R>> {
  const r = await demander<R>(fonction, args, PATIENCE.lecture);
  if (!r.coupure || !args.p_action) return r;
  await new Promise((ok) => setTimeout(ok, 800));
  return demander<R>(fonction, args, PATIENCE.lecture);
}

/* ---- La journée, partagée par toute la page ---------------------------------------- */

interface Etat {
  /** Ce que dit la base, plus les gestes pas encore envoyés. */
  journee: Journee | null;
  /** La dernière lecture a échoué : ce qui est affiché peut dater. */
  erreur: string | null;
  /** Dernière lecture réussie, à l'heure du serveur. */
  lueA: number | null;
  /** Heure du serveur moins heure de l'appareil : une horloge mal réglée ne fausse pas les attentes. */
  decalage: number;
  /** Début de la coupure en cours, à l'heure du serveur. */
  coupeDepuis: number | null;
  /** Gestes gardés sur l'appareil, à envoyer. */
  aEnvoyer: number;
  /** Gestes que la base a refusés après la coupure : à montrer, jamais perdus en silence. */
  refuses: ActionLocale[];
  /** Gestes laissés sur cet appareil par un autre compte. */
  dUnAutre: number;
}

const DEPART: Etat = { journee: null, erreur: null, lueA: null, decalage: 0, coupeDepuis: null, aEnvoyer: 0, refuses: [], dUnAutre: 0 };
let etat = DEPART;
/** La journée telle que la base l'a donnée, sans les gestes en attente. */
let recue: Journee | null = null;
/** Les gestes gardés sur l'appareil, tous comptes confondus. */
let gardes: ActionLocale[] = [];
let compte: string | null = null;
/** Une lecture partie avant un geste rapporterait l'état d'avant : elle ne compte pas. */
let tour = 0;
const abonnes = new Map<() => void, number>();
let minuteur: ReturnType<typeof setTimeout> | undefined;

const miens = () => gardes.filter((a) => a.compte === compte);
const enFile = () => miens().filter((a) => a.attente && !a.refus);
const heureServeur = () => Date.now() + etat.decalage;
const jourDe = (instant: number) => new Date(instant).toISOString().slice(0, 10);
const pageSalle = () => (location.pathname.startsWith("/espace-medecin") ? "/espace-medecin/salle-attente" : "/espace-assistant/salle-attente");

function poser(champs: Partial<Etat> = {}) {
  etat = {
    ...etat, ...champs,
    journee: recue && avecActions(recue, miens()),
    aEnvoyer: enFile().length,
    refuses: miens().filter((a) => a.refus),
    dUnAutre: compte ? gardes.filter((a) => a.compte !== compte).length : 0,
  };
  abonnes.forEach((_, prevenir) => prevenir());
  dernierGeste = Date.now();
  suiveurs.forEach((suivre) => suivre());
}

/* La TV de la salle (tv/lien.ts) suit la journée sans la faire lire. */
const suiveurs = new Set<() => void>();
let dernierGeste = 0;
export const surJournee = (suivre: () => void) => void suiveurs.add(suivre);
export const journeeActuelle = () => ({ journee: etat.journee, lueA: etat.lueA, decalage: etat.decalage, geste: dernierGeste });

let tentee = 0;
/** Relit la journée si la dernière tentative date, tant qu'un écran la regarde. */
export function relireSiVieux(ms: number) {
  if (abonnes.size > 0 && Date.now() - tentee > ms) void relireJournee();
}

/** Relit les gestes gardés. Sans stockage possible, ceux de cette page restent en mémoire. */
async function relireGardes() {
  gardes = await lireActions().catch(() => gardes);
}

/** La liste gardée pour ce jour ; sinon, une journée sans patient avec les mêmes médecins. */
async function listeGardee(jour: string): Promise<Journee | null> {
  const lue = await lireInfo<Journee>(`journee:${jour}`).catch(() => null);
  const modele = recue ?? await lireInfo<Journee>("derniere").catch(() => null);
  const vide = modele && journeeVide(modele, jour);
  // La liste du lendemain, gardée la veille, ne sait rien encore de sa propre fin de journée.
  return lue ? { ...lue, fin: lue.fin ?? vide?.fin } : vide;
}

let ouverte: Promise<void> | null = null;
/** Au chargement de la page : reprend ce que l'appareil a gardé. */
const ouvrirLocal = () => ouverte ??= (async () => {
  await borner(relireGardes(), 2000);
  // Un envoi interrompu par la fermeture de la page : la réponse n'est jamais venue.
  for (const a of gardes.filter((x) => !x.attente)) {
    if (Date.now() - Date.parse(a.clic) > 30_000) await modifier(a.ordre!, () => ({ attente: true })).catch(() => {});
  }
  await borner(relireGardes(), 2000);
  const contact = await borner(lireInfo<{ lueA: number; decalage: number }>("contact").catch(() => null), 2000);
  if (contact && !etat.lueA) etat = { ...etat, ...contact };
})();

/** Qui est connecté. Hors connexion, le compte resté dans ce navigateur. */
async function identifier(): Promise<{ id: string | null; joignable: boolean }> {
  try {
    if (navigator.onLine !== false) {
      const s = await borner(lireSession(), PATIENCE.geste);
      if (s) return { id: s.user.id, joignable: true };
      // Session vraiment close, et non une réponse qui tarde.
      if (!(await titulaireLocal())) return { id: null, joignable: true };
    }
  } catch (e) {
    if (!(e instanceof CoupureReseau)) throw e;
  }
  return { id: compte ?? await titulaireLocal(), joignable: false };
}

let bilan = { envoyes: 0, depasses: 0 };

/** La base ne répond pas : on continue sur ce que l'appareil a gardé. */
async function passerHorsConnexion() {
  // Une lecture partie juste avant la coupure ferait croire au retour du réseau.
  tour++;
  const jour = jourDe(heureServeur());
  // Page rouverte sans réseau, ou minuit passé pendant la coupure.
  if (!recue || recue.date !== jour) recue = await listeGardee(jour) ?? recue;
  poser({ erreur: T.erreurs.reseau, coupeDepuis: etat.coupeDepuis ?? etat.lueA ?? heureServeur() });
}

async function deRetour() {
  relireApresCoupure();
  await relireGardes();
  if (bilan.envoyes > 0) {
    notifier(T.horsLigne.envoyes(bilan.envoyes, bilan.depasses));
    setTimeout(pousserEmails, 16_000);
  }
  bilan = { envoyes: 0, depasses: 0 };
}

export async function relireJournee(): Promise<void> {
  tentee = Date.now();
  await ouvrirLocal();
  const { id, joignable } = await identifier();
  // Un autre compte s'est connecté : rien de l'ancien ne reste à l'écran.
  if (id !== compte) {
    const lueA = compte === null ? etat.lueA : null;
    compte = id;
    recue = null;
    tour++;
    poser({ ...DEPART, decalage: etat.decalage, lueA });
  }
  if (!id) return;
  // Réseau lent : la liste gardée s'affiche en attendant la vraie.
  if (!recue) setTimeout(async () => {
    const liste = !recue && id === await titulaireLocal() ? await listeGardee(jourDe(heureServeur())) : null;
    if (!liste || recue || id !== compte) return;
    recue = liste;
    poser();
  }, 1500);
  if (!joignable || !(await envoyer())) return passerHorsConnexion();

  const mien = ++tour;
  const parti = Date.now();
  const lu = await demander<Journee>("salle_journee", {}, PATIENCE.lecture);
  if (mien !== tour) return;
  if (lu.erreur !== undefined) return lu.coupure ? passerHorsConnexion() : poser({ erreur: lu.erreur });
  const serveur = Date.parse(lu.valeur.maintenant);
  const revenu = etat.coupeDepuis !== null || bilan.envoyes > 0;
  recue = lu.valeur;
  poser({ erreur: null, lueA: serveur, decalage: serveur - (parti + Date.now()) / 2, coupeDepuis: null });
  if (revenu) await deRetour();
  void signalerPresence();
  garderPourLaCoupure(id, lu.valeur).catch(() => {});
}

/* ---- Se préparer à une coupure ------------------------------------------------------ */

let demainLu = 0;
/** Les pages déjà gardées. */
const pretes = new Set<string>();

/** Après chaque lecture : liste du jour, lettre des tickets, liste du lendemain, page elle-même. */
async function garderPourLaCoupure(qui: string, j: Journee) {
  if (j.salles.length === 0) return;
  await servirSalle(qui, pageSalle());
  await garderInfo(`journee:${j.date}`, j);
  await garderInfo("derniere", journeeVide(j, j.date));
  await garderInfo("contact", { lueA: etat.lueA, decalage: etat.decalage });
  // Les listes passées partent dès que tout est envoyé.
  if (enFile().length === 0) await effacerListesAvant(j.date);
  if (Date.now() - demainLu > 15 * 60_000) {
    demainLu = Date.now();
    const appareil = await lireInfo<Appareil>("appareil") ?? { id: crypto.randomUUID(), lettres: {} };
    for (const salle of j.salles) {
      const lettre = await appeler<string>("salle_lettre_appareil", { p_salle: salle.id, p_appareil: appareil.id });
      if (lettre.valeur) appareil.lettres[salle.id] = lettre.valeur;
    }
    await garderInfo("appareil", appareil);
    const demain = await appeler<Journee>("salle_journee", { p_date: jourDe(Date.parse(`${j.date}T12:00:00Z`) + 86_400_000) });
    if (demain.valeur && qui === compte) await garderInfo(`journee:${demain.valeur.date}`, demain.valeur);
    else demainLu = 0;
  }
  // La TV par câble doit pouvoir s'ouvrir sans internet, pour qui a le droit d'en gérer une.
  const pages = [pageSalle(), ...(j.medecins.some((m) => m.droits.tv && m.utilise_tv !== false) ? [PAGE_TV] : [])];
  for (const page of pages.filter((p) => !pretes.has(p))) {
    pretes.add(page);
    if (!(await garderPage(page))) pretes.delete(page);
  }
}

/** Fait garder par le service worker la page et ses scripts. Elle ne contient aucune donnée. */
async function garderPage(chemin: string): Promise<boolean> {
  if (!navigator.serviceWorker?.controller) return false;
  const page = await fetch(chemin, { headers: { "x-d224-page": "1" }, redirect: "manual" });
  if (!page.ok) return false;
  const html = await page.text();
  const fichiers = new Set([...html.matchAll(/static\/(?:chunks|css|media)\/[\w./%()[\]-]+?\.(?:js|css|woff2)/g)].map((m) => `/_next/${m[0]}`));
  // Les logos, clair et sombre : demandés comme images, ils entrent dans le cache des images.
  for (const [, src] of html.matchAll(/<img[^>]*\ssrc="(\/[^"]+\.svg)"/g)) new Image().src = src;
  const recus = await Promise.all([...fichiers].map((f) => fetch(f).then((r) => r.ok, () => false)));
  return recus.every(Boolean);
}

interface Appareil { id: string; lettres: Record<string, string> }

/** Le ticket à donner pendant une coupure, avec la lettre de cet appareil. */
async function ticketHorsConnexion(medecin: string): Promise<string | null> {
  const j = etat.journee;
  const salle = j?.medecins.find((m) => m.id === medecin)?.salle_id;
  if (!j || !salle) return null;
  const appareil = await lireInfo<Appareil>("appareil").catch(() => null) ?? { id: crypto.randomUUID(), lettres: {} };
  if (!appareil.lettres[salle]) {
    appareil.lettres[salle] = lettreAuHasard(j);
    await garderInfo("appareil", appareil).catch(() => {});
  }
  return ticketLocal(j, appareil.lettres[salle]);
}

/* ---- Envoyer les gestes gardés -------------------------------------------------------- */

let envoi: Promise<boolean> | null = null;
/** Envoie tout, dans l'ordre des clics. Faux si la base ne répond pas. */
function envoyer(): Promise<boolean> {
  if (enFile().length === 0) return Promise.resolve(true);
  return envoi ??= (async () => {
    // Un seul onglet envoie à la fois : l'ordre des clics est gardé.
    if (navigator.locks) return navigator.locks.request("d224-salle-envoi", () => viderFile());
    return viderFile();
  })().finally(() => { envoi = null; });
}

/** Une erreur interne répétée finit par être montrée, pour ne pas bloquer les gestes suivants. */
const ESSAIS_MAX = 5;

async function viderFile(): Promise<boolean> {
  for (;;) {
    await relireGardes();
    const suivant = enFile()[0];
    if (!suivant) return true;
    // Marqué avant de partir : « Annuler » ne peut plus le retirer en silence.
    const a = await modifier(suivant.ordre!, (x) => ({ essais: x.essais + 1 }));
    if (!a) continue;
    const r = await demander<ResultatGeste>(a.fonction, a.args, PATIENCE.lecture);
    if (r.coupure) return false;
    // La session s'est fermée entre-temps : ce n'est pas un refus du geste.
    if (r.erreur !== undefined && !(await lireSession().catch(() => null))) return false;
    tour++;
    if (r.erreur !== undefined) {
      if (r.interne && a.essais < ESSAIS_MAX) return false;
      await modifier(a.ordre!, () => ({ refus: r.erreur }));
    } else {
      if (recue) recue = fusionner(simuler(recue, a).journee, r.valeur?.rdvs ?? []);
      await retirer(a.ordre!);
      bilan.envoyes++;
      if (r.valeur?.issue === "ignore") bilan.depasses++;
    }
    await relireGardes();
    poser();
  }
}

/** L'assistante a pris note d'un geste refusé. */
export async function oublierRefus(a: ActionLocale) {
  await retirer(a.ordre!).catch(() => {});
  await relireGardes();
  poser();
}

function programmer() {
  clearTimeout(minuteur);
  if (abonnes.size === 0) return;
  minuteur = setTimeout(async () => {
    if (document.visibilityState === "visible" || etat.aEnvoyer > 0) await relireJournee();
    else void signalerPresence();
    programmer();
  }, Math.min(...abonnes.values()));
}

const auRetour = () => {
  if (document.visibilityState === "visible") void relireJournee();
};

/*
 * Dire à la base que l'accueil est connecté, toutes les 5 minutes, même si une
 * autre fenêtre est devant. Trente minutes sans signal pendant les horaires, et
 * aucun patient ne passe en « Non honoré » à minuit (migration 0119).
 */
let signale = 0;
async function signalerPresence() {
  if (!recue?.fin || etat.coupeDepuis !== null || !recue.medecins.some((m) => m.droits.statuts) || Date.now() - signale < 5 * 60_000) return;
  signale = Date.now();
  const r = await demander<null>("salle_presence", {}, PATIENCE.lecture);
  if (r.coupure) signale = 0;
}

/** Le navigateur annonce la coupure ou le retour : inutile d'attendre la prochaine relecture. */
const reseauChange = () => void relireJournee();

// Un autre onglet a changé la file, ou la session s'est fermée.
if (typeof window !== "undefined") {
  surChangement(async (quoi) => {
    if (abonnes.size === 0) return;
    if (quoi === "effacee") return relireJournee();
    const avant = enFile().length;
    await relireGardes();
    poser();
    if (enFile().length < avant) await relireJournee();
  });
  surChangementDeCompte(async (id) => {
    // « Connecté » est aussi annoncé au chargement, pour la même personne : la
    // liste gardée ne part que si la session se ferme, ou si quelqu'un d'autre arrive.
    if (id !== null && (id === compte || (await titulaireLocal() ?? id) === id)) return;
    void effacerListes();
    recue = null;
    compte = id;
    demainLu = 0;
    signale = 0;
    tour++;
    poser({ ...DEPART, decalage: etat.decalage });
  });
}

/** La journée, relue toutes les `rythme` ms. `null` : ne rien lire. */
export function useJournee(rythme: number | null): Etat & { chargement: boolean } {
  // Stable d'un rendu à l'autre : sinon chaque rendu relancerait une lecture.
  const sAbonner = useCallback(
    (prevenir: () => void) => {
      if (rythme === null) return () => {};
      if (abonnes.size === 0) {
        document.addEventListener("visibilitychange", auRetour);
        window.addEventListener("online", reseauChange);
        window.addEventListener("offline", reseauChange);
      }
      abonnes.set(prevenir, rythme);
      if (!etat.lueA || Date.now() + etat.decalage - etat.lueA > 5000) void relireJournee();
      programmer();
      return () => {
        abonnes.delete(prevenir);
        if (abonnes.size === 0) {
          document.removeEventListener("visibilitychange", auRetour);
          window.removeEventListener("online", reseauChange);
          window.removeEventListener("offline", reseauChange);
        }
        programmer();
      };
    },
    [rythme],
  );
  const lu = useSyncExternalStore(sAbonner, () => etat, () => DEPART);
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
  /** Gardé sur l'appareil : la base ne l'a pas encore reçu. */
  differe?: boolean;
}

export type ReponseGeste = Reponse<ResultatGeste> & { action: string };

/** Ces fonctions ne reçoivent pas l'heure du clic : elles n'ont de sens qu'au moment où la base les reçoit. */
const SANS_CLIC = new Set(["regler_medecin_salle", "salle_defaire", "salle_deplacer", "salle_declarer_retour"]);

/** Garde un geste sur l'appareil et l'applique à l'écran, en attendant le réseau. */
async function differer(a: ActionLocale): Promise<ReponseGeste> {
  const medecin = (a.args.p_medecin as string) ?? etat.journee?.rdvs.find((p) => p.id === a.args.p_rdv)?.medecin_id;
  const arrive = a.fonction === "salle_arriver" || a.fonction === "salle_sans_rendez_vous";
  const args = { ...a.args, ...(arrive && { p_ticket: await ticketHorsConnexion(medecin) }) };
  // Ni la version, ni le réglage de l'ordre n'ont de sens différés : la base suit l'heure du clic.
  if (!SANS_CLIC.has(a.fonction)) {
    delete (args as Record<string, unknown>).p_version;
    Object.assign(args, { p_hors_ligne: true });
  }
  const garde = { ...a, args, attente: true };
  const avant = etat.journee;
  const { remplace, termine, refus } = avant ? simuler(avant, garde) : {} as Partial<ReturnType<typeof simuler>>;
  if (refus) {
    if (a.ordre !== undefined) await retirer(a.ordre).catch(() => {});
    return { erreur: refus, conflit: false, coupure: false, action: a.action };
  }
  try {
    if (!pageGardee() && compte) await servirSalle(compte, pageSalle());
    if (garde.ordre === undefined) await deposer(garde);
    else await modifier(garde.ordre, () => garde);
  } catch {
    // Rien n'a pu être écrit : le dire, plutôt que de laisser croire que c'est noté.
    return { erreur: T.erreurs.stockage, conflit: false, coupure: false, action: a.action };
  }
  await relireGardes();
  tour++;
  if (etat.coupeDepuis === null) await passerHorsConnexion();
  else poser();
  setTimeout(() => void relireJournee(), 1000);
  return {
    valeur: { issue: "applique", differe: true, remplace, termine, rdvs: etat.journee?.rdvs.filter((p) => p.id === a.args.p_rdv) ?? [] },
    action: a.action,
  };
}

/** Envoie un geste, ou le garde si le réseau manque. `action` : le même identifiant à chaque nouvel essai. */
export async function envoyerGeste(
  fonction: string, args: Record<string, unknown>, nom: string, action: string = crypto.randomUUID(),
): Promise<ReponseGeste> {
  const clic = new Date(heureServeur()).toISOString();
  const libre = fonction === "regler_medecin_salle";
  let a: ActionLocale = {
    action, compte: compte ?? "", fonction, nom, clic, attente: false, essais: 0,
    args: libre ? args : { p_action: action, ...(!SANS_CLIC.has(fonction) && { p_clic: clic }), ...args },
  };
  // Des gestes attendent déjà : celui-ci passe après eux, jamais devant.
  if (etat.coupeDepuis !== null || enFile().length > 0 || navigator.onLine === false) return differer(a);

  // Écrit avant de partir : si l'appareil s'éteint pendant l'envoi, le geste n'est pas perdu.
  if (pageGardee()) a = await deposer({ ...a, essais: 1 }).catch(() => a);
  const res = await demander<ResultatGeste>(fonction, a.args, PATIENCE.geste);
  if (res.coupure) return differer({ ...a, essais: 1 });
  if (a.ordre !== undefined) await retirer(a.ordre).catch(() => {});
  if (res.valeur && recue) {
    tour++;
    // La réponse ne porte que des patients : la coupure signalée est notée ici, sans attendre la relecture.
    if (fonction === "salle_signaler_coupure") recue = simuler(recue, a).journee;
    recue = fusionner(recue, res.valeur.rdvs);
    poser();
  }
  // La réponse suffit à l'affichage ; la relecture apporte ce qu'ont fait les autres.
  void relireJournee();
  return { ...res, action };
}

/** Un geste sur un patient. Le numéro de version refuse un clic fait sur un état dépassé. */
export const geste = (fonction: string, p: Pick<PatientSalle, "id" | "version" | "prenom" | "nom">, plus: Record<string, unknown> = {}) =>
  envoyerGeste(fonction, { p_rdv: p.id, p_version: p.version, ...plus }, nomComplet(p));

/**
 * « Annuler » juste après un geste. Pas encore envoyé : il est simplement retiré.
 * Sinon, `inverse` le défait ; sans `inverse`, la base remet tout comme avant, tant
 * que le message au patient n'est pas parti.
 */
export async function annulerGeste(action: string, p: Pick<PatientSalle, "id" | "version" | "prenom" | "nom">, inverse?: string, plus?: Record<string, unknown>): Promise<Reponse<unknown>> {
  await relireGardes();
  const garde = miens().find((a) => a.action === action);
  if (garde && await retirer(garde.ordre!, true).catch(() => false)) {
    await relireGardes();
    poser();
    return { valeur: null };
  }
  if (inverse) return geste(inverse, etat.coupeDepuis === null && !garde ? p : etat.journee?.rdvs.find((x) => x.id === p.id) ?? p, plus);
  const res = await envoyerGeste("salle_defaire", { p_cible: action }, nomComplet(p));
  return res;
}

export const choisirOrdre = (medecin: string, ordre: OrdreFile, nom: string) =>
  envoyerGeste("regler_medecin_salle", { p_medecin: medecin, p_ordre: ordre }, nom);

/** Les médecins à qui confier un patient, lui-même compris, et leurs créneaux libres ce jour-là. */
export const chargerDestinations = (medecin: string, date: string) =>
  appeler<Destination[]>("salle_destinations", { p_medecin: medecin, p_date: date });

/** Ce patient sans compte accepte, ou non, d'être prévenu par SMS. */
export const noterAccordSms = (rdv: string, accord: boolean) =>
  appeler<null>("salle_accord_sms", { p_rdv: rdv, p_accord: accord });

/** Deux statuts finaux après une coupure : l'assistante choisit. Demande la connexion. */
export async function trancher(p: PatientSalle, statut: StatutSalle) {
  const r = await appeler<ResultatGeste>("salle_trancher", { p_action: crypto.randomUUID(), p_rdv: p.id, p_statut: statut });
  await relireJournee();
  return r;
}

export interface PatientConnu { cle: string; prenom: string; nom: string; fin_telephone: string }
export const chercherPatient = (medecin: string, recherche: string) =>
  appeler<PatientConnu[]>("salle_chercher_patient", { p_medecin: medecin, p_recherche: recherche });

/* ---- Réglages -------------------------------------------------------------------------- */

export interface ReglagesSalle {
  salle: (Seuils & { id: string; nom: string; active: boolean; tv_numero_seul: boolean; langues: string[] }) | null;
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
