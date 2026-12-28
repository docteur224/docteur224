"use client";

import Link from "next/link";
import AgendaEtablissement from "@/components/etablissement/AgendaEtablissement";
import { FicheAbsente, StatutMedecin } from "@/components/etablissement/communs";
import EtablissementShell from "@/components/etablissement/EtablissementShell";
import { MENU_ETABLISSEMENT } from "@/components/etablissement/menu-etablissement";
import {
  Attente, Avatar, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Message,
} from "@/components/vitalis/base";
import { Calendar, ChevronRight, Stethoscope, TrendingUp, UserPlus, Users } from "@/components/vitalis/icones";
import {
  useEtablissementConnecte, useMedecinsRattaches, useStatistiquesEtablissement,
} from "@/lib/etablissement";

/*
 * Tableau de bord : quatre chiffres, les médecins, les raccourcis et l'agenda.
 *
 * Tous les chiffres viennent de `statistiques_etablissement` (migration 0054) ;
 * aucun n'est estimé. Les rendez-vous sont réels mais ANONYMES : ils
 * appartiennent au médecin et à son patient (RLS de `rendez_vous`).
 */

const RACCOURCIS = ["medecins", "statistiques", "informations", "abonnement"].map(
  (page) => MENU_ETABLISSEMENT.find((l) => l.href === `/espace-etablissement/${page}`)!
);

export default function TableauDeBordEtablissement() {
  const { etablissement, chargement, erreur, recharger } = useEtablissementConnecte();
  const medecins = useMedecinsRattaches(etablissement?.id);
  const statistiques = useStatistiquesEtablissement(etablissement?.id);

  if (!chargement && !etablissement) return <FicheAbsente erreur={erreur} recharger={recharger} />;

  const { rattaches } = medecins;
  const { stats } = statistiques;
  /* Donnée absente et zéro ne se confondent pas : « — » et sa raison. */
  const absent = (panne: boolean) => (panne ? "Lecture impossible" : undefined);
  const chiffre = { chargement: statistiques.chargement, precision: absent(!!statistiques.erreur) };

  return (
    <EtablissementShell>
      <EnTetePage titre={etablissement?.nom ?? "Tableau de bord"} description="Vue d’ensemble de l’établissement">
        <BoutonLien niveau="principal" icone={UserPlus} href="/espace-etablissement/medecins">Inviter un médecin</BoutonLien>
      </EnTetePage>

      {/* Tant que l'établissement n'est pas validé, aucun patient ne peut le
          trouver : sans ce mot, on attendrait des rendez-vous impossibles. */}
      {etablissement && etablissement.statut !== "valide" && (
        etablissement.statut === "refuse" ? (
          <Message ton="danger" titre="La validation de cet établissement a été refusée">
            Sa fiche n’apparaît pas dans la recherche. Contactez l’administrateur de la plateforme.
          </Message>
        ) : (
          <Message ton="attente" titre="Établissement en cours de validation">
            Sa fiche n’apparaît pas encore dans la recherche des patients.
          </Message>
        )
      )}

      <Indicateurs>
        <Indicateur
          libelle="Médecins rattachés" icone={Stethoscope} chargement={medecins.chargement}
          valeur={medecins.erreur ? null : rattaches.length} precision={absent(medecins.erreur)}
        />
        <Indicateur libelle="RDV aujourd’hui" icone={Calendar} valeur={stats?.rdvAujourdhui ?? null} {...chiffre} />
        <Indicateur libelle="Assistant(e)s" icone={Users} valeur={stats?.assistants ?? null} {...chiffre} />
        <Indicateur libelle="RDV ce mois" icone={TrendingUp} valeur={stats?.rdvMois ?? null} {...chiffre} />
      </Indicateurs>

      <div className="vt-duo">
        <Carte titre="Médecins de l’établissement" corps={false}>
          {medecins.chargement ? (
            [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={36} /></div>)
          ) : medecins.erreur ? (
            <EtatErreur titre="La liste des médecins n’a pas pu être chargée" reessayer={medecins.recharger} />
          ) : rattaches.length === 0 ? (
            <EtatVide
              icone={Stethoscope} titre="Aucun médecin rattaché pour l’instant"
              action={<BoutonLien href="/espace-etablissement/medecins">Inviter un médecin</BoutonLien>}
            />
          ) : (
            <ul>
              {rattaches.slice(0, 3).map((m) => (
                <li key={m.id} className="vt-ligne">
                  <Avatar nom={m.nom.replace(/^(Dr|Pr) /, "")} />
                  <div className="vt-ligne-texte">
                    <p className="vt-fort">{m.nom}</p>
                    <p className="vt-meta">{m.specialite}</p>
                  </div>
                  <StatutMedecin statut={m.statut} />
                </li>
              ))}
              <li>
                <Link href="/espace-etablissement/medecins" className="vt-ligne vt-ligne-lien">
                  <span className="vt-ligne-texte vt-fort">Voir tous les médecins</span>
                  <ChevronRight taille={16} />
                </Link>
              </li>
            </ul>
          )}
        </Carte>

        <Carte titre="Accès rapide" corps={false}>
          <nav aria-label="Accès rapide">
            {RACCOURCIS.map(({ href, icone: Pictogramme, label }) => (
              <Link key={href} href={href} className="vt-ligne vt-ligne-lien">
                <Pictogramme />
                <span className="vt-ligne-texte vt-fort">{label}</span>
                <ChevronRight taille={16} />
              </Link>
            ))}
          </nav>
        </Carte>
      </div>

      {etablissement && (
        <AgendaEtablissement
          etabId={etablissement.id} medecins={rattaches}
          chargementMedecins={medecins.chargement} erreurMedecins={medecins.erreur}
        />
      )}
    </EtablissementShell>
  );
}
