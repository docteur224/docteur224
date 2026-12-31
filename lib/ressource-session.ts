"use client";

import { isAuthRetryableFetchError, type Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { creerClientNavigateur } from "@/lib/supabase/client";

/*
 * Une donnée liée au compte connecté, chargée UNE fois pour toute la page.
 *
 * Le constat qui a mené ici (mesuré le 29/11/2026, agenda du praticien) :
 * 68 requêtes Supabase pour afficher un écran, dont 18 fois « auth/v1/user »,
 * 16 fois la ligne `utilisateurs` et 16 fois la ligne `medecins` — toujours
 * les mêmes, à ~700 ms pièce. Sur une connexion mobile guinéenne, c'est
 * l'essentiel du temps d'attente.
 *
 * La cause n'était pas l'absence de cache, mais sa forme. Chaque composant
 * appelant `useProfilConnecte` ou `useContextePro` :
 *
 *   1. relançait le chargement à son montage sans regarder le cache, qui ne
 *      servait que de valeur initiale au premier rendu ;
 *   2. posait SON PROPRE `onAuthStateChange`, lequel émet « INITIAL_SESSION »
 *      aussitôt — chaque instance vidait donc le cache des autres et relançait
 *      tout le monde. Vingt composants, vingt cascades, qui se réveillaient
 *      mutuellement.
 *
 * Ce module corrige les deux : une valeur de module, une promesse partagée
 * (celui qui arrive pendant un chargement s'y accroche au lieu d'en lancer un
 * second), et UN SEUL abonnement aux changements de session pour toute
 * l'application.
 *
 * Ce n'est pas un cache de données métier : il ne garde que ce qui décrit le
 * compte connecté, et il est vidé dès que le compte change. Les écrans qui
 * doivent relire la base après une écriture gardent leur propre `recharger()`.
 */

/** Les événements qui changent vraiment QUI est connecté. */
const EVENEMENTS_DE_SESSION = new Set(["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"]);

/** Les ressources à vider quand la session change. */
const ressources = new Set<{ invalider: () => void; rafraichir: () => void }>();
let ecouteurPose = false;
/** Le compte annoncé par le dernier événement ; `undefined` tant qu'aucun n'est venu. */
let compte: string | null | undefined;
/** Prévenus quand la personne connectée change, avec son identifiant. */
const surCompte = new Set<(id: string | null) => unknown>();

/** Appelle `faire` quand un autre compte se connecte, ou que la session se ferme. */
export function surChangementDeCompte(faire: (id: string | null) => unknown) {
  surCompte.add(faire);
  poserEcouteur();
}

/*
 * Sans réseau, un jeton expiré ne se renouvelle pas, et Supabase ne rend plus
 * de session. Ce n'est pas une déconnexion : la session est toujours là.
 */
export class CoupureReseau extends Error {}

/** La session connectée, ou null si elle est vraiment close. Lève `CoupureReseau` si le réseau empêche de le savoir. */
export async function lireSession(): Promise<Session | null> {
  const { data, error } = await creerClientNavigateur().auth.getSession();
  if (!data.session && error && isAuthRetryableFetchError(error)) throw new CoupureReseau(error.message);
  return data.session;
}

/** Une réponse qui ne vient pas de la base : coupure, ou serveur injoignable. */
export const estCoupure = (statut: number) => statut === 0 || statut === 408 || statut === 429 || statut >= 502;

/*
 * Un seul abonnement pour toute la page, posé à la première utilisation.
 *
 * « INITIAL_SESSION » est volontairement ignoré : il ne signale aucun
 * changement, il annonce seulement que le client a fini de lire le jeton
 * déjà présent. C'est lui qui doublait les requêtes. « TOKEN_REFRESHED »
 * l'est aussi : le jeton change, pas la personne.
 *
 * « SIGNED_IN » revient à CHAQUE retour sur l'onglet, pour le même compte.
 * Vider le cache démontait alors les écrans, et la saisie en cours avec eux :
 * pour la même personne, on relit sans rien effacer.
 */
function poserEcouteur() {
  if (ecouteurPose || typeof window === "undefined") return;
  ecouteurPose = true;
  creerClientNavigateur().auth.onAuthStateChange((evenement, session) => {
    const id = session?.user.id ?? null;
    const memeCompte = id !== null && id === compte;
    compte = id;
    if (!EVENEMENTS_DE_SESSION.has(evenement)) return;
    if (!memeCompte) surCompte.forEach((faire) => faire(id));
    for (const r of ressources) {
      if (memeCompte) r.rafraichir();
      else r.invalider();
    }
  });
}

export interface RessourceSession<T> {
  /** Le hook à appeler dans les composants (préfixe `use` exigé par la règle des hooks). */
  useValeur: () => { valeur: T | null; chargement: boolean };
  /** Vide le cache et prévient les abonnés (après une écriture, par exemple). */
  invalider: () => void;
  /** Relit sans vider l'écran : le même compte, dont une donnée a pu changer. */
  rafraichir: () => void;
  /** La valeur connue sans déclencher de chargement (null si inconnue). */
  valeurConnue: () => T | null;
}

/** Copie gardée sur l'appareil, pour rouvrir l'écran sans réseau (salle d'attente). */
export interface Secours<T> {
  /** null : rien de gardé, ou pas pour ce compte. */
  lire: () => Promise<T | null>;
  garder: (valeur: T) => void;
}
/** Au-delà, une connexion présente mais muette compte comme une coupure. */
const ATTENTE_SECOURS = 6000;
/** Les ressources affichées depuis leur copie : à relire dès que le réseau revient. */
const enSecours = new Set<() => void>();
export const relireApresCoupure = () => [...enSecours].forEach((relire) => relire());

/**
 * Le chargeur reçoit `publier` : de quoi annoncer un résultat PARTIEL sans
 * attendre la suite. `useContextePro` s'en sert pour donner le rôle et
 * l'identifiant du praticien dès qu'il les connaît — les écrans qui n'ont
 * besoin que de ça lancent alors leurs propres requêtes en parallèle, au lieu
 * de faire la queue derrière la grosse requête du profil complet.
 *
 * Tant que le chargeur n'a pas rendu la main, `chargement` reste vrai : une
 * valeur partielle est une avance, pas une réponse.
 *
 * `complete` dit si une relecture a tout ramené : sinon, la valeur connue reste.
 */
export function creerRessourceSession<T>(
  charger: (publier: (partiel: T) => void) => Promise<T | null>,
  complete: (valeur: T) => boolean = () => true,
  secours?: Secours<T>
): RessourceSession<T> {
  let valeur: T | null | undefined;
  /** Résultat intermédiaire annoncé par le chargeur, en attendant le complet. */
  let partielle: T | null = null;
  let enVol: Promise<T | null> | null = null;
  /** Change à chaque vidage : une lecture partie avant ne compte plus. */
  let tour = 0;
  /** Seule la dernière relecture demandée compte : une plus ancienne peut arriver après elle. */
  let relecture = 0;
  const abonnes = new Set<() => void>();

  const prevenir = () => {
    for (const a of abonnes) a();
  };

  /** Lit la base ; si elle ne répond pas, la copie de l'appareil quand il y en a une. */
  async function lire(publier: (partiel: T) => void): Promise<T | null> {
    const lecture = charger(publier);
    if (!secours) return lecture;
    const muette = new Promise<"muette">((ok) => setTimeout(() => ok("muette"), navigator.onLine === false ? 0 : ATTENTE_SECOURS));
    const v = await Promise.race([lecture.catch(() => "muette" as const), muette]);
    if (v !== "muette" && (v === null || complete(v))) {
      enSecours.delete(rafraichir);
      if (v !== null) secours.garder(v);
      return v;
    }
    const copie = await secours.lire();
    if (copie === null) return lecture;
    enSecours.add(rafraichir);
    // Seulement lente : la vraie réponse remplace la copie dès qu'elle arrive.
    lecture.then((tardive) => { if (tardive) rafraichir(); }, () => {});
    return copie;
  }

  /*
   * Un seul chargement à la fois : les composants qui se montent ensemble —
   * c'est le cas normal, ils appartiennent à la même page — partagent la
   * même promesse au lieu d'en lancer chacun une.
   */
  function obtenir(): Promise<T | null> {
    if (valeur !== undefined) return Promise.resolve(valeur);
    if (enVol) return enVol;
    // Une valeur partielle ne « termine » pas le chargement : elle est posée
    // de côté (`partielle`) et poussée aux abonnés, sans renseigner `valeur`.
    const mien = tour;
    const lecture: Promise<T | null> = lire((p) => {
      if (mien !== tour) return;
      partielle = p;
      prevenir();
    })
      .then(
        (v) => {
          // Le compte a changé pendant la lecture : cette réponse est l'ancienne.
          if (mien !== tour) return obtenir();
          valeur = v;
          partielle = null;
          return v;
        },
        (e) => {
          if (mien !== tour) return obtenir();
          // Un échec ne doit pas figer la ressource : le prochain appelant
          // retentera, sinon l'écran resterait vide jusqu'au rechargement.
          valeur = undefined;
          partielle = null;
          throw e;
        }
      )
      .finally(() => {
        if (enVol !== lecture) return;
        enVol = null;
        prevenir();
      });
    enVol = lecture;
    return lecture;
  }

  const invalider = () => {
    tour++;
    valeur = undefined;
    partielle = null;
    enVol = null;
    prevenir();
  };

  /** Relit pour le même compte, en gardant à l'écran ce qui est connu. */
  const rafraichir = () => {
    if (valeur === undefined && enVol) return;
    if (!valeur) return invalider();
    const mien = tour;
    const demande = ++relecture;
    charger(() => {}).then(
      (v) => {
        // Relecture manquée : ce qui était connu vaut mieux qu'un écran vidé.
        if (mien !== tour || demande !== relecture || !v || (valeur && complete(valeur) && !complete(v))) return;
        enSecours.delete(rafraichir);
        secours?.garder(v);
        if (JSON.stringify(v) === JSON.stringify(valeur)) return;
        valeur = v;
        prevenir();
      },
      () => {}
    );
  };

  const ressource = { invalider, rafraichir };
  ressources.add(ressource);

  return {
    invalider,
    rafraichir,
    valeurConnue: () => (valeur === undefined ? partielle : valeur),
    useValeur() {
      const [etat, setEtat] = useState<{ valeur: T | null; chargement: boolean }>(() => ({
        valeur: valeur === undefined ? partielle : valeur,
        chargement: valeur === undefined,
      }));

      useEffect(() => {
        poserEcouteur();
        let actif = true;
        const relire = () => {
          if (!actif) return;
          if (valeur !== undefined) {
            setEtat({ valeur, chargement: false });
            return;
          }
          // Chargement en cours : on pousse ce qui est déjà su, le cas échéant.
          setEtat({ valeur: partielle, chargement: true });
          obtenir()
            .then((v) => actif && setEtat({ valeur: v, chargement: false }))
            .catch(() => actif && setEtat({ valeur: null, chargement: false }));
        };
        abonnes.add(relire);
        relire();
        return () => {
          actif = false;
          abonnes.delete(relire);
        };
      }, []);

      return etat;
    },
  };
}

/**
 * L'identifiant du compte connecté, sans aller-retour réseau.
 *
 * `getUser()` interroge le serveur d'authentification à chaque appel ;
 * `getSession()` lit le jeton déjà en mémoire (et le renouvelle au besoin).
 * Ce n'est pas une barrière de sécurité — la RLS revérifie le jeton à chaque
 * requête, et une valeur forgée ici ne donnerait accès à rien.
 */
export async function identifiantConnecte(): Promise<string | null> {
  const { data } = await creerClientNavigateur().auth.getSession();
  return data.session?.user?.id ?? null;
}
