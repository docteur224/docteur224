"use client";

import { useState } from "react";
import { Bouton } from "@/components/vitalis/base";
import { Segments } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { Pencil } from "@/components/vitalis/icones";
import type { NoteConsultation } from "@/lib/dossier-clinique";
import { dateHeure } from "./commun";

/**
 * Lecture d'une note et de ses versions. La version en cours s'ouvre ; les
 * précédentes se choisissent au-dessus — c'est ce qui permet de retrouver ce
 * qui était écrit le jour où l'on a décidé.
 */
export default function DetailNote({ note, consultation, onFermer, onModifier }: {
  note: NoteConsultation;
  /** « Consultation du 12/10/2026 à 09:30 » ; `null` pour une note libre. */
  consultation: string | null;
  onFermer: () => void;
  onModifier: () => void;
}) {
  const [choisie, setChoisie] = useState(String(note.versions[0].version));
  const v = note.versions.find((x) => String(x.version) === choisie) ?? note.versions[0];

  const blocs: [string, string | null][] = [
    ["Motif", v.motif],
    ["Examen", v.examen],
    ["Diagnostic", v.diagnostic],
    ["Conduite à tenir", v.conduite],
  ];

  return (
    <Fenetre
      titre={v.motif || "Note de consultation"} sousTitre={consultation ?? "Note libre, sans rendez-vous"} format="large" onFermer={onFermer}
      pied={
        <>
          <BoutonFermer>Fermer</BoutonFermer>
          <Bouton niveau="principal" icone={Pencil} onClick={onModifier}>Modifier (nouvelle version)</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {note.versions.length > 1 && (
          <div>
            <Segments
              libelle="Version affichée" valeur={choisie} onChange={setChoisie}
              options={note.versions.map((x) => ({
                cle: String(x.version), libelle: `v${x.version}${x.version === note.versionCourante ? " · actuelle" : ""}`,
              }))}
            />
          </div>
        )}
        <p className="vt-meta">
          {v.version === note.versionCourante ? "Version en cours" : `Version ${v.version}, remplacée depuis`} · rédigée par vous le{" "}
          {dateHeure(v.creeLe)}
        </p>
        <dl className="vt-fiche">
          {blocs.map(([libelle, texte]) => <div key={libelle}><dt>{libelle}</dt><dd className="vt-texte-libre">{texte || "—"}</dd></div>)}
        </dl>
      </div>
    </Fenetre>
  );
}
