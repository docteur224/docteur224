"use client";

import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";
import {
  BoutonLien, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente, Message, Statut, Tableau, type Ton,
} from "@/components/vitalis/base";
import { Hospital, TriangleAlert } from "@/components/vitalis/icones";
import { useEtablissementsInscrits, type EtablissementInscrit } from "@/lib/admin";

/*
 * Établissements : toutes les structures de la plateforme.
 *
 * L'écran porte aussi le signal de requalification. Le palier d'abonnement est
 * figé au type déclaré à l'inscription, quand la structure n'a encore aucun
 * médecin : une clinique passée à 18 praticiens reste facturée au palier
 * clinique jusqu'à ce que quelqu'un le remarque.
 */

const PALIERS: Record<string, string> = {
  structure: "Structure de proximité",
  cabinet: "Cabinet, plateau technique",
  clinique: "Clinique, centre médical",
  hopital: "Hôpital, centre hospitalier",
};
const palier = (formule: string | null) => (formule ? PALIERS[formule] ?? formule : "Sans abonnement");

const STATUTS: Record<string, [libelle: string, ton: Ton]> = {
  valide: ["Vérifié", "succes"],
  en_attente: ["En attente", "attente"],
  suspendu: ["Suspendu", "neutre"],
  supprime: ["Supprimé", "neutre"],
};

const COLONNES = [
  { titre: "Structure" }, { titre: "Ville" }, { titre: "Médecins", droite: true }, { titre: "Abonnement" },
  { titre: "Vérification", droite: true },
];

export default function EtablissementsAdmin() {
  const { etablissements, chargement, erreur, recharger } = useEtablissementsInscrits();
  const n = etablissements.filter((e) => e.requalifierVers).length;

  return (
    <AdminShell permission="etablissements" refondu>
      <EnTetePage titre="Établissements" description="Toutes les structures de la plateforme" />
      <div className="vt-pile">
        {n > 0 && (
          <Message ton="attente" titre={`${n} structure${n > 1 ? "s" : ""} à requalifier`}>
            {n > 1
              ? "Leur effectif dépasse le plafond de leur palier d’abonnement : elles sont sous-facturées."
              : "Son effectif dépasse le plafond de son palier d’abonnement : elle est sous-facturée."}{" "}
            Les bornes se règlent dans <Link href="/espace-admin/abonnements" className="vt-lien">Abonnements</Link>.
          </Message>
        )}
        <Carte titre="Structures inscrites" corps={false}>
          {erreur && etablissements.length === 0 ? (
            <EtatErreur titre="Les structures n’ont pas pu être lues" reessayer={recharger} />
          ) : !chargement && etablissements.length === 0 ? (
            <EtatVide icone={Hospital} titre="Aucune structure inscrite pour l’instant">
              Une structure s’affiche ici dès la fin de son inscription.
            </EtatVide>
          ) : (
            <Tableau large legende="Structures inscrites" colonnes={COLONNES}>
              {chargement
                ? <LignesAttente lignes={4} colonnes={COLONNES.length} />
                : etablissements.map((e) => <Structure key={e.id} etablissement={e} />)}
            </Tableau>
          )}
        </Carte>
      </div>
    </AdminShell>
  );
}

function Structure({ etablissement: e }: { etablissement: EtablissementInscrit }) {
  const [libelle, ton] = STATUTS[e.statut] ?? ["Rejeté", "danger"];
  return (
    <Ligne>
      <Cellule genre="principale">
        <b className="vt-fort">{e.nom}</b>
        <span className="vt-meta vt-bloc">{e.type}</span>
      </Cellule>
      <Cellule titre="Ville">{e.ville ?? "—"}</Cellule>
      <Cellule genre="droite" titre="Médecins">{e.medecins}</Cellule>
      <Cellule titre="Abonnement">
        {palier(e.formule)}
        {e.requalifierVers && (
          <span className="vt-bloc">
            <Statut ton="attente" icone={TriangleAlert}>À basculer vers {palier(e.requalifierVers)}</Statut>
          </span>
        )}
      </Cellule>
      <Cellule genre="actions">
        {e.statut === "en_attente" && (
          <BoutonLien petit href="/espace-admin/validations" aria-label={`Vérifier ${e.nom}`}>Vérifier</BoutonLien>
        )}
        <Statut ton={ton}>{libelle}</Statut>
      </Cellule>
    </Ligne>
  );
}
