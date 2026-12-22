import { contientTerme, normaliser } from "./texte.ts";

/*
 * Décisions prises AVANT d'interroger l'IA.
 *
 * Volontairement sans modèle : un message d'urgence ne doit dépendre ni d'un
 * service externe, ni de l'interprétation d'une IA. La règle est un simple
 * repérage de termes, réglable dans l'admin (table `chatbot_regles_escalade`).
 * En contrepartie elle ne comprend pas les négations, et c'est assumé :
 * afficher le message d'urgence pour rien coûte moins cher que l'inverse.
 */

export interface RegleEscalade {
  cle: string;
  type: "urgence" | "escalade";
  mots_cles: string[];
  actif: boolean;
  position?: number;
}

export interface Declenchement {
  cle: string;
  type: "urgence" | "escalade";
}

/** Première règle déclenchée ; l'urgence passe toujours devant le reste. */
export function detecterEscalade(
  message: string,
  regles: RegleEscalade[]
): Declenchement | null {
  const texte = normaliser(message);
  const ordre = regles
    .filter((r) => r.actif)
    .sort(
      (a, b) =>
        Number(b.type === "urgence") - Number(a.type === "urgence") ||
        (a.position ?? 0) - (b.position ?? 0)
    );
  const regle = ordre.find((r) => r.mots_cles.some((m) => contientTerme(texte, m)));
  return regle ? { cle: regle.cle, type: regle.type } : null;
}

export type HorairesEquipe = Partial<Record<string, { debut: string; fin: string }>>;

/**
 * L'équipe est-elle joignable ? Heure de Conakry, lue en UTC : la Guinée est
 * à UTC+0 toute l'année (voir `creneauReservable` dans lib/dates.ts).
 */
export function equipeOuverte(horaires: HorairesEquipe, maintenant = new Date()): boolean {
  const plage = horaires[String(maintenant.getUTCDay())];
  if (!plage) return false;
  const heure = maintenant.toISOString().slice(11, 16);
  return heure >= plage.debut && heure < plage.fin;
}
