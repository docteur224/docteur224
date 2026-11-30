/*
 * Objets possibles d'une demande « Échangez avec un conseiller »
 * (page /info-docteur224).
 *
 * Liste partagée par le formulaire (composant client) et par la route serveur
 * /api/conseiller, pour que la validation côté serveur refuse tout objet forgé
 * qui ne viendrait pas de la liste déroulante — une chaîne libre y ferait
 * entrer n'importe quoi.
 */
export const OBJETS_CONSEILLER = [
  "Découvrir Docteur224",
  "Demander une démonstration",
  "Tarifs et abonnement",
  "Inscrire mon cabinet ou mon établissement",
  "Support technique",
  "Autre",
] as const;

export type ObjetConseiller = (typeof OBJETS_CONSEILLER)[number];

/** Vrai si `valeur` est exactement l'un des objets proposés. */
export function objetConseillerValide(valeur: unknown): valeur is ObjetConseiller {
  return typeof valeur === "string" && (OBJETS_CONSEILLER as readonly string[]).includes(valeur);
}
