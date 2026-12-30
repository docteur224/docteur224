"use client";

import { useState } from "react";
import { StatutRdv } from "@/components/assistant/communs";
import { Attente, Bouton, Carte, EtatErreur, EtatVide } from "@/components/vitalis/base";
import { Pencil, ScrollText, Stethoscope } from "@/components/vitalis/icones";
import { formatDateCourte } from "@/lib/dates";
import { derniere, type NoteConsultation } from "@/lib/dossier-clinique";
import type { RdvDossier } from "@/lib/pro";

const PAR_PAGE = 5;

/**
 * Consultations passées avec ce praticien, la plus récente en tête : date,
 * motif et diagnostic retenu — tirés de la note quand elle existe, du motif de
 * réservation sinon. Une consultation sans note le dit, avec le geste qui la
 * complète ; si les notes n'ont pas pu être lues, l'écran ne conclut rien.
 */
export default function SectionConsultations({
  consultations, notes, chargement, erreur, recharger, notesNonLues, onOuvrir, onRediger,
}: {
  /** Rendez-vous passés et non annulés, du plus récent au plus ancien. */
  consultations: RdvDossier[];
  notes: NoteConsultation[];
  chargement: boolean;
  /** Les rendez-vous n'ont pas pu être lus. */
  erreur: boolean;
  recharger: () => void;
  notesNonLues: boolean;
  onOuvrir: (note: NoteConsultation) => void;
  onRediger: (rdvId: string) => void;
}) {
  const [toutVoir, setToutVoir] = useState(false);
  const visibles = toutVoir ? consultations : consultations.slice(0, PAR_PAGE);

  return (
    <Carte
      titre={chargement || erreur ? "Historique des consultations" : `Historique des consultations (${consultations.length})`}
      corps={false}
    >
      {chargement ? (
        <div className="vt-carte-corps vt-pile"><Attente hauteur={56} /><Attente hauteur={56} /></div>
      ) : erreur ? (
        <EtatErreur titre="Les consultations n’ont pas pu être lues" reessayer={recharger} />
      ) : consultations.length === 0 ? (
        <EtatVide icone={Stethoscope} titre="Aucune consultation passée avec vous" />
      ) : (
        <ul className="vt-pieces vt-pieces-trait vt-pieces-cote">
          {visibles.map((r) => {
            const note = notes.find((n) => n.rendezVousId === r.id);
            const v = note ? derniere(note) : null;
            return (
              <li key={r.id}>
                <div className="vt-piece-texte">
                  <div className="vt-rangee">
                    <b className="vt-fort vt-num">{formatDateCourte(r.date)} · {r.heure}</b>
                    <StatutRdv rdv={r} />
                  </div>
                  <p><span className="vt-attenue">Motif : </span>{v?.motif || r.motif || "—"}</p>
                  <p className="vt-texte-libre">
                    <span className="vt-attenue">Diagnostic : </span>
                    {notesNonLues ? <span className="vt-texte-danger">note non lue</span>
                      : !note ? <span className="vt-attenue">pas de note pour cette consultation</span>
                        : v?.diagnostic || <span className="vt-attenue">non renseigné dans la note</span>}
                  </p>
                </div>
                {!notesNonLues && (
                  <div className="vt-rangee">
                    {note
                      ? <Bouton icone={ScrollText} onClick={() => onOuvrir(note)}>Voir la note</Bouton>
                      : <Bouton icone={Pencil} onClick={() => onRediger(r.id)}>Rédiger la note</Bouton>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!chargement && !erreur && consultations.length > PAR_PAGE && (
        <div className="vt-carte-corps">
          <Bouton aria-expanded={toutVoir} onClick={() => setToutVoir((x) => !x)}>
            {toutVoir ? "Réduire" : `Tout afficher (${consultations.length})`}
          </Bouton>
        </div>
      )}
    </Carte>
  );
}
