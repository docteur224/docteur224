"use client";

import AdminShell from "@/components/admin/AdminShell";
import {
  Attente, Bouton, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Message, Statut,
} from "@/components/vitalis/base";
import { GrapheBarres } from "@/components/vitalis/graphes";
import {
  BadgeCheck, CalendarPlus, HeartPulse, Hospital, Plus, ShieldAlert, TrendingUp, Users, type Icone,
} from "@/components/vitalis/icones";
import {
  useCompteursAdmin,
  useCroissanceInscriptions,
  useEtablissementsEnAttente,
  useMedecinsEnAttente,
  useSignalements,
} from "@/lib/admin";
import { capitaliser, MOIS_LONGS } from "@/lib/dates";

/*
 * Tableau de bord de la console : chiffres clés comptés en direct, files qui
 * attendent une décision, croissance des inscriptions.
 */
export default function TableauDeBordAdmin() {
  const medecins = useMedecinsEnAttente();
  const etablissements = useEtablissementsEnAttente();
  const signalements = useSignalements();
  const compteurs = useCompteursAdmin();
  const croissance = useCroissanceInscriptions();

  const jour = new Date();
  const moisCourant = capitaliser(`${MOIS_LONGS[jour.getMonth()]} ${jour.getFullYear()}`);
  const chiffre = (valeur: number, precision: string, unite: string, unites: string) =>
    compteurs.erreur
      ? { valeur: null, precision: "Lecture impossible" }
      : { valeur, precision, unite: valeur > 1 ? unites : unite, chargement: compteurs.chargement };
  const periode = croissance.mois.length > 0
    && `Nouveaux comptes par mois, ${croissance.mois[0].libelle} à ${croissance.mois.at(-1)!.libelle}`;

  return (
    <AdminShell refondu>
      <EnTetePage titre="Administration" description="Vue d’ensemble de la plateforme">
        <BoutonLien niveau="principal" icone={Plus} href="/espace-admin/nouveau-rdv">RDV pour un patient</BoutonLien>
      </EnTetePage>

      {compteurs.erreur && (
        <Message ton="danger" annonce action={<Bouton petit onClick={compteurs.recharger}>Réessayer</Bouton>}>
          Les chiffres clés n’ont pas pu être lus. Vérifiez votre connexion, puis réessayez.
        </Message>
      )}
      <Indicateurs serres>
        <Indicateur libelle="Utilisateurs" icone={Users} {...chiffre(compteurs.utilisateurs, "Tous rôles confondus", "compte", "comptes")} />
        <Indicateur libelle="Médecins" icone={HeartPulse} {...chiffre(compteurs.medecinsValides, "Dossier approuvé", "validé", "validés")} />
        <Indicateur libelle="RDV ce mois" icone={CalendarPlus} {...chiffre(compteurs.rdvCeMois, moisCourant, "rendez-vous", "rendez-vous")} />
      </Indicateurs>

      <Carte titre="À traiter" corps={false}>
        <FileATraiter
          icone={BadgeCheck} titre="Médecins à valider" detail="Diplômes et cartes de l’Ordre à vérifier"
          href="/espace-admin/validations" action="Traiter" {...medecins} nombre={medecins.dossiers.length}
        />
        <FileATraiter
          icone={Hospital} titre="Établissements à rattacher" detail="Demandes de rattachement à approuver"
          href="/espace-admin/validations" action="Traiter" {...etablissements} nombre={etablissements.dossiers.length}
        />
        <FileATraiter
          icone={ShieldAlert} titre="Signalements à examiner" detail="Avis ou comptes signalés"
          href="/espace-admin/moderation" action="Examiner" {...signalements} nombre={signalements.signalements.length}
        />
      </Carte>

      <Carte titre="Croissance des inscriptions" description={periode}>
        {croissance.erreur ? (
          <EtatErreur titre="Les inscriptions n’ont pas pu être lues" reessayer={croissance.recharger} />
        ) : croissance.chargement ? (
          <Attente hauteur={240} />
        ) : croissance.mois.every((m) => m.total === 0) ? (
          <EtatVide icone={TrendingUp} titre="Aucune inscription sur six mois">
            Les barres apparaîtront dès la première inscription.
          </EtatVide>
        ) : (
          <GrapheBarres
            titre="Croissance des inscriptions" unite="inscription" colonne="Mois"
            points={croissance.mois.map((m) => ({ court: m.mois, libelle: capitaliser(m.libelle), valeur: m.total }))}
          />
        )}
      </Carte>
    </AdminShell>
  );
}

function FileATraiter({ icone: Pictogramme, titre, detail, href, action, nombre, chargement, erreur, recharger }: {
  icone: Icone;
  titre: string;
  detail: string;
  href: string;
  action: string;
  nombre: number;
  chargement: boolean;
  erreur: boolean;
  recharger: () => void;
}) {
  return (
    <div className="vt-ligne vt-file">
      <Pictogramme />
      <div className="vt-ligne-texte">
        <h3 className="vt-fort">{titre}</h3>
        <p className="vt-meta">{detail}</p>
      </div>
      <div className="vt-ligne-suite">
        {chargement ? (
          <Attente largeur={120} hauteur={24} />
        ) : erreur ? (
          <>
            <Statut ton="danger">Non lu</Statut>
            <Bouton niveau="tertiaire" aria-label={`Réessayer : ${titre}`} onClick={recharger}>Réessayer</Bouton>
          </>
        ) : nombre === 0 ? (
          <>
            <Statut ton="succes">À jour</Statut>
            <BoutonLien niveau="tertiaire" href={href} aria-label={`Ouvrir : ${titre}`}>Ouvrir</BoutonLien>
          </>
        ) : (
          <>
            <Statut ton="attente">{nombre.toLocaleString("fr-FR")} en attente</Statut>
            <BoutonLien niveau="principal" href={href} aria-label={`${action} : ${titre}`}>{action}</BoutonLien>
          </>
        )}
      </div>
    </div>
  );
}
