"use client";

import Link from "next/link";
import { useState } from "react";
import AnnulerRdv from "@/components/assistant/AnnulerRdv";
import { AgendaRestreint, BoutonPermis, CarteRdv, useAgendaAssistant, useGeste } from "@/components/assistant/communs";
import ProchainsRdv from "@/components/assistant/ProchainsRdv";
import ATraiter from "@/components/medecin/ATraiter";
import InvitationsRecues from "@/components/medecin/InvitationsRecues";
import MedecinShell from "@/components/medecin/MedecinShell";
import { MENU_MEDECIN } from "@/components/medecin/menu-medecin";
import SignalAbsent from "@/components/medecin/SignalAbsent";
import {
  Attente, BoutonLien, Carte, EnTetePage, EtatErreur, EtatVide, Indicateur, Indicateurs, Message, Statut,
} from "@/components/vitalis/base";
import { Calendar, CalendarCheck, ChevronRight, CircleCheck, Clock, Plus, Star } from "@/components/vitalis/icones";
import { capitaliser, formatDateLongue, versISO } from "@/lib/dates";
import { formatNote } from "@/lib/format";
import { confirmerRdvMedecin, useContextePro, type RdvAgenda } from "@/lib/pro";
import { estConfirmable } from "@/lib/statuts-rdv";
import { formatPourcent, tauxNoShowMois } from "@/lib/suivi-absence";
import { useRdvMensuels, useSignauxAbsence } from "@/lib/suivi-absence-donnees";

/*
 * Tableau de bord du médecin : les invitations qui attendent une réponse,
 * quatre chiffres, les demandes à confirmer, ce qui reste à traiter, les
 * prochains rendez-vous et les raccourcis. Ouvert aussi aux assistant(e)s.
 */

const HORIZON_JOURS = 30;
const RACCOURCIS = ["agenda", "patients", "disponibilites", "messages"].map(
  (page) => MENU_MEDECIN.find((l) => l.href === `/espace-medecin/${page}`)!
);

export default function TableauDeBordMedecin() {
  const { medecin, permissions, role, utilisateur, chargement: contexte } = useContextePro();
  const { creneauxJour, rdvs, recharger, chargement, erreur } = useAgendaAssistant(HORIZON_JOURS, 90);
  const { signaux, erreur: signauxPerdus } = useSignauxAbsence(medecin?.id);
  const mensuel = useRdvMensuels(medecin?.id, 2);
  const [aRefuser, setARefuser] = useState<RdvAgenda | null>(null);
  const { enCours, faire } = useGeste(recharger);

  const aujourdhui = versISO(new Date());
  const duJour = creneauxJour(aujourdhui).filter((c) => c.statut === "reserve").length;
  // En attente, et l'heure n'est pas passée. Au-delà, la demande est « à
  // qualifier », puis clôturée après 72 h (migration 0101).
  const demandes = rdvs.filter((r) => estConfirmable(r));
  // Un seul calcul avec le menu Suivi d'absence : présence = 100 % − absences.
  const noShow = tauxNoShowMois(mensuel.mois.at(-1));
  const nom = medecin ? `${medecin.civilite} ${medecin.nom}` : utilisateur?.nom ? `Dr ${utilisateur.nom}` : "";
  const illisible = erreur ? "Lecture impossible" : undefined;

  return (
    <MedecinShell refondu>
      <EnTetePage
        titre={nom ? `Bonjour, ${nom}` : "Tableau de bord"}
        description={`${capitaliser(formatDateLongue(aujourdhui))}${chargement || erreur ? "" : ` · ${duJour} rendez-vous aujourd’hui`}`}
      >
        <BoutonLien icone={Clock} href="/espace-medecin/disponibilites">Ajouter un créneau</BoutonLien>
        <BoutonLien niveau="principal" icone={Plus} href="/espace-medecin/nouveau-rdv">Nouveau RDV</BoutonLien>
      </EnTetePage>

      <AgendaRestreint />
      <InvitationsRecues />

      <Indicateurs>
        <Indicateur libelle="RDV aujourd’hui" icone={Calendar} chargement={chargement} valeur={erreur ? null : duJour} precision={illisible} />
        <Indicateur libelle="À confirmer" icone={Clock} chargement={chargement} valeur={erreur ? null : demandes.length} precision={illisible} />
        <Indicateur
          libelle="Taux de présence" icone={CalendarCheck} chargement={contexte || mensuel.chargement}
          valeur={mensuel.erreur || noShow === null ? null : formatPourcent(1 - noShow)}
          precision={
            <>
              {mensuel.erreur ? "Lecture impossible" : noShow === null ? "Aucun rendez-vous terminé ce mois-ci" : "Ce mois-ci"}{" · "}
              <Link className="vt-lien" href="/espace-medecin/suivi-absence">Suivi d’absence</Link>
            </>
          }
        />
        <Indicateur
          libelle="Note moyenne" icone={Star} chargement={contexte}
          valeur={medecin?.nbAvis ? formatNote(medecin.note) : null}
          precision={!medecin ? undefined : medecin.nbAvis ? `${medecin.nbAvis} avis` : "Aucun avis pour le moment"}
        />
      </Indicateurs>

      <div className="vt-duo">
        <Carte
          titre="Demandes à confirmer" corps={false}
          action={!chargement && !erreur && demandes.length > 0 && <Statut ton="attente">{demandes.length} en attente</Statut>}
        >
          {signauxPerdus && (
            <div className="vt-carte-corps">
              <Message ton="attente">Le suivi d’absence n’a pas pu être lu : les absences passées ne sont pas signalées ici.</Message>
            </div>
          )}
          {chargement ? (
            [0, 1].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={56} /></div>)
          ) : erreur ? (
            <EtatErreur titre="Les demandes n’ont pas pu être chargées" reessayer={recharger} />
          ) : demandes.length === 0 ? (
            <EtatVide icone={CircleCheck} titre="Toutes les demandes ont été traitées" />
          ) : (
            <div className="vt-rdvs">
              <ul>
                {demandes.map((r) => (
                  <CarteRdv
                    key={r.id} heure={r.heure} nom={r.beneficiaire}
                    detail={`${capitaliser(formatDateLongue(r.date))} · ${r.motif || "Consultation"}`}
                    statut={<SignalAbsent signal={signaux.get(r.cle)} cle={r.cle} nom={r.beneficiaire} />}
                    actions={
                      <>
                        <BoutonPermis
                          permission="confirmerAnnuler" icone={CircleCheck} enCours={enCours === r.id}
                          aria-label={`Confirmer la demande de ${r.beneficiaire}`}
                          onClick={() => faire(r.id, () => confirmerRdvMedecin(r.id), () => "Rendez-vous confirmé.")}
                        >
                          Confirmer
                        </BoutonPermis>
                        <BoutonPermis
                          permission="confirmerAnnuler" className="vt-texte-danger"
                          aria-label={`Refuser la demande de ${r.beneficiaire}`} onClick={() => setARefuser(r)}
                        >
                          Refuser
                        </BoutonPermis>
                      </>
                    }
                  />
                ))}
              </ul>
            </div>
          )}
        </Carte>
        <ATraiter sansMessagerie={role !== null && !permissions.messagerie} />
      </div>

      <div className="vt-duo">
        <ProchainsRdv
          rdvs={rdvs} chargement={chargement} erreur={erreur} recharger={recharger} horizon={HORIZON_JOURS}
          lienFiche={(r) => `/espace-medecin/patients/${encodeURIComponent(r.cle)}?rdv=${r.id}`}
          agenda={{
            href: "/espace-medecin/agenda",
            libelle: "Voir l’agenda",
            detail: chargement || erreur ? undefined
              : `${demandes.length} patient${demandes.length > 1 ? "s" : ""} en attente de rendez-vous`,
          }}
        />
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

      {aRefuser && (
        <AnnulerRdv refus parLePraticien={role !== "assistant"} rdv={aRefuser} onFermer={() => setARefuser(null)} apres={recharger} />
      )}
    </MedecinShell>
  );
}
