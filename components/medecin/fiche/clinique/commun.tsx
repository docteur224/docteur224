import { Statut } from "@/components/vitalis/base";
import { Check, TriangleAlert } from "@/components/vitalis/icones";
import { heureDe, jourDe } from "@/lib/documents";
import type { Niveau } from "@/lib/normes-constantes";

/** « 24/10/2026 à 09:30 », à l'heure de Conakry. */
export const dateHeure = (iso: string) => `${jourDe(iso)} à ${heureDe(iso)}`;

const TON = { normal: "succes", attention: "attente", alerte: "danger" } as const;

/**
 * État d'une valeur : couleur ET icône ET libellé. Une couleur seule ne se lit
 * pas sous daltonisme, et « rouge » ne dit pas en quoi la valeur est anormale.
 */
export function StatutValeur({ niveau, libelle }: { niveau: Niveau; libelle: string }) {
  return <Statut ton={TON[niveau]} icone={niveau === "normal" ? Check : TriangleAlert}>{libelle}</Statut>;
}
