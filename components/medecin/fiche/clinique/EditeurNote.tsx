"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { Liste, ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { useVerrou } from "@/components/vitalis/verrou";
import { formatDateCourte } from "@/lib/dates";
import { derniere, enregistrerNote, type Beneficiaire, type NoteConsultation } from "@/lib/dossier-clinique";
import type { RdvDossier } from "@/lib/pro";
import { useSaisieEnCours } from "../contexte";

/*
 * Rédaction d'une note de consultation, ou d'une nouvelle version.
 *
 * Le modèle suit le raisonnement clinique — Motif, Examen, Diagnostic,
 * Conduite à tenir — sans en imposer aucun : une note de suivi peut tenir en
 * une conduite à tenir. Modifier ne réécrit rien : la base crée la version
 * suivante et garde les précédentes (migration 0064).
 */

const LIMITE = 5000;

const CHAMPS = [
  { cle: "motif", libelle: "Motif", aide: "Pourquoi le patient consulte", lignes: 2 },
  { cle: "examen", libelle: "Examen", aide: "Interrogatoire, examen clinique, constantes relevées", lignes: 4 },
  { cle: "diagnostic", libelle: "Diagnostic", aide: "Hypothèse ou diagnostic retenu", lignes: 2 },
  { cle: "conduite", libelle: "Conduite à tenir", aide: "Traitement, examens demandés, prochain contrôle", lignes: 4 },
] as const;

export default function EditeurNote({
  beneficiaire, nomPatient, note, rdvInitial, consultations, rattachement, onFermer, onEnregistre,
}: {
  beneficiaire: Beneficiaire;
  nomPatient: string;
  /** Fournie = nouvelle version de cette note. */
  note?: NoteConsultation;
  /** Consultation à laquelle rattacher d'office une nouvelle note. */
  rdvInitial?: string | null;
  /** Consultations passées du patient, proposées au rattachement. */
  consultations: RdvDossier[];
  /** Nomme un rendez-vous rattaché qui n'est pas parmi elles : annulé, manqué, non lu. */
  rattachement: (rdvId: string | null) => string | null;
  onFermer: () => void;
  onEnregistre: (message: string) => void;
}) {
  const depart = note ? derniere(note) : null;
  const rdvDepart = note?.rendezVousId ?? rdvInitial ?? "";
  const [champs, setChamps] = useState({
    motif: depart?.motif ?? "",
    examen: depart?.examen ?? "",
    diagnostic: depart?.diagnostic ?? "",
    conduite: depart?.conduite ?? "",
  });
  const [rdv, setRdv] = useState(rdvDepart);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const verrou = useVerrou();

  const remplie = Object.values(champs).some((v) => v.trim() !== "");
  const modifiee = rdv !== rdvDepart || CHAMPS.some(({ cle }) => champs[cle] !== (depart?.[cle] ?? ""));
  const envoyable = remplie && (!note || modifiee);
  useSaisieEnCours(modifiee);

  async function enregistrer() {
    if (!envoyable) return;
    setEnCours(true);
    setErreur(null);
    const res = await enregistrerNote(beneficiaire, { ...champs, rendezVousId: rdv || null }, note?.id)
      .catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    onEnregistre(
      note
        ? `Version ${note.versionCourante + 1} enregistrée. La précédente reste consultable.`
        : "Note de consultation enregistrée."
    );
  }

  return (
    <Fenetre
      titre={note ? "Modifier la note" : "Nouvelle note de consultation"} sousTitre={`${nomPatient} · visible par vous seul`}
      format="large" modifiee={modifiee} bloquee={enCours} onFermer={onFermer} onEnvoyer={() => verrou(enregistrer)}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Annuler</BoutonFermer>
          <Bouton type="submit" niveau="principal" enCours={enCours} disabled={!envoyable}>
            {note ? `Enregistrer la version ${note.versionCourante + 1}` : "Enregistrer la note"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Liste libelle="Consultation" value={rdv} onChange={(e) => setRdv(e.target.value)}>
          <option value="">Sans rendez-vous (note libre)</option>
          {rdvDepart && !consultations.some((r) => r.id === rdvDepart) && <option value={rdvDepart}>{rattachement(rdvDepart)}</option>}
          {consultations.map((r) => (
            <option key={r.id} value={r.id}>
              {formatDateCourte(r.date)} à {r.heure}{r.motif ? ` · ${r.motif}` : ""}
            </option>
          ))}
        </Liste>
        {CHAMPS.map((c) => (
          <ZoneTexte
            key={c.cle} libelle={c.libelle} rows={c.lignes} maxLength={LIMITE} value={champs[c.cle]}
            aide={champs[c.cle].length > LIMITE * 0.8 ? `${champs[c.cle].length} / ${LIMITE} caractères` : c.aide}
            onChange={(e) => setChamps((s) => ({ ...s, [c.cle]: e.target.value }))}
          />
        ))}
        <p className="vt-meta">
          Cette note n’est visible ni par le patient, ni par votre assistant(e), ni par un confrère.
          {note && " Modifier crée une nouvelle version ; les précédentes restent consultables."}
        </p>
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
