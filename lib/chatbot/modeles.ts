/** Modèles proposés dans l'admin. Toute autre valeur est refusée. */
export const MODELES_CHATBOT = [
  { id: "claude-haiku-5-5", libelle: "Haiku 5.5", detail: "Rapide et le plus économique" },
  { id: "claude-sonnet-5-6", libelle: "Sonnet 5.6", detail: "Équilibre qualité et coût" },
  { id: "claude-opus-5-6", libelle: "Opus 5.6", detail: "Le plus fiable, le plus coûteux" },
] as const;

export const MODELE_DEFAUT = "claude-haiku-5-5";

export const modeleConnu = (id: string): string =>
  MODELES_CHATBOT.some((m) => m.id === id) ? id : MODELE_DEFAUT;
