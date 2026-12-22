import { contraste } from "../charte-couleurs.ts";
import { MODELES_CHATBOT } from "./modeles.ts";
import { normaliser } from "./texte.ts";

/*
 * Validation de ce que la console enregistre. Tout est contrôlé ici, côté
 * serveur : l'écran peut proposer les bonnes valeurs, il ne les garantit pas.
 *
 * Rend soit la valeur nettoyée, soit une erreur à afficher telle quelle.
 */

export type Verdict<T> = { valeur: T; erreur?: undefined } | { valeur?: undefined; erreur: string };
const non = (erreur: string) => ({ erreur });

export const LANGUES_CHATBOT = [
  { cle: "fr", libelle: "Français" },
  { cle: "en", libelle: "Anglais" },
  { cle: "ar", libelle: "Arabe" },
] as const;

/** Limites de longueur, affichées par l'écran et imposées par le serveur. */
export const TEXTES_REGLAGES = {
  consignes: { min: 0, max: 4000, nom: "Les consignes" },
  message_accueil: { min: 1, max: 500, nom: "Le message d’accueil" },
  temps_attente: { min: 1, max: 60, nom: "Le temps d’attente" },
  message_hors_ligne: { min: 1, max: 500, nom: "Le message d’absence" },
  message_urgence: { min: 20, max: 600, nom: "Le message d’urgence" },
  message_escalade: { min: 1, max: 500, nom: "Le message de transmission" },
} as const;

export const PLAFONDS_REGLAGES = {
  max_messages_visiteur_heure: { max: 500, nom: "Le plafond par visiteur" },
  max_messages_ip_heure: { max: 5000, nom: "Le plafond par connexion" },
  max_messages_jour: { max: 100000, nom: "Le plafond par jour" },
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Texte blanc sur la couleur choisie : seuil WCAG AA. */
export const CONTRASTE_MIN = 4.5;

export function validerHoraires(v: unknown): Verdict<Record<string, { debut: string; fin: string }>> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return non("Horaires illisibles.");
  const propre: Record<string, { debut: string; fin: string }> = {};
  for (const [jour, plage] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[0-6]$/.test(jour)) return non("Jour inconnu dans les horaires.");
    const { debut, fin } = (plage ?? {}) as { debut?: unknown; fin?: unknown };
    if (typeof debut !== "string" || typeof fin !== "string" || !HEURE.test(debut) || !HEURE.test(fin)) {
      return non("Une heure d’ouverture est incomplète.");
    }
    if (debut >= fin) return non("L’heure de fermeture doit suivre l’heure d’ouverture.");
    propre[jour] = { debut, fin };
  }
  return { valeur: propre };
}

export function validerApparence(v: unknown): Verdict<Record<string, string>> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return non("Apparence illisible.");
  const a = v as Record<string, unknown>;
  const propre: Record<string, string> = {};
  for (const [cle, max] of [["titre", 40], ["sousTitre", 80]] as const) {
    const t = typeof a[cle] === "string" ? a[cle].trim() : "";
    if (t.length > max) return non(`Texte trop long (${max} caractères au plus).`);
    if (t) propre[cle] = t;
  }
  if (a.couleur) {
    if (typeof a.couleur !== "string" || !/^#[0-9a-f]{6}$/i.test(a.couleur)) return non("Couleur invalide.");
    if (contraste(a.couleur, "#ffffff") < CONTRASTE_MIN) {
      return non("Cette couleur est trop claire : le texte blanc y serait illisible.");
    }
    propre.couleur = a.couleur.toLowerCase();
  }
  if (a.logo) {
    // Notre hébergeur d'images seulement : le logo s'affiche chez tous les visiteurs.
    if (typeof a.logo !== "string" || !/^https:\/\/res\.cloudinary\.com\/[^\s"'<>]{1,400}$/.test(a.logo)) {
      return non("Logo invalide : téléversez une image.");
    }
    propre.logo = a.logo;
  }
  if (a.position === "gauche") propre.position = "gauche";
  return { valeur: propre };
}

/** Ne retient que les champs connus ; un champ absent reste inchangé en base. */
export function validerReglages(corps: unknown): Verdict<Record<string, unknown>> {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return non("Réglages illisibles.");
  const c = corps as Record<string, unknown>;
  const maj: Record<string, unknown> = {};

  if ("actif" in c) {
    if (typeof c.actif !== "boolean") return non("État invalide.");
    maj.actif = c.actif;
  }
  if ("modele" in c) {
    if (!MODELES_CHATBOT.some((m) => m.id === c.modele)) return non("Modèle inconnu.");
    maj.modele = c.modele;
  }
  if ("effort" in c) {
    if (!["low", "medium", "high"].includes(c.effort as string)) return non("Niveau de réflexion inconnu.");
    maj.effort = c.effort;
  }
  if ("langues" in c) {
    const l = Array.isArray(c.langues) ? LANGUES_CHATBOT.map((x) => x.cle).filter((x) => (c.langues as unknown[]).includes(x)) : [];
    if (!l.length) return non("Choisissez au moins une langue.");
    maj.langues = l;
  }
  for (const [cle, { min, max, nom }] of Object.entries(TEXTES_REGLAGES)) {
    if (!(cle in c)) continue;
    const t = typeof c[cle] === "string" ? (c[cle] as string).trim() : "";
    if (t.length < min) return non(min > 1 ? `${nom} est trop court.` : `${nom} est vide.`);
    if (t.length > max) return non(`${nom} dépasse ${max} caractères.`);
    maj[cle] = t;
  }
  for (const [cle, { max, nom }] of Object.entries(PLAFONDS_REGLAGES)) {
    if (!(cle in c)) continue;
    const n = c[cle];
    if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > max) {
      return non(`${nom} doit être compris entre 1 et ${max}.`);
    }
    maj[cle] = n;
  }
  if ("email_escalade" in c) {
    const e = typeof c.email_escalade === "string" ? c.email_escalade.trim() : "";
    if (e && (!EMAIL.test(e) || e.length > 200)) return non("Adresse e-mail invalide.");
    maj.email_escalade = e || null;
  }
  if ("horaires" in c) {
    const h = validerHoraires(c.horaires);
    if (h.erreur !== undefined) return h;
    maj.horaires = h.valeur;
  }
  if ("apparence" in c) {
    const a = validerApparence(c.apparence);
    if (a.erreur !== undefined) return a;
    maj.apparence = a.valeur;
  }
  return Object.keys(maj).length ? { valeur: maj } : non("Rien à enregistrer.");
}

export interface ArticleSaisi {
  titre: string;
  audience: "patient" | "pro" | "tous";
  categorie: string;
  contenu: string;
  publie: boolean;
}

export function validerArticle(v: unknown): Verdict<ArticleSaisi> {
  const a = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const texte = (x: unknown) => (typeof x === "string" ? x.trim() : "");
  const titre = texte(a.titre);
  const contenu = texte(a.contenu);
  const categorie = texte(a.categorie) || "Général";
  if (!titre) return non("Donnez un titre à l’article.");
  if (titre.length > 200) return non("Titre trop long (200 caractères au plus).");
  if (!contenu) return non(`« ${titre} » n’a pas de contenu.`);
  if (contenu.length > 20000) return non(`« ${titre} » dépasse 20 000 caractères.`);
  if (categorie.length > 60) return non("Catégorie trop longue (60 caractères au plus).");
  const audience = a.audience === "patient" || a.audience === "pro" ? a.audience : "tous";
  return { valeur: { titre, contenu, categorie, audience, publie: a.publie === true } };
}

/** Identifiant lisible : « Puis-je annuler ? » → « puis-je-annuler ». */
export const versSlug = (texte: string, max = 80): string =>
  normaliser(texte).replace(/ /g, "-").slice(0, max).replace(/-$/, "") || "sans-titre";

export interface RegleSaisie {
  libelle: string;
  mots_cles: string[];
  actif: boolean;
}

export function validerRegle(v: unknown): Verdict<RegleSaisie> {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const libelle = typeof r.libelle === "string" ? r.libelle.trim() : "";
  if (!libelle || libelle.length > 60) return non("Donnez un nom à la règle (60 caractères au plus).");
  const mots: string[] = [];
  const vus = new Set<string>();
  for (const brut of Array.isArray(r.mots_cles) ? r.mots_cles : []) {
    const mot = typeof brut === "string" ? brut.trim() : "";
    const cle = normaliser(mot);
    if (!mot || vus.has(cle)) continue;
    // Un mot d'une ou deux lettres déclencherait la règle à tout propos.
    if (cle.length < 3) return non(`« ${mot} » est trop court : trois lettres au moins.`);
    if (mot.length > 80) return non("Une expression dépasse 80 caractères.");
    vus.add(cle);
    mots.push(mot);
  }
  if (!mots.length) return non("Indiquez au moins un mot-clé.");
  if (mots.length > 200) return non("200 mots-clés au plus par règle.");
  return { valeur: { libelle, mots_cles: mots, actif: r.actif !== false } };
}
