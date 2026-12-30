"use client";

import { useState } from "react";
import { StatutRdv } from "@/components/assistant/communs";
import { Attente, Bouton, Carte, EtatErreur, EtatVide } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { Calendar, Clock, FileText, HeartPulse, ScrollText, type Icone } from "@/components/vitalis/icones";
import { useChronologie, type Beneficiaire, type Evenement, type TypeEvenement } from "@/lib/dossier-clinique";
import { titreDocument } from "@/lib/documents";
import { LIBELLES_CONTEXTE, nombreFr, type ContexteGlycemie } from "@/lib/normes-constantes";
import { dateHeure } from "./commun";

/*
 * Chronologie : tout ce qui s'est passé pour ce patient avec vous, du plus
 * récent au plus ancien — rendez-vous, documents, notes, constantes — en une
 * requête (chronologie_patient, migration 0064), filtrable par type.
 */

const FILTRES: { cle: TypeEvenement | "tout"; libelle: string }[] = [
  { cle: "tout", libelle: "Tout" },
  { cle: "rdv", libelle: "Rendez-vous" },
  { cle: "document", libelle: "Documents" },
  { cle: "note", libelle: "Notes" },
  { cle: "constante", libelle: "Constantes" },
];

const APPARENCE: Record<TypeEvenement, [icone: Icone, nom: string]> = {
  rdv: [Calendar, "Rendez-vous"],
  document: [FileText, "Document"],
  note: [ScrollText, "Note"],
  constante: [HeartPulse, "Constantes"],
};

function Contenu({ e }: { e: Evenement }) {
  const x = e.extra;
  if (e.type === "rdv") {
    return (
      <div className="vt-rangee">
        <b className="vt-fort vt-coupe">{e.titre}</b>
        <StatutRdv rdv={{ date: String(x.date), heure: String(x.heure), statut: String(x.statut) }} />
      </div>
    );
  }
  if (e.type === "document") {
    return (
      <>
        <b className={x.annule ? "vt-retire" : "vt-fort"}>{titreDocument({ type: String(x.type), titre: e.titre, creeLe: e.quand })}</b>
        <p className="vt-meta">
          {x.origine === "patient" ? "reçu du patient" : x.mien ? "remis par vous" : "partagé"}
          {Number(x.version) > 1 ? ` · version ${x.version}` : ""}
          {x.annule ? " · annulé" : ""}
        </p>
      </>
    );
  }
  if (e.type === "note") {
    return (
      <>
        <b className="vt-fort">{e.titre}</b>
        <p className="vt-meta">
          {Number(x.version) > 1 ? `Note modifiée (version ${x.version})` : "Note rédigée"}
          {e.detail ? ` · ${e.detail}` : ""}
        </p>
      </>
    );
  }
  const valeurs = [
    x.poids !== null && x.poids !== undefined ? `${nombreFr(Number(x.poids))} kg` : null,
    x.sys ? `TA ${x.sys}/${x.dia} mmHg` : null,
    x.glycemie !== null && x.glycemie !== undefined
      ? `Glycémie ${nombreFr(Number(x.glycemie), 2)} g/L ${LIBELLES_CONTEXTE[x.contexte as ContexteGlycemie] ?? ""}`
      : null,
  ].filter(Boolean);
  return (
    <>
      <b className={x.erronee ? "vt-retire" : "vt-fort"}>{valeurs.join(" · ")}</b>
      {x.erronee ? <p className="vt-meta">Mesure marquée erronée</p> : null}
    </>
  );
}

export default function SectionChronologie({ beneficiaire, revision, onOuvrirNote }: {
  beneficiaire: Beneficiaire;
  revision: number;
  onOuvrirNote: (noteId: string) => void;
}) {
  const [filtre, setFiltre] = useState<TypeEvenement | "tout">("tout");
  const [pages, setPages] = useState(1);
  const [relances, setRelances] = useState(0);
  const { evenements, total, chargement, enCours, erreur } = useChronologie(
    beneficiaire, filtre === "tout" ? null : [filtre], pages, revision + relances
  );
  const restants = total - evenements.length;

  return (
    <Carte titre={chargement || erreur ? "Chronologie" : `Chronologie (${total})`}>
      <div className="vt-pile">
        <div>
          <Segments
            libelle="Type d’événement" options={FILTRES} valeur={filtre}
            onChange={(f) => {
              setFiltre(f);
              setPages(1);
            }}
          />
        </div>
        {erreur ? (
          <EtatErreur titre="La chronologie n’a pas pu être lue" reessayer={() => setRelances((r) => r + 1)} />
        ) : chargement ? (
          <Attente hauteur={160} />
        ) : evenements.length === 0 ? (
          <EtatVide icone={Clock} titre="Rien à afficher">Aucun événement de ce type pour ce patient.</EtatVide>
        ) : (
          // La liste reste affichée pendant un « Voir plus » ou un changement de filtre.
          <ol className="vt-chrono" aria-busy={enCours || undefined}>
            {evenements.map((e) => {
              const [Pictogramme, nom] = APPARENCE[e.type];
              const corps = (
                <>
                  <span className="vt-avatar"><Pictogramme taille={16} /></span>
                  <div className="vt-coupe">
                    <p className="vt-meta">{nom} · {dateHeure(e.quand)}</p>
                    <Contenu e={e} />
                  </div>
                </>
              );
              return (
                <li key={`${e.type}-${e.refId}-${e.quand}`}>
                  {e.type === "note"
                    ? <button type="button" onClick={() => onOuvrirNote(e.refId)}>{corps}</button>
                    : <div>{corps}</div>}
                </li>
              );
            })}
          </ol>
        )}
        {!chargement && !erreur && restants > 0 && (
          <div>
            <Bouton enCours={enCours} onClick={() => setPages((p) => p + 1)}>
              Voir plus · {restants} restant{restants > 1 ? "s" : ""}
            </Bouton>
          </div>
        )}
      </div>
    </Carte>
  );
}
