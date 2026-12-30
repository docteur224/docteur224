"use client";

import Link from "next/link";
import { useState } from "react";
import AnnulerRdv from "@/components/assistant/AnnulerRdv";
import AssistantShell from "@/components/assistant/AssistantShell";
import { AgendaRestreint, BoutonPermis, CarteRdv, useAgendaAssistant, useGeste } from "@/components/assistant/communs";
import { MENU_ASSISTANT } from "@/components/assistant/menu-assistant";
import ProchainsRdv from "@/components/assistant/ProchainsRdv";
import {
  Attente, Avatar, Bouton, Carte, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Message,
} from "@/components/vitalis/base";
import { Calendar, CalendarCheck, ChevronRight, CircleCheck, Clock, Lock, MessageSquare } from "@/components/vitalis/icones";
import { useConversationsMedecin } from "@/lib/conversations";
import { HORIZON_RESERVATION_JOURS, capitaliser, formatDateLongue, versISO } from "@/lib/dates";
import { labelObjet } from "@/lib/messagerie-objets";
import { ilYA } from "@/lib/notifications";
import { confirmerRdvMedecin, useContextePro, type RdvAgenda } from "@/lib/pro";
import { estConfirmable } from "@/lib/statuts-rdv";

/*
 * Tableau de bord assistant(e) : quatre chiffres, les demandes à confirmer, les
 * messages non lus, les prochains rendez-vous et les raccourcis.
 *
 * Tout est réel, et rien ne dépasse les permissions accordées : la RLS filtre
 * les rendez-vous, `conversations_medecin()` les messages.
 */

const RACCOURCIS = ["rendez-vous", "patients", "creneaux", "messages"].map(
  (page) => MENU_ASSISTANT.find((l) => l.href === `/espace-assistant/${page}`)!
);
/** Au-delà, un bouton déplie la suite. */
const DEMANDES_VISIBLES = 5;
const MESSAGES_VISIBLES = 4;

/** Lundi et dimanche de la semaine en cours. */
function semaineEnCours(): [string, string] {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const lundi = versISO(d);
  d.setDate(d.getDate() + 6);
  return [lundi, versISO(d)];
}

export default function TableauDeBordAssistant() {
  const { medecin, permissions, utilisateur, role } = useContextePro();
  // Une semaine en arrière pour les chiffres, tout l'horizon de réservation en
  // avant : une demande prise pour dans trois mois se confirme aussi.
  const { rdvs, recharger, chargement, erreur } = useAgendaAssistant(HORIZON_RESERVATION_JOURS, 7);
  const [essai, setEssai] = useState(0);
  const messagerie = useConversationsMedecin(essai);
  const [aRefuser, setARefuser] = useState<RdvAgenda | null>(null);
  const [toutes, setToutes] = useState(false);
  const { enCours, faire } = useGeste(recharger);

  const aujourdhui = versISO(new Date());
  const [lundi, dimanche] = semaineEnCours();
  const rdvJour = rdvs.filter((r) => r.date === aujourdhui && r.statut !== "annule");
  const confirmesSemaine = rdvs.filter(
    (r) => r.date >= lundi && r.date <= dimanche && ["confirme", "present", "appele", "en_consultation", "honore"].includes(r.statut)
  );
  // Encore confirmables : en attente, et l'heure n'est pas passée.
  const demandes = rdvs.filter((r) => estConfirmable(r));
  const nonLus = messagerie.conversations.filter((c) => c.nonLus > 0);

  const nomMedecin = medecin ? `${medecin.civilite} ${medecin.prenom.charAt(0)}. ${medecin.nom}` : "votre médecin";
  const sansMessagerie = role !== null && !permissions.messagerie;
  const chiffreRdv = {
    chargement,
    precision: erreur ? "Lecture impossible" : role !== null && !permissions.voirAgenda ? "Vos réservations seulement" : undefined,
  };

  return (
    <AssistantShell>
      <EnTetePage
        titre={utilisateur?.prenom ? `Bonjour ${utilisateur.prenom}` : "Tableau de bord"}
        description={`Espace assistant(e) · vous assistez ${nomMedecin}`}
      />
      <Message>
        Vous gérez les rendez-vous, les créneaux et la communication selon les permissions accordées par le médecin. Les
        dossiers médicaux et les revenus ne vous sont pas visibles.
      </Message>
      <AgendaRestreint />

      <Indicateurs>
        <Indicateur libelle="RDV aujourd’hui" icone={Calendar} valeur={erreur ? null : rdvJour.length} {...chiffreRdv} />
        <Indicateur libelle="À confirmer" icone={Clock} valeur={erreur ? null : demandes.length} {...chiffreRdv} />
        <Indicateur
          libelle="Messages non lus" icone={MessageSquare} chargement={messagerie.chargement}
          valeur={messagerie.erreur || sansMessagerie ? null : nonLus.reduce((somme, c) => somme + c.nonLus, 0)}
          precision={sansMessagerie ? "Messagerie non accordée" : messagerie.erreur ? "Lecture impossible" : undefined}
        />
        <Indicateur
          libelle="Confirmés cette semaine" icone={CalendarCheck}
          valeur={erreur ? null : confirmesSemaine.length} {...chiffreRdv}
        />
      </Indicateurs>

      <div className="vt-duo">
        <Carte titre="Demandes à confirmer" corps={false}>
          {chargement ? (
            [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={56} /></div>)
          ) : erreur ? (
            <EtatErreur titre="Les demandes n’ont pas pu être chargées" reessayer={recharger} />
          ) : demandes.length === 0 ? (
            <EtatVide icone={CircleCheck} titre="Aucune demande en attente" />
          ) : (
            <div className="vt-rdvs">
              <ul>
                {demandes.slice(0, toutes ? undefined : DEMANDES_VISIBLES).map((r) => (
                  <CarteRdv
                    key={r.id} heure={r.heure} nom={r.beneficiaire}
                    detail={[capitaliser(formatDateLongue(r.date)), r.motif].filter(Boolean).join(" · ")}
                    actions={
                      <>
                        <BoutonPermis
                          permission="confirmerAnnuler" niveau="principal" enCours={enCours === r.id}
                          onClick={() => faire(r.id, () => confirmerRdvMedecin(r.id), () => "Rendez-vous confirmé.")}
                        >
                          Confirmer
                        </BoutonPermis>
                        <BoutonPermis permission="confirmerAnnuler" className="vt-texte-danger" onClick={() => setARefuser(r)}>
                          Refuser
                        </BoutonPermis>
                      </>
                    }
                  />
                ))}
                {!toutes && demandes.length > DEMANDES_VISIBLES && (
                  <li>
                    <Bouton onClick={() => setToutes(true)}>
                      Afficher les {demandes.length - DEMANDES_VISIBLES} autres demandes
                    </Bouton>
                  </li>
                )}
              </ul>
            </div>
          )}
        </Carte>

        <Carte titre="Messages à traiter" corps={false}>
          {messagerie.chargement ? (
            [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={36} /></div>)
          ) : sansMessagerie ? (
            <EtatVide icone={Lock} titre="La messagerie ne vous est pas ouverte">
              Le médecin peut vous accorder la permission « Messagerie patients ».
            </EtatVide>
          ) : messagerie.erreur ? (
            <EtatErreur titre="Les messages n’ont pas pu être chargés" reessayer={() => setEssai((n) => n + 1)} />
          ) : (
            <>
              {nonLus.length === 0 && <EtatVide icone={CircleCheck} titre="Aucun message non lu" />}
              {nonLus.slice(0, MESSAGES_VISIBLES).map((c) => (
                <Link key={c.patientId} href="/espace-assistant/messages" className="vt-ligne vt-ligne-lien">
                  <Avatar nom={c.patient} />
                  <span className="vt-ligne-texte">
                    <span className="vt-fort vt-bloc">{c.patient}</span>
                    <span className="vt-meta vt-une-ligne">{labelObjet(c.objet) || c.dernierMessage}</span>
                    <time dateTime={c.dernierLe} className="vt-meta vt-bloc">{ilYA(c.dernierLe)}</time>
                  </span>
                  <span className="vt-compteur">{c.nonLus}<span className="vt-cache"> non lu{c.nonLus > 1 ? "s" : ""}</span></span>
                </Link>
              ))}
              <Link href="/espace-assistant/messages" className="vt-ligne vt-ligne-lien">
                <span className="vt-ligne-texte vt-fort">
                  {nonLus.length > MESSAGES_VISIBLES
                    ? `Voir les ${nonLus.length - MESSAGES_VISIBLES} autres dans la messagerie`
                    : "Ouvrir la messagerie"}
                </span>
                <ChevronRight taille={16} />
              </Link>
            </>
          )}
        </Carte>
      </div>

      <div className="vt-duo">
        <ProchainsRdv rdvs={rdvs} chargement={chargement} erreur={erreur} recharger={recharger} />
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

      {aRefuser && <AnnulerRdv refus rdv={aRefuser} onFermer={() => setARefuser(null)} apres={recharger} />}
    </AssistantShell>
  );
}
