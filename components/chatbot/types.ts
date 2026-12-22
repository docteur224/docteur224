export interface ConfigChatbot {
  actif: boolean;
  accueil: string;
  enLigne: boolean;
  tempsAttente: string;
  messageHorsLigne: string;
  apparence: Apparence;
}

/** Réglée dans l'admin ; tout est facultatif, le vide suit la charte du site. */
export interface Apparence {
  titre?: string;
  sousTitre?: string;
  /** « #rrggbb ». */
  couleur?: string;
  logo?: string;
  position?: "droite" | "gauche";
}

export interface MessageChat {
  /** Ordre en base ; négatif tant que le message n'est que local. */
  rang: number;
  role: "visiteur" | "ia" | "humain" | "systeme";
  type: "texte" | "urgence" | "escalade" | "erreur";
  contenu: string;
  cree_le?: string;
}

export type StatutConversation = "ia" | "attente_humain" | "humain" | "resolue";

export interface ArticleResume {
  slug: string;
  titre: string;
  categorie: string;
  audience: "patient" | "pro" | "tous";
  extrait: string;
}
