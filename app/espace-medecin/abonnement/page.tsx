"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import MedecinShell from "@/components/medecin/MedecinShell";
import Paiement from "@/components/medecin/Paiement";
import RappelsEtSms from "@/components/medecin/RappelsEtSms";
import {
  Attente, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Message, Statut, type Ton,
} from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Check, Wallet } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { formatDateIntl } from "@/lib/dates";
import { formatGNF } from "@/lib/format";
import { LIBELLES_STATUT, usePaiements } from "@/lib/paiements";
import { useAbonnement } from "@/lib/pro";

/*
 * Mon abonnement : formule, échéance, règlement en cours, rappels et crédits
 * SMS. Prix et quotas viennent de `tarifs_plateforme`. Choisir une formule ouvre
 * le paiement, sauf quand rien n'est facturé (période gratuite ou essai) : le
 * choix s'enregistre alors directement, et le serveur calcule le statut.
 */
type Formule = "standard" | "premium";
type Periode = "mensuel" | "annuel";

const FORMULES: Formule[] = ["standard", "premium"];
const nomFormule = (f: string) => (f === "premium" ? "Premium" : "Standard");
const nomPeriode = (p: string) => (p === "annuel" ? "annuel" : "mensuel");
const dateCourte = (iso: string) => formatDateIntl(iso, { day: "2-digit", month: "short", year: "numeric" });
const STATUTS: Record<string, { ton: Ton; mot: string }> = {
  actif: { ton: "succes", mot: "Actif" }, essai: { ton: "info", mot: "Essai" },
  expire: { ton: "danger", mot: "Expiré" }, annule: { ton: "danger", mot: "Annulé" },
};
const AVANTAGES: Record<Formule, string[]> = {
  standard: ["Profil et fiche enrichie", "Agenda et gestion des RDV", "Disponibilités et créneaux", "1 assistant(e)"],
  premium: [
    "Tout le Standard", "Mise en avant (en vedette)", "Priorité dans la recherche", "Plus de photos et d’assistant(e)s", "Statistiques avancées",
  ],
};

export default function AbonnementMedecin() {
  const { abonnement, tarifs, changerFormule, chargement, erreur, recharger } = useAbonnement();
  const paiements = usePaiements();
  const { moyens, enAttente, gratuit } = paiements;
  const [periodeVue, setPeriodeVue] = useState<Periode | null>(null);
  const periode: Periode = periodeVue ?? (abonnement?.periode === "annuel" ? "annuel" : "mensuel");
  /** Ce que la fenêtre doit régler. On peut demander Premium en étant Standard. */
  const [aRegler, setARegler] = useState<{ formule: Formule; reprise: boolean } | null>(null);
  const [aConfirmer, setAConfirmer] = useState<Formule | null>(null);

  // Sans abonnement, la carte Standard passe pour la formule actuelle, comme avant.
  const formule = abonnement?.formule ?? "standard";
  const tarif = (f: Formule) => tarifs.find((t) => t.formule === f);
  const prix = (f: Formule) => ({ mensuel: tarif(f)?.prixMensuel ?? 0, annuel: tarif(f)?.prixAnnuel ?? 0 });
  const statut = abonnement && STATUTS[abonnement.statut];
  const historique = paiements.paiements.filter((p) => p.statut !== "en_attente").slice(0, 5);
  const pret = !paiements.chargement && !paiements.erreur;
  const reprendre = () => enAttente && setARegler({ formule: enAttente.formule === "premium" ? "premium" : "standard", reprise: true });

  return (
    <MedecinShell refondu reserveAuMedecin>
      <EnTetePage titre="Mon abonnement" description="Votre présence sur Docteur 224" />

      {paiements.erreur && (
        <Message ton="danger" titre="Les moyens de paiement n’ont pas pu être chargés" action={<Bouton onClick={paiements.recharger}>Réessayer</Bouton>}>
          Aucun règlement n’est possible pour l’instant.
        </Message>
      )}

      {enAttente && (
        <Message
          ton="attente" titre={`Règlement en cours : ${nomFormule(enAttente.formule)} ${nomPeriode(enAttente.periode)}`}
          action={<Bouton disabled={!pret} onClick={reprendre}>Instructions de paiement</Bouton>}
        >
          {formatGNF(enAttente.montantGnf)}, référence {enAttente.reference}. Votre formule change dès que notre équipe confirme la réception.
        </Message>
      )}

      {erreur ? (
        <Carte corps={false}><EtatErreur titre="L’abonnement n’a pas pu être chargé" reessayer={recharger} /></Carte>
      ) : (
        <>
          <Carte
            titre="Abonnement actuel" corps={chargement || !!abonnement}
            action={!chargement && abonnement ? <Statut ton={statut?.ton ?? "neutre"}>{statut?.mot ?? abonnement.statut}</Statut> : undefined}
          >
            {chargement ? <Attente hauteur={96} /> : !abonnement ? (
              <EtatVide icone={Wallet} titre="Aucun abonnement">Choisissez une formule ci-dessous.</EtatVide>
            ) : (
              <div className="vt-pile">
                <dl className="vt-recap">
                  <div><dt>Formule</dt><dd className="vt-fort">{nomFormule(abonnement.formule)}</dd></div>
                  <div><dt>Facturation</dt><dd>{abonnement.periode === "annuel" ? "Annuelle" : "Mensuelle"}</dd></div>
                  <div><dt>Échéance</dt><dd>{abonnement.dateFin ? dateCourte(abonnement.dateFin) : "Sans échéance"}</dd></div>
                </dl>
                <Message>La prise de rendez-vous reste gratuite pour vos patients. Vous payez uniquement votre abonnement.</Message>
              </div>
            )}
          </Carte>

          <Carte titre="Changer de formule">
            <div className="vt-pile">
              <div>
                <Segments
                  libelle="Facturation" valeur={periode} onChange={setPeriodeVue}
                  options={[{ cle: "mensuel", libelle: "Mensuel" }, { cle: "annuel", libelle: "Annuel (2 mois offerts)" }]}
                />
              </div>
              {chargement ? <Attente hauteur={240} /> : (
                <ul className="vt-paliers">
                  {FORMULES.map((f) => {
                    const actuel = formule === f;
                    const paye = enAttente?.formule === f;
                    return (
                      <li key={f} className="vt-encadre" aria-current={actuel || undefined}>
                        <div className="vt-encadre-tete">
                          <h3 className="vt-fort">{nomFormule(f)}</h3>
                          {actuel && <Statut ton="info" icone={Check}>Actuel</Statut>}
                        </div>
                        <p className="vt-fort">{tarif(f) ? `${formatGNF(prix(f)[periode])} / ${periode === "annuel" ? "an" : "mois"}` : "Prix indisponible"}</p>
                        <ul className="vt-avantages">
                          {[
                            ...AVANTAGES[f],
                            ...(tarif(f) ? [`${tarif(f)!.quotaSms.toLocaleString("fr-FR")} SMS inclus par mois`] : []),
                            "Rappels WhatsApp hors quota",
                          ].map((a) => <li key={a}><Check taille={16} trait={2} />{a}</li>)}
                        </ul>
                        {actuel ? <Bouton disabled>Formule actuelle</Bouton>
                          : paye ? <Bouton disabled={!pret} onClick={reprendre}>Paiement en cours</Bouton>
                          : (
                            <Bouton disabled={!pret || !tarif(f)} onClick={() => (gratuit ? setAConfirmer(f) : setARegler({ formule: f, reprise: false }))}>
                              Choisir {nomFormule(f)}
                            </Bouton>
                          )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {pret && (
                <p className="vt-meta">
                  {gratuit
                    ? "Aucun règlement n’est demandé pendant la période gratuite : changez de formule librement."
                    : "Règlement par Orange Money, MTN Mobile Money ou carte bancaire. Votre formule change une fois le versement confirmé par notre équipe."}
                </p>
              )}
            </div>
          </Carte>
        </>
      )}

      <RappelsEtSms moyens={moyens} paiementPossible={pret} />

      {historique.length > 0 && (
        <Carte titre="Derniers paiements" corps={false} action={<BoutonLien href="/espace-medecin/paiements">Tout l’historique et mes reçus</BoutonLien>}>
          {historique.map((p) => (
            <div key={p.id} className="vt-ligne">
              <div className="vt-ligne-texte">
                <p className="vt-fort">{nomFormule(p.formule)} {nomPeriode(p.periode)} · {formatGNF(p.montantGnf)}</p>
                <p className="vt-meta">{[dateCourte(p.creeLe), `réf. ${p.reference}`, p.motifRefus].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="vt-ligne-suite">
                <Statut ton={p.statut === "confirme" ? "succes" : p.statut === "refuse" ? "danger" : "neutre"}>{LIBELLES_STATUT[p.statut]}</Statut>
              </div>
            </div>
          ))}
        </Carte>
      )}

      {aConfirmer && (
        <Confirmation
          titre={`Passer à la formule ${nomFormule(aConfirmer)} ?`} action={`Choisir ${nomFormule(aConfirmer)}`} onFermer={() => setAConfirmer(null)}
          onConfirmer={async () => {
            const res = await changerFormule(aConfirmer, periode).catch((e: Error) => ({ erreur: e.message }));
            if (res.erreur) return lisible(res.erreur);
            notifier("Formule mise à jour. Rien à payer pour l’instant.");
          }}
        >
          Facturation {periode === "annuel" ? "annuelle" : "mensuelle"}. Aucun règlement n’est demandé pendant la période gratuite.
        </Confirmation>
      )}
      {aRegler && (
        <Paiement
          achat={{
            type: "abonnement", formule: aRegler.formule, libelle: nomFormule(aRegler.formule), prix: prix(aRegler.formule),
            // En reprise, c'est la périodicité déjà demandée qui compte.
            periode: !aRegler.reprise ? periode : enAttente?.periode === "annuel" ? "annuel" : "mensuel",
            onPeriode: aRegler.reprise ? undefined : setPeriodeVue,
          }}
          moyens={moyens} reprise={aRegler.reprise ? enAttente : null} onFermer={() => setARegler(null)} apres={paiements.recharger}
        />
      )}
    </MedecinShell>
  );
}
