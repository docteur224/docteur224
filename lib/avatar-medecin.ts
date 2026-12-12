/*
 * Dégradés et initiales d'avatar des médecins — SOURCE UNIQUE.
 *
 * Un même médecin doit porter le même dégradé partout (accueil, résultats,
 * fiche, « Mes soignants »…) quand il n'a pas de photo. L'attribution est donc
 * déterministe, calculée par empreinte de son identifiant. Extrait de
 * `lib/donnees.ts` pour que les îles clientes (qui ne doivent pas importer la
 * couche de données serveur) y aient accès sans dupliquer la palette.
 */

/** Dégradés d'avatar des maquettes, attribués de façon stable par empreinte. */
export const GRADIENTS = [
  "linear-gradient(135deg,#E08E45,#C0392B)",
  "linear-gradient(135deg,#2E9CCA,#15506B)",
  "linear-gradient(135deg,#16A085,#0E6655)",
  "linear-gradient(135deg,#6C5CE7,#341F97)",
  "linear-gradient(135deg,#1E7B45,#15506B)",
  "linear-gradient(135deg,#7A5BB5,#15506B)",
];

/** Empreinte stable d'une chaîne (hash 32 bits), pour choisir un dégradé. */
export function empreinte(texte: string): number {
  let h = 0;
  for (let i = 0; i < texte.length; i++) h = (Math.imul(h, 31) + texte.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Dégradé déterministe d'un médecin, d'après son identifiant. */
export function gradientPour(id: string): string {
  return GRADIENTS[empreinte(id) % GRADIENTS.length];
}

/** Initiales d'un médecin (« Dr Awa Baldé » → « AB »), repli « DR ». */
export function initialesPour(prenom: string | null, nom: string | null): string {
  return `${(prenom ?? "").charAt(0)}${(nom ?? "").charAt(0)}`.toUpperCase() || "DR";
}
