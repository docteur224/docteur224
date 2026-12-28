/*
 * Ce que l'écran des annonces et sa route partagent : segments, canaux, limites.
 *
 * La notification part toujours ; l'e-mail la prolonge si on le demande. Pas de
 * SMS : il se débite sur le quota d'un professionnel, et une annonce de la
 * plateforme n'en concerne aucun.
 */

export const SEGMENTS = [
  "Tous les médecins",
  "Tous les patients",
  "Médecins non vérifiés",
  "Tous les établissements",
  "Tous les utilisateurs",
] as const;
export type Segment = (typeof SEGMENTS)[number];

export const CANAL_NOTIFICATION = "Notification";
export const CANAL_EMAIL = "E-mail";

export const LONGUEUR_ANNONCE = 1000;
export const LONGUEUR_AVERTISSEMENT = 1000;

/** Au-delà, l'envoi par e-mail ne tiendrait pas dans la durée d'une requête. */
export const DESTINATAIRES_EMAIL_MAX = 2000;

/** États inscrits dans `annonces.statut`. « envoyee » date d'avant la diffusion : personne n'a rien reçu. */
export const STATUTS_DIFFUSION = { diffusee: "diffusee", partielle: "partielle", echec: "echec" } as const;

export const MESSAGE_AVERTISSEMENT =
  "Un signalement vous concernant a été examiné par l’équipe Docteur 224. Nous vous demandons de respecter les règles " +
  "d’utilisation de la plateforme. Un nouveau manquement peut entraîner la suspension de votre compte.";
