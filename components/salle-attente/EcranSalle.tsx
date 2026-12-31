"use client";

import { useState, type ReactNode } from "react";
import AnnulerRdv from "@/components/assistant/AnnulerRdv";
import Cloturer, { rappelCloture, RappelsCloture } from "@/components/salle-attente/Cloturer";
import Coupure from "@/components/salle-attente/Coupure";
import FileMedecin from "@/components/salle-attente/FileMedecin";
import { ModifierArrivee, SansRendezVous, SansReponse } from "@/components/salle-attente/Fenetres";
import { useGestesSalle } from "@/components/salle-attente/gestes";
import { Decaler, DeclarerAbsent, Transferer } from "@/components/salle-attente/Organiser";
import StatutsDuJour from "@/components/salle-attente/StatutsDuJour";
import BandeauTv, { tvEnMarche } from "@/components/salle-attente/tv/BandeauTv";
import FenetreTv from "@/components/salle-attente/tv/FenetreTv";
import { Attente, Bouton, Carte, EnTetePage, EtatErreur, EtatVide } from "@/components/vitalis/base";
import { Armchair, ListChecks, Monitor, UserPlus } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { capitaliser, formatDateLongue } from "@/lib/dates";
import { relireJournee, useJournee, useMaintenant } from "@/lib/salle-attente/donnees";
import {
  duree, etatsMedecins, heureDe, medecinOrigine, minutesDepuis, nomComplet, type EtatMedecin, type MedecinSalle, type PatientSalle,
} from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";
import { medecinsSurTv } from "@/lib/salle-attente/tv/etat";
import { useTv } from "@/lib/salle-attente/tv/lien";

/** La page ouverte se relit toutes les 10 secondes ; le compteur du menu, chaque minute. */
const RYTHME = 10_000;

type Ouverte = { genre: "ajout" } | { genre: "tv" } | { genre: "cloture"; passes: boolean } | { genre: "absent"; medecin: MedecinSalle }
  | { genre: "arrivee" | "sansReponse" | "annuler" | "transferer" | "decaler"; patient: PatientSalle };

/** L'écran du jour, commun à l'assistante et au médecin. */
export default function EcranSalle({ parLePraticien = false, actions, vide }: {
  parLePraticien?: boolean;
  /** Boutons ajoutés à l'en-tête. */
  actions?: ReactNode;
  /** Ce qu'il faut faire quand aucune salle n'est active. */
  vide: ReactNode;
}) {
  const lu = useJournee(RYTHME);
  const { journee, chargement } = lu;
  const maintenant = useMaintenant(lu.decalage);
  const tv = useTv();
  const surTv = (medecin: string) => tvEnMarche(tv) && !!journee && medecinsSurTv(journee, tv.salle!).some((m) => m.id === medecin);
  const gestes = useGestesSalle(journee, surTv);
  const [choisi, setChoisi] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState<Ouverte | null>(null);
  const fermer = () => setOuverte(null);

  const etats = journee ? etatsMedecins(journee) : [];
  const seul = etats.length === 1 ? etats[0] : etats.find((e) => e.medecin.id === choisi);
  const visibles = seul ? [seul] : etats;
  const medecins = visibles.map((e) => e.medecin);
  const ajoutables = etats.map((e) => e.medecin).filter((m) => m.droits.ajouter);

  const enTete = (
    <EnTetePage
      titre={T.titre}
      description={journee && <>{capitaliser(formatDateLongue(journee.date))}, <b className="vt-num">{heureDe(maintenant)}</b></>}
    >
      {journee?.salles.some((x) => medecinsSurTv(journee, x.id).length > 0) && (
        <Bouton icone={Monitor} className="vt-salle-tv" onClick={() => setOuverte({ genre: "tv" })}>
          {tvEnMarche(tv) ? T.tv.enMarche : T.tv.afficher}
        </Bouton>
      )}
      {journee?.fin && journee.medecins.some((m) => m.droits.statuts) && !rappelCloture(journee, maintenant) && (
        <Bouton icone={ListChecks} onClick={() => setOuverte({ genre: "cloture", passes: false })}>{T.cloture.bouton}</Bouton>
      )}
      {ajoutables.length > 0 && (
        <Bouton niveau="principal" icone={UserPlus} onClick={() => setOuverte({ genre: "ajout" })}>{T.sansRdv}</Bouton>
      )}
      {actions}
    </EnTetePage>
  );
  if (!journee) {
    return (
      <>
        {enTete}
        <Carte corps={false}>
          {chargement
            ? [0, 1, 2].map((i) => <div key={i} className="vt-ligne"><Attente hauteur={72} /></div>)
            : <EtatErreur titre="La salle d’attente n’a pas pu être chargée" reessayer={() => void relireJournee()} />}
        </Carte>
      </>
    );
  }
  if (etats.length === 0) {
    return <>{enTete}<Carte corps={false}><EtatVide icone={Armchair} titre="Aucune salle d’attente ouverte">{vide}</EtatVide></Carte></>;
  }

  const coupe = lu.coupeDepuis !== null;
  const origineDe = (p: PatientSalle) => medecinOrigine(p, journee.medecins);
  // Décaler, ou transférer un patient pas encore arrivé : les créneaux doivent être à jour.
  const transferer = (patient: PatientSalle) => {
    if (coupe && patient.statut !== "present") notifier(T.organiser.transfererCoupe, "erreur");
    else setOuverte({ genre: "transferer", patient });
  };
  const decaler = (patient: PatientSalle) => {
    if (coupe) notifier(T.organiser.decalerCoupe, "erreur");
    else setOuverte({ genre: "decaler", patient });
  };
  const idsVisibles = new Set(medecins.map((m) => m.id));
  return (
    <>
      {enTete}
      <Coupure {...lu} jour={journee.date} conflits={[...journee.rdvs, ...journee.fin?.veille ?? []].filter((p) => p.conflit && etats.some((e) => e.medecin.id === p.medecin_id && e.medecin.droits.statuts))} />

      <RappelsCloture journee={journee} maintenant={maintenant} ouvrir={(passes) => setOuverte({ genre: "cloture", passes })} />

      <BandeauTv tv={tv} ouvrir={() => setOuverte({ genre: "tv" })} />

      {etats.length > 1 && (
        <div className="vt-salle-choix" role="group" aria-label="Médecin affiché">
          <Onglet
            nom={T.tous} actif={!seul} nombre={etats.reduce((n, e) => n + e.enAttente, 0)} onClick={() => setChoisi(null)}
            detail={`${etats.filter((e) => e.consultation).length} en consultation`}
          />
          {etats.map((e) => (
            <Onglet
              key={e.medecin.id} nom={e.medecin.nom} actif={seul === e} nombre={e.enAttente} detail={resume(e, maintenant)}
              onClick={() => setChoisi(e.medecin.id)}
            />
          ))}
        </div>
      )}

      <div className={seul ? "vt-pile" : "vt-salle-colonnes"}>
        {visibles.map((e) => (
          <FileMedecin
            key={e.medecin.id} etat={e} maintenant={maintenant} gestes={gestes} detail={!!seul}
            tv={surTv(e.medecin.id) ? { annonces: tv.presence?.son === "actif" ? tv.presence.annonces : [] } : undefined}
            onDetail={seul ? undefined : () => setChoisi(e.medecin.id)} origineDe={origineDe}
            attendus={journee.rdvs.filter((p) => p.medecin_id === e.medecin.id && (p.statut === "confirme" || p.statut === "en_attente")).length}
            ouvrir={{
              arrivee: (patient) => setOuverte({ genre: "arrivee", patient }),
              sansReponse: (patient) => setOuverte({ genre: "sansReponse", patient }),
              transferer, absent: (medecin) => setOuverte({ genre: "absent", medecin }),
            }}
          />
        ))}
      </div>

      <StatutsDuJour
        patients={journee.rdvs.filter((p) => idsVisibles.has(p.medecin_id))} medecins={medecins} maintenant={maintenant} gestes={gestes}
        retardDe={(id) => etats.find((e) => e.medecin.id === id)?.seuils.retard_min ?? 15}
        onAnnuler={(patient) => setOuverte({ genre: "annuler", patient })} onTransferer={transferer} onDecaler={decaler} origineDe={origineDe}
        reportes={(journee.reportes ?? []).filter((p) => idsVisibles.has(p.medecin_id))}
      />

      {ouverte?.genre === "cloture" && (
        <Cloturer journee={journee} passes={ouverte.passes} coupe={coupe} maintenant={maintenant} gestes={gestes} onFermer={fermer} />
      )}
      {ouverte?.genre === "tv" && <FenetreTv journee={journee} tv={tv} onFermer={fermer} />}
      {ouverte?.genre === "ajout" && (
        <SansRendezVous coupe={coupe} medecins={ajoutables} depart={ajoutables.find((m) => m.id === seul?.medecin.id)?.id} onFermer={fermer} />
      )}
      {ouverte?.genre === "arrivee" && (
        <ModifierArrivee patient={ouverte.patient} maintenant={maintenant} gestes={gestes} onFermer={fermer} />
      )}
      {ouverte?.genre === "sansReponse" && <SansReponse patient={ouverte.patient} gestes={gestes} onFermer={fermer} />}
      {ouverte?.genre === "transferer" && (
        <Transferer patient={ouverte.patient} journee={journee} coupe={coupe} maintenant={maintenant} gestes={gestes} onFermer={fermer} />
      )}
      {ouverte?.genre === "decaler" && (
        <Decaler patient={ouverte.patient} journee={journee} maintenant={maintenant} gestes={gestes} onFermer={fermer} />
      )}
      {ouverte?.genre === "absent" && (
        <DeclarerAbsent medecin={ouverte.medecin} journee={journee} coupe={coupe} maintenant={maintenant} gestes={gestes} onFermer={fermer} />
      )}
      {ouverte?.genre === "annuler" && (
        <AnnulerRdv
          rdv={{ ...ouverte.patient, beneficiaire: nomComplet(ouverte.patient) }} parLePraticien={parLePraticien}
          annuler={async (_, motif) => ({ erreur: (await gestes.annuler(ouverte.patient, motif)).erreur, annonce: true })}
          apres={() => {}} onFermer={fermer}
        />
      )}
    </>
  );
}

function resume(e: EtatMedecin, maintenant: number): string {
  if (e.medecin.absent) return "Absent";
  if (e.appel) return "Appel en cours";
  if (e.consultation?.entre_a) return `En consultation, ${duree(minutesDepuis(e.consultation.entre_a, maintenant))}`;
  return "Cabinet libre";
}

function Onglet({ nom, detail, nombre, actif, onClick }: {
  nom: string;
  detail: string;
  nombre: number;
  actif: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="vt-salle-onglet" aria-pressed={actif} onClick={onClick}>
      <span className="vt-coupe"><b>{nom}</b><span className="vt-meta">{detail}</span></span>
      <span className="vt-salle-nombre"><b className="vt-num">{nombre}</b><span className="vt-meta">{T.enAttente}</span></span>
    </button>
  );
}
