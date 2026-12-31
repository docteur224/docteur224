/*
 * Où la bulle s'affiche : pages publiques et espace patient.
 *
 * En sont exclus les espaces professionnels, et les écrans dont le bas porte
 * déjà l'action principale (envoyer un message, choisir un créneau, valider) :
 * une bulle posée dessus se paierait en rendez-vous perdus.
 */
const EXCLUS = [
  /^\/espace-(admin|medecin|assistant|etablissement)(\/|$)/,
  /^\/patient\/messages(\/|$)/,
  /^\/medecin\/[^/]+\/creneaux(\/|$)/,
  /^\/(reservation|verifier|desinscription|maintenance|offline|ecran-appel)(\/|$)/,
];

export const chatbotVisible = (chemin: string): boolean => !EXCLUS.some((m) => m.test(chemin));
