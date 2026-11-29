"use client";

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
 * compte connecté, et il est vidé dès que la session change. Les écrans qui
 * doivent relire la base après une écriture gardent leur propre `recharger()`.
 */

/** Les événements qui changent vraiment QUI est connecté. */
const EVENEMENTS_DE_SESSION = new Set(["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"]);

/** Les ressources à vider quand la session change. */
const ressources = new Set<{ invalider: () => void }>();
let ecouteurPose = false;

/*
 * Un seul abonnement pour toute la page, posé à la première utilisation.
 *
 * « INITIAL_SESSION » est volontairement ignoré : il ne signale aucun
 * changement, il annonce seulement que le client a fini de lire le jeton
 * déjà présent. C'est lui qui doublait les requêtes. « TOKEN_REFRESHED »
 * l'est aussi : le jeton change, pas la personne.
 */
function poserEcouteur() {
  if (ecouteurPose || typeof window === "undefined") return;
  ecouteurPose = true;
  creerClientNavigateur().auth.onAuthStateChange((evenement) => {
    if (!EVENEMENTS_DE_SESSION.has(evenement)) return;
    for (const r of ressources) r.invalider();
  });
}

export interface RessourceSession<T> {
  /** Le hook à appeler dans les composants (préfixe `use` exigé par la règle des hooks). */
  useValeur: () => { valeur: T | null; chargement: boolean };
  /** Vide le cache et prévient les abonnés (après une écriture, par exemple). */
  invalider: () => void;
  /** La valeur connue sans déclencher de chargement (null si inconnue). */
  valeurConnue: () => T | null;
}

/**
 * Le chargeur reçoit `publier` : de quoi annoncer un résultat PARTIEL sans
 * attendre la suite. `useContextePro` s'en sert pour donner le rôle et
 * l'identifiant du praticien dès qu'il les connaît — les écrans qui n'ont
 * besoin que de ça lancent alors leurs propres requêtes en parallèle, au lieu
 * de faire la queue derrière la grosse requête du profil complet.
 *
 * Tant que le chargeur n'a pas rendu la main, `chargement` reste vrai : une
 * valeur partielle est une avance, pas une réponse.
 */
export function creerRessourceSession<T>(
  charger: (publier: (partiel: T) => void) => Promise<T | null>
): RessourceSession<T> {
  let valeur: T | null | undefined;
  /** Résultat intermédiaire annoncé par le chargeur, en attendant le complet. */
  let partielle: T | null = null;
  let enVol: Promise<T | null> | null = null;
  const abonnes = new Set<() => void>();

  const prevenir = () => {
    for (const a of abonnes) a();
  };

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
    enVol = charger((p) => {
      partielle = p;
      prevenir();
    })
      .then((v) => {
        valeur = v;
        partielle = null;
        return v;
      })
      .catch((e) => {
        // Un échec ne doit pas figer la ressource : le prochain appelant
        // retentera, sinon l'écran resterait vide jusqu'au rechargement.
        valeur = undefined;
        partielle = null;
        throw e;
      })
      .finally(() => {
        enVol = null;
        prevenir();
      });
    return enVol;
  }

  const invalider = () => {
    valeur = undefined;
    partielle = null;
    enVol = null;
    prevenir();
  };

  const ressource = { invalider };
  ressources.add(ressource);

  return {
    invalider,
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
