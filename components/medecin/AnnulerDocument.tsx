"use client";

import { useState } from "react";
import { lisible } from "@/components/assistant/communs";
import { useSaisieEnCours } from "@/components/medecin/fiche/contexte";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Valeur } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { useVerrou } from "@/components/vitalis/verrou";
import { annulerDocument, jourDe, libelleType, MOTIFS_ANNULATION_DOCUMENT, type DocumentPatient } from "@/lib/documents";

/**
 * Annulation d'une pièce remise. Elle n'est pas supprimée : le patient l'a
 * peut-être déjà présentée en pharmacie, et il faut pouvoir dire ce qui avait
 * été prescrit. Elle reste donc, barrée, avec son motif, EXIGÉ : c'est la
 * première question qu'on posera.
 */
export default function AnnulerDocument({ document: doc, onFermer, onAnnule }: {
  document: DocumentPatient;
  onFermer: () => void;
  onAnnule: () => void;
}) {
  const verrou = useVerrou();
  const [motif, setMotif] = useState("");
  const [autre, setAutre] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const retenu = motif === "Autre" ? autre.trim() : motif;
  const modifiee = motif === "Autre" && !!autre.trim();
  useSaisieEnCours(modifiee);

  async function confirmer() {
    if (!retenu) return;
    setErreur(null);
    setEnCours(true);
    const res = await annulerDocument(doc.id, retenu).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    onAnnule();
  }

  return (
    <Fenetre
      titre="Annuler ce document ?" sousTitre={`${libelleType(doc.type)} · émis le ${jourDe(doc.creeLe)}`}
      modifiee={modifiee} bloquee={enCours} onFermer={onFermer} onEnvoyer={() => verrou(confirmer)}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Retour</BoutonFermer>
          <Bouton type="submit" niveau="destructif" enCours={enCours} disabled={!retenu}>Annuler le document</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>
          Le document restera visible dans l’historique, barré, avec la mention « Annulée ». Le patient est prévenu : il saura que
          la pièce qu’il a en main n’est plus valable.
        </p>
        <div className="vt-pile-serree" role="group" aria-label="Motif">
          <p className="vt-legende">Motif</p>
          <div className="vt-rangee">
            {MOTIFS_ANNULATION_DOCUMENT.map((m) => <Valeur key={m} actif={motif === m} onClick={() => setMotif(m)}>{m}</Valeur>)}
          </div>
        </div>
        {motif === "Autre" && (
          <Champ
            libelle="Précisez le motif" required autoFocus maxLength={300} placeholder="En quelques mots" value={autre}
            onChange={(e) => setAutre(e.target.value)}
          />
        )}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
