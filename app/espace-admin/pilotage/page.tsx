"use client";

import { useState } from "react";
import AdminShell from "@/components/admin/AdminShell";
import { usePagination } from "@/components/site/Pagination";
import {
  Attente, Carte, Cellule, EnTetePage, EtatErreur, EtatVide, Ligne, LignesAttente, Message, PiedPagination,
  Progression, Statut, Tableau,
} from "@/components/vitalis/base";
import { Interrupteur } from "@/components/vitalis/champs";
import { MessageSquare, Star } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import {
  basculerVedette, useConsommationSms, useCouverture, useDroitsAdmin, useVedettes, type Couverture,
  type CouvertureVille, type EtatLecture, type Vedette,
} from "@/lib/admin";
import { aPermission } from "@/lib/permissions-admin";

/*
 * Pilotage et croissance : où manquent les médecins, ce que consomment les SMS,
 * qui est mis en avant sur l'accueil public.
 */

/** Jusqu'à trois médecins, l'offre tient à une absence. */
const SEUIL_FAIBLE = 3;
/** Même seuil que la page Abonnements. */
const SEUIL_SMS = 0.8;

const fmt = (n: number) => n.toLocaleString("fr-FR");

function Niveau({ medecins }: { medecins: number }) {
  if (medecins === 0) return <Statut ton="danger">Aucun médecin</Statut>;
  if (medecins <= SEUIL_FAIBLE) return <Statut ton="attente">À renforcer</Statut>;
  return <Statut ton="succes">Couverte</Statut>;
}

export default function PilotageAdmin() {
  const { villes, specialites, ...lecture } = useCouverture();
  return (
    <AdminShell permission="pilotage" refondu>
      <EnTetePage titre="Pilotage et croissance" description="Couverture, consommation SMS et mises en avant" />
      <div className="vt-pile">
        <Bloc
          titre="Couverture par ville" premiere="Ville" lignes={villes} lecture={lecture}
          description="Médecins validés, et rendez-vous pris sur les 30 derniers jours."
          rdv={(v) => (v as CouvertureVille).rdv}
        />
        <Bloc
          titre="Couverture par spécialité" premiere="Spécialité" lignes={specialites} lecture={lecture}
          description={`« À renforcer » : ${SEUIL_FAIBLE} médecins ou moins.`}
        />
        <Sms />
        <Vedettes />
      </div>
    </AdminShell>
  );
}

function Bloc({ titre, description, premiere, lignes, lecture, rdv }: {
  titre: string;
  description: string;
  premiere: string;
  lignes: Couverture[];
  lecture: EtatLecture;
  rdv?: (ligne: Couverture) => number;
}) {
  const { tranche, setPage, ...pagination } = usePagination(lignes, 10);
  const colonnes = [
    { titre: premiere }, { titre: "Médecins", droite: true }, ...(rdv ? [{ titre: "Rendez-vous", droite: true }] : []),
    { titre: "Couverture", droite: true },
  ];
  return (
    <Carte titre={titre} description={description} corps={false}>
      {lecture.erreur && lignes.length === 0 ? (
        <EtatErreur titre="La couverture n’a pas pu être lue" reessayer={lecture.recharger} />
      ) : !lecture.chargement && lignes.length === 0 ? (
        <EtatVide titre="Rien à afficher">La liste se remplit depuis la page Paramètres.</EtatVide>
      ) : (
        <Tableau legende={titre} colonnes={colonnes}>
          {lecture.chargement ? <LignesAttente lignes={4} colonnes={colonnes.length} /> : tranche.map((l) => (
            <Ligne key={l.id}>
              <Cellule genre="principale"><b className="vt-fort">{l.nom}</b></Cellule>
              <Cellule genre="droite" titre="Médecins">{fmt(l.medecins)}</Cellule>
              {rdv && <Cellule genre="droite" titre="Rendez-vous">{fmt(rdv(l))}</Cellule>}
              <Cellule genre="coin"><Niveau medecins={l.medecins} /></Cellule>
            </Ligne>
          ))}
        </Tableau>
      )}
      <PiedPagination {...pagination} onPage={setPage} libelle={rdv ? "villes" : "spécialités"} />
    </Carte>
  );
}

function Sms() {
  const { total, chargement, erreur, recharger } = useConsommationSms();
  const { droits } = useDroitsAdmin();
  const part = total.quotaTotal > 0 ? total.consommes / total.quotaTotal : 0;
  return (
    <Carte
      titre="Consommation SMS" corps={!erreur}
      description="SMS envoyés ce mois-ci par les professionnels, sur le total de leurs quotas."
    >
      {/* Sans la permission Finances, la base ne rend aucune ligne : ce serait
          pris pour un zéro. */}
      {droits && !aPermission(droits, "finance") ? (
        <Message>Ces chiffres sont réservés aux comptes disposant de la permission Finances.</Message>
      ) : erreur ? (
        <EtatErreur titre="La consommation n’a pas pu être lue" reessayer={recharger} />
      ) : chargement ? (
        <Attente hauteur={56} />
      ) : total.quotaTotal === 0 ? (
        <EtatVide icone={MessageSquare} titre="Aucun quota SMS ce mois-ci">Il apparaît avec le premier abonnement actif.</EtatVide>
      ) : (
        <div className="vt-pile vt-pile-serree">
          <p><b className="vt-montant">{fmt(total.consommes)}</b> <span className="vt-meta">sur {fmt(total.quotaTotal)}, soit {Math.round(part * 100)} %</span></p>
          <Progression libelle="SMS consommés ce mois-ci" valeur={total.consommes} max={total.quotaTotal} />
          {part >= SEUIL_SMS && (
            <Message ton="attente">
              Quota bientôt épuisé. Prévoyez une recharge pour ne pas interrompre les rappels.
            </Message>
          )}
        </div>
      )}
    </Carte>
  );
}

function Vedettes() {
  const { vedettes, chargement, erreur, recharger } = useVedettes();
  const { tranche, setPage, ...pagination } = usePagination(vedettes, 10);
  const [enCours, setEnCours] = useState<string | null>(null);

  async function basculer(vedette: Vedette, actif: boolean) {
    setEnCours(vedette.id);
    const { erreur: echec } = await basculerVedette(vedette.id, actif);
    if (echec) notifier(echec, "erreur");
    else notifier(actif ? `${vedette.nom} est en vedette.` : `${vedette.nom} n’est plus en vedette.`);
    recharger();
    setEnCours(null);
  }

  return (
    <Carte titre="Médecins en vedette" description="Mis en avant sur l’accueil public. Seuls les médecins validés figurent ici." corps={false}>
      {erreur && vedettes.length === 0 ? (
        <EtatErreur titre="Les médecins n’ont pas pu être lus" reessayer={recharger} />
      ) : chargement ? (
        [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente largeur="50%" /></div>)
      ) : vedettes.length === 0 ? (
        <EtatVide icone={Star} titre="Aucun médecin validé pour l’instant" />
      ) : tranche.map((v) => (
        <div key={v.id} className="vt-ligne">
          <div className="vt-ligne-texte">
            <p className="vt-fort">{v.nom}</p>
            {v.detail && <p className="vt-meta">{v.detail}</p>}
          </div>
          <Interrupteur libelle={`Mettre en vedette ${v.nom}`} actif={v.actif} disabled={enCours === v.id} onChange={(actif) => basculer(v, actif)} />
        </div>
      ))}
      <PiedPagination {...pagination} onPage={setPage} libelle="médecins" />
    </Carte>
  );
}
