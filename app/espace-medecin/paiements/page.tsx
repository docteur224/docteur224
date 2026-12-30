"use client";

import { useState } from "react";
import { useVerrou } from "@/components/assistant/communs";
import MedecinShell from "@/components/medecin/MedecinShell";
import {
  Bouton, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Ligne, LignesAttente,
  PiedPagination, Statut, Tableau, type Ton,
} from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Clock, FileText, RotateCcw, Wallet } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { usePagination } from "@/components/site/Pagination";
import { formatDateIntl } from "@/lib/dates";
import { formatGNF } from "@/lib/format";
import { ouvrirPdf } from "@/lib/ouvrir-pdf";
import {
  LIBELLES_STATUT, useHistoriquePaiements, type FamillePaiement, type MouvementPaiement, type StatutPaiement,
} from "@/lib/paiements";

/*
 * Ce que le professionnel a versé à Docteur 224 : abonnements, recharges SMS et
 * remboursements dans une seule liste. Le reçu n'est proposé que sur un
 * versement réellement encaissé, ce que la route revérifie.
 */
const FILTRES: { cle: "tous" | FamillePaiement; libelle: string }[] = [
  { cle: "tous", libelle: "Tous" },
  { cle: "abonnement", libelle: "Abonnements" },
  { cle: "recharge", libelle: "Recharges SMS" },
  { cle: "remboursement", libelle: "Remboursements" },
];
const TON: Record<StatutPaiement, Ton> = {
  confirme: "succes", en_attente: "attente", refuse: "danger", rembourse: "neutre", annule: "neutre",
};
const MOYENS: Record<string, string> = { orange_money: "Orange Money", mtn_momo: "MTN MoMo", carte: "Carte bancaire" };

const dateLongue = (iso: string) => (iso ? formatDateIntl(iso, { day: "2-digit", month: "long", year: "numeric" }) : "—");
const recuPossible = (m: MouvementPaiement) =>
  m.famille !== "remboursement" && (m.statut === "confirme" || m.statut === "rembourse");

export default function MesPaiements() {
  const { mouvements, totalPaye, totalEnAttente, totalRembourse, chargement, erreur, recharger } = useHistoriquePaiements();
  const [filtre, setFiltre] = useState<(typeof FILTRES)[number]["cle"]>("tous");
  const liste = mouvements.filter((m) => filtre === "tous" || m.famille === filtre);
  const pagi = usePagination(liste, 20);
  const verrou = useVerrou();
  const [recu, setRecu] = useState<string | null>(null);

  async function ouvrirRecu(m: MouvementPaiement) {
    setRecu(m.id);
    const res = await ouvrirPdf(() => fetch("/api/recu-paiement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: m.id, famille: m.famille }),
    }), "Reçu indisponible.");
    setRecu(null);
    if (res.erreur) notifier(res.erreur, "erreur");
  }

  const somme = (valeur: number) => (erreur ? null : formatGNF(valeur));
  const absent = erreur ? "Lecture impossible" : undefined;

  return (
    <MedecinShell refondu reserveAuMedecin>
      <EnTetePage titre="Mes paiements" description="Abonnements, recharges SMS et remboursements" />
      <Indicateurs>
        <Indicateur libelle="Total réglé" icone={Wallet} chargement={chargement} valeur={somme(totalPaye)} precision={absent ?? "Remboursements déduits"} />
        <Indicateur libelle="En attente de confirmation" icone={Clock} chargement={chargement} valeur={somme(totalEnAttente)} precision={absent} />
        <Indicateur libelle="Remboursé" icone={RotateCcw} chargement={chargement} valeur={somme(totalRembourse)} precision={absent} />
      </Indicateurs>

      <Carte titre="Historique" corps={false}>
        {erreur ? <EtatErreur titre="Les paiements n’ont pas pu être chargés" reessayer={recharger} /> : (
          <>
            <div className="vt-filtres">
              <Segments
                libelle="Nature du paiement" valeur={filtre}
                options={FILTRES.map((f) => ({
                  ...f,
                  nombre: chargement ? undefined
                    : f.cle === "tous" ? mouvements.length : mouvements.filter((m) => m.famille === f.cle).length,
                }))}
                onChange={(cle) => {
                  setFiltre(cle);
                  pagi.setPage(0);
                }}
              />
            </div>
            {!chargement && liste.length === 0 ? (
              <EtatVide icone={Wallet} titre={filtre === "tous" ? "Aucun paiement pour l’instant" : "Aucun paiement pour ce filtre"}>
                Vos règlements apparaîtront ici dès votre premier versement.
              </EtatVide>
            ) : (
              <Tableau
                legende="Historique des paiements"
                colonnes={[
                  { titre: "Objet" }, { titre: "Date" }, { titre: "Référence" }, { titre: "Montant", droite: true },
                  { titre: "État" }, { titre: "Actions", droite: true },
                ]}
              >
                {chargement ? <LignesAttente colonnes={6} /> : pagi.tranche.map((m) => (
                  <Ligne key={`${m.famille}-${m.id}`}>
                    <Cellule genre="principale">
                      <span className="vt-fort">{m.objet}</span>
                      {m.motif && <span className="vt-meta vt-bloc">{m.motif}</span>}
                    </Cellule>
                    <Cellule titre="Date">{dateLongue(m.date)}</Cellule>
                    <Cellule titre="Référence">
                      {m.reference || "—"}
                      {m.moyen && <span className="vt-meta vt-bloc">{MOYENS[m.moyen] ?? m.moyen}</span>}
                    </Cellule>
                    <Cellule genre="droite" titre="Montant">
                      <b className="vt-fort">{m.famille === "remboursement" ? "− " : ""}{formatGNF(m.montantGnf)}</b>
                    </Cellule>
                    <Cellule titre="État"><Statut ton={TON[m.statut] ?? "neutre"}>{LIBELLES_STATUT[m.statut] ?? m.statut}</Statut></Cellule>
                    <Cellule genre="actions">
                      {recuPossible(m) && (
                        <Bouton
                          icone={FileText} enCours={recu === m.id} aria-label={`Reçu, ${m.objet}, ${dateLongue(m.date)}`}
                          onClick={() => verrou(() => ouvrirRecu(m))}
                        >
                          Reçu
                        </Bouton>
                      )}
                    </Cellule>
                  </Ligne>
                ))}
              </Tableau>
            )}
            <PiedPagination
              page={pagi.page} pages={pagi.pages} total={pagi.total} premier={pagi.premier} dernier={pagi.dernier}
              onPage={pagi.setPage} libelle="paiements"
            />
          </>
        )}
      </Carte>
    </MedecinShell>
  );
}
