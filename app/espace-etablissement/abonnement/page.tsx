"use client";

import Link from "next/link";
import { FicheAbsente } from "@/components/etablissement/communs";
import EtablissementShell from "@/components/etablissement/EtablissementShell";
import { Attente, Carte, EnTetePage, EtatErreur, EtatVide, Message, Statut, type Ton } from "@/components/vitalis/base";
import { Check, Wallet } from "@/components/vitalis/icones";
import { formatDateLongue } from "@/lib/dates";
import {
  DETAILS_PALIERS, libelleTaille, NOMS_PALIERS, useEtablissementConnecte, useMedecinsRattaches,
} from "@/lib/etablissement";
import { formatGNF } from "@/lib/format";
import { useAbonnement } from "@/lib/pro";

/*
 * Abonnement : le palier FACTURÉ, celui de la table `abonnements`, jamais
 * déduit du nombre de médecins. Prix, quotas et tailles viennent de
 * `tarifs_plateforme`. Le palier ne change pas tout seul : c'est
 * l'administration qui requalifie une structure devenue trop grande.
 */

const STATUT: Record<string, { ton: Ton; mot: string }> = {
  essai: { ton: "info", mot: "Essai" },
  actif: { ton: "succes", mot: "Actif" },
  expire: { ton: "danger", mot: "Expiré" },
  annule: { ton: "danger", mot: "Annulé" },
};

const nomPalier = (formule: string) => NOMS_PALIERS[formule] ?? formule;

export default function AbonnementEtablissement() {
  const { etablissement, ...fiche } = useEtablissementConnecte();
  const medecins = useMedecinsRattaches(etablissement?.id);
  const { abonnement, tarifs, chargement, erreur, recharger } = useAbonnement();

  if (!fiche.chargement && !etablissement) return <FicheAbsente erreur={fiche.erreur} recharger={fiche.recharger} />;

  // Les paliers de structure portent une taille ; standard et premium sont les
  // formules individuelles des médecins.
  const paliers = tarifs
    .filter((t) => t.medecinsMin !== null || t.medecinsMax !== null)
    .sort((a, b) => (a.prixMensuel ?? 0) - (b.prixMensuel ?? 0));
  const courant = paliers.find((p) => p.formule === abonnement?.formule);
  const annuel = abonnement?.periode === "annuel";
  const prix = (p: (typeof paliers)[number]) => `${formatGNF(annuel ? p.prixAnnuel : p.prixMensuel)} / ${annuel ? "an" : "mois"}`;

  const nb = medecins.rattaches.length;
  const compte = medecins.chargement || medecins.erreur ? null : nb;
  // On ne parle de requalification que si la taille dépasse le plafond.
  const depasse = compte !== null && !!courant && courant.medecinsMax !== null && nb > courant.medecinsMax;
  const conseille = depasse
    ? paliers.find((p) => (p.medecinsMin === null || nb >= p.medecinsMin) && (p.medecinsMax === null || nb <= p.medecinsMax))
    : undefined;

  const statut = abonnement && STATUT[abonnement.statut];
  const enCours = abonnement?.statut === "essai" || abonnement?.statut === "actif";

  return (
    <EtablissementShell>
      <EnTetePage titre="Abonnement" description="Le palier facturé à votre établissement" />

      {erreur ? (
        <Carte corps={false}><EtatErreur titre="L’abonnement n’a pas pu être chargé" reessayer={recharger} /></Carte>
      ) : (
        <>
          <Carte titre="Palier actuel" action={statut ? <Statut ton={statut.ton}>{statut.mot}</Statut> : undefined} corps={chargement || !!courant}>
            {chargement ? <Attente hauteur={120} /> : !courant || !abonnement ? (
              <EtatVide icone={Wallet} titre="Aucun abonnement ouvert pour cet établissement" />
            ) : (
              <div className="vt-pile">
                <dl className="vt-recap">
                  <div><dt>Palier</dt><dd className="vt-fort">{nomPalier(courant.formule)}</dd></div>
                  <div><dt>Prix</dt><dd>{prix(courant)}</dd></div>
                  <div><dt>Taille prévue</dt><dd>{libelleTaille(courant.medecinsMin, courant.medecinsMax)}</dd></div>
                  <div><dt>Médecins rattachés</dt><dd>{compte ?? (medecins.erreur ? "Lecture impossible" : "…")}</dd></div>
                  <div><dt>SMS inclus</dt><dd>{courant.quotaSms.toLocaleString("fr-FR")} par mois</dd></div>
                  <div>
                    <dt>{enCours ? "Échéance" : "Fin"}</dt>
                    <dd>{abonnement.dateFin ? formatDateLongue(abonnement.dateFin) : "Sans échéance enregistrée"}</dd>
                  </div>
                </dl>
                {depasse && (
                  <Message ton="attente" titre="Votre établissement dépasse la taille de son palier">
                    Il compte {nb} médecins, au-delà du plafond du palier {nomPalier(courant.formule)}.
                    {conseille && ` L’administration de la plateforme le requalifiera vers ${nomPalier(conseille.formule)}.`}
                  </Message>
                )}
              </div>
            )}
          </Carte>

          <Carte titre="Les paliers" description={`Prix affichés ${annuel ? "à l’année" : "au mois"}, tels que réglés par la plateforme.`}>
            <div className="vt-pile">
              {chargement ? <Attente hauteur={200} /> : paliers.length === 0 ? <p>Grille tarifaire indisponible.</p> : (
                <ul className="vt-paliers">
                  {paliers.map((p) => {
                    const actuel = p === courant;
                    return (
                      <li key={p.formule} className="vt-encadre" aria-current={actuel || undefined}>
                        <div className="vt-encadre-tete">
                          <h3 className="vt-fort">{nomPalier(p.formule)}</h3>
                          {actuel && <Statut ton="info" icone={Check}>Actuel</Statut>}
                        </div>
                        <div>
                          <p className="vt-fort">{prix(p)}</p>
                          <p className="vt-meta">{libelleTaille(p.medecinsMin, p.medecinsMax)}</p>
                        </div>
                        <ul className="vt-avantages">
                          {[
                            ...(DETAILS_PALIERS[p.formule] ?? []),
                            `${p.quotaSms.toLocaleString("fr-FR")} SMS inclus par mois`,
                            ...(p.assistantsInclus !== null ? [`${p.assistantsInclus} assistant(e)s inclus`] : []),
                          ].map((a) => <li key={a}><Check taille={16} trait={2} />{a}</li>)}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Message>
                Le palier suit la taille de la structure : invitez ou retirez des médecins depuis{" "}
                <Link className="vt-lien" href="/espace-etablissement/medecins">Médecins</Link>. Sa requalification est décidée
                par la plateforme. La prise de rendez-vous reste gratuite pour les patients.
              </Message>
            </div>
          </Carte>
        </>
      )}
    </EtablissementShell>
  );
}
