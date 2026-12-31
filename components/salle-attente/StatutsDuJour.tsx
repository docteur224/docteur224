"use client";

import { useState } from "react";
import { BoutonPermis, CarteRdv, StatutRdv } from "@/components/assistant/communs";
import type { Gestes } from "@/components/salle-attente/gestes";
import { Carte, EtatVide, Statut } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Clock, ListChecks } from "@/components/vitalis/icones";
import {
  duree, heurePrevue, listesDuJour, minutesDepuis, nomComplet, type MedecinSalle, type PatientSalle,
} from "@/lib/salle-attente/regles";
import { T } from "@/lib/salle-attente/textes";

type Liste = "qualifier" | "attendus" | "termines";
const VIDE: Record<Liste, string> = {
  qualifier: "Aucun retard à traiter", attendus: "Plus aucun patient attendu aujourd’hui", termines: "Aucun rendez-vous terminé",
};

/** Ceux qui ne sont pas dans une file : pas encore arrivés, en retard, ou déjà passés. */
export default function StatutsDuJour({ patients, medecins, maintenant, retardDe, gestes, onAnnuler }: {
  patients: PatientSalle[];
  medecins: MedecinSalle[];
  maintenant: number;
  retardDe: (medecin: string) => number;
  gestes: Gestes;
  onAnnuler: (p: PatientSalle) => void;
}) {
  const listes = listesDuJour(patients, maintenant, retardDe);
  const [choix, setChoix] = useState<Liste>(() => (listes.qualifier.length ? "qualifier" : "attendus"));
  const medecinDe = (p: PatientSalle) => medecins.find((m) => m.id === p.medecin_id);

  const carte = (p: PatientSalle) => {
    const m = medecinDe(p);
    const droit = !!m?.droits.statuts;
    const detail = [
      p.motif || "Consultation", medecins.length > 1 && m?.nom, p.sans_rendez_vous && "Sans rendez-vous",
      choix === "qualifier" && `Non arrivé, ${duree(minutesDepuis(heurePrevue(p), maintenant))} de retard`,
    ].filter(Boolean).join(" · ");
    return (
      <CarteRdv
        key={p.id} heure={p.heure} nom={nomComplet(p)} detail={detail}
        statut={choix === "attendus" && p.statut === "en_attente"
          ? <Statut ton="attente" icone={Clock}>À confirmer</Statut>
          : <StatutRdv rdv={p} etat={choix === "qualifier" ? "a_qualifier" : p.statut} />}
        actions={choix === "termines" ? p.statut !== "annule" && (
          <BoutonPermis
            permission="confirmerAnnuler" accorde={droit} enCours={gestes.estEnCours("salle_corriger", p)}
            data-infobulle={p.arrive_a ? "Revient dans la file" : "Redevient attendu"} onClick={() => gestes.corriger(p)}
          >
            {T.corriger}
          </BoutonPermis>
        ) : (
          <>
            <BoutonPermis
              permission="confirmerAnnuler" accorde={droit} enCours={gestes.estEnCours("salle_arriver", p)} onClick={() => gestes.arriver(p)}
            >
              {T.present}
            </BoutonPermis>
            {choix === "qualifier" && (
              <BoutonPermis
                permission="confirmerAnnuler" accorde={droit} enCours={gestes.estEnCours("salle_marquer_non_honore", p)}
                onClick={() => gestes.nonHonore(p)}
              >
                {T.nonHonore}
              </BoutonPermis>
            )}
            <BoutonPermis permission="confirmerAnnuler" accorde={droit} className="vt-texte-danger" onClick={() => onAnnuler(p)}>
              {T.annuler}
            </BoutonPermis>
          </>
        )}
      />
    );
  };

  return (
    <Carte
      titre="Statuts du jour" corps={false}
      action={
        <Segments
          libelle="Liste affichée" valeur={choix} onChange={setChoix}
          options={[
            { cle: "qualifier", libelle: "À qualifier", nombre: listes.qualifier.length },
            { cle: "attendus", libelle: "Attendus", nombre: listes.attendus.length },
            { cle: "termines", libelle: "Terminés", nombre: listes.termines.length },
          ]}
        />
      }
    >
      {listes[choix].length === 0
        ? <EtatVide icone={ListChecks} titre={VIDE[choix]} />
        : <div className="vt-rdvs"><ul>{listes[choix].map(carte)}</ul></div>}
    </Carte>
  );
}
