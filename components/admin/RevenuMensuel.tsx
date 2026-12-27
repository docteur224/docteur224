import { Bouton, Carte, EtatVide } from "@/components/vitalis/base";
import { GrapheLigne } from "@/components/vitalis/graphes";
import { Wallet } from "@/components/vitalis/icones";
import { MOIS_LONGS } from "@/lib/dates";
import { formatGNF } from "@/lib/format";

/*
 * Revenu net des 12 derniers mois.
 *
 * Net, et pas brut : les remboursements sont déjà retranchés en SQL. Un
 * chiffre d'affaires qui les ignore se dément au premier litige.
 */

/** Pas MOIS_COURTS : juin et juillet s'y abrègent pareil, et se suivent ici. */
const MOIS_AXE = ["Jan.", "Fév.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];

/** « 1 250 000 » devient « 1,3 M » : l'axe doit rester lisible, pas exact. */
function abrege(montant: number): string {
  const n = Math.abs(montant);
  if (n >= 1_000_000) return `${(montant / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
  if (n >= 1_000) return `${Math.round(montant / 1_000).toLocaleString("fr-FR")} k`;
  return montant.toLocaleString("fr-FR");
}

export default function RevenuMensuel({ serie, onVoirFile }: {
  serie: { mois: string; revenu: number }[];
  /** Mène aux versements à rapprocher, quand il n'y a encore rien à tracer. */
  onVoirFile: () => void;
}) {
  const points = serie.map(({ mois, revenu }) => {
    const m = Number(mois.slice(5, 7)) - 1;
    return { court: MOIS_AXE[m] ?? mois, libelle: `${MOIS_LONGS[m] ?? mois} ${mois.slice(0, 4)}`, valeur: revenu };
  });
  const total = serie.reduce((t, m) => t + m.revenu, 0);
  const periode = points.length ? `${points[0].libelle} à ${points[points.length - 1].libelle}` : "12 derniers mois";

  return (
    <Carte
      titre="Revenu net" description={`GNF, ${periode}. Abonnements et recharges encaissés, remboursements déduits.`}
      action={total !== 0 && <p><b className="vt-fort vt-num">{formatGNF(total)}</b> <span className="vt-meta">au total</span></p>}
    >
      {points.every((p) => p.valeur === 0) ? (
        <EtatVide
          icone={Wallet} titre="Aucun encaissement sur les 12 derniers mois"
          action={<Bouton onClick={onVoirFile}>Voir les versements à rapprocher</Bouton>}
        >
          La courbe apparaîtra dès le premier versement confirmé.
        </EtatVide>
      ) : (
        <GrapheLigne titre="Revenu net par mois" points={points} colonne="Mois" mesure="Revenu net (GNF)" exact={formatGNF} abrege={abrege} />
      )}
    </Carte>
  );
}
