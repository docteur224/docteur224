import { MOIS_LONGS } from "../dates.ts";

/** Ce que la base rend pour écrire un SMS (migration 0118). */
export interface MessageSalle {
  type: "transfere" | "deplace" | "annule";
  date_rdv: string;
  heure_rdv: string;
  medecin: string;
  pour_qui: string | null;
}

/** Court, et sans motif de consultation : un SMS se lit par-dessus l'épaule. */
export function texteSms(m: MessageSalle): string {
  const [, mois, jour] = m.date_rdv.split("-").map(Number);
  const quand = `le ${jour === 1 ? "1er" : jour} ${MOIS_LONGS[mois - 1].toLowerCase()} à ${m.heure_rdv.slice(0, 5)}`;
  const rdv = `Docteur 224 : votre RDV${m.pour_qui ? ` pour ${m.pour_qui}` : ""}`;
  if (m.type === "transfere") return `${rdv} est confié à ${m.medecin}, ${quand}.`;
  if (m.type === "deplace") return `${rdv} avec ${m.medecin} est déplacé : ${quand}.`;
  return `${rdv} avec ${m.medecin}, prévu ${quand}, est annulé.`;
}
