"use client";

import { useState } from "react";
import { lisible } from "@/components/patient/communs";
import { Attente, Bouton, EtatErreur, Message } from "@/components/vitalis/base";
import { Liste } from "@/components/vitalis/champs";
import { BoutonFermer, Confirmation, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import {
  partagerDocument, retirerPartage, titreDocument, type DocumentPatient, type PartageDocument, type useMesMedecins,
} from "@/lib/documents";

/**
 * Qui peut voir un document, et à qui l'ouvrir. C'est une décision du patient
 * seul (policy `ins_partages`) : ni l'auteur, ni un confrère déjà destinataire
 * ne peuvent rediffuser une pièce du dossier.
 */
export default function PartagerDocument({ document: doc, lecture, onFermer, apres }: {
  document: DocumentPatient;
  lecture: ReturnType<typeof useMesMedecins>;
  onFermer: () => void;
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [choix, setChoix] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [aRetirer, setARetirer] = useState<PartageDocument | null>(null);

  // Ni le médecin concerné, ni ceux qui ont déjà l'accès.
  const dejaVus = new Set([doc.medecinId, ...doc.partages.map((p) => p.medecinId)]);
  const candidats = lecture.medecins.filter((m) => !dejaVus.has(m.id));

  async function partager() {
    if (!choix) return;
    setEnCours(true);
    setErreur("");
    const res = await partagerDocument(doc.id, choix).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier(`Document partagé avec ${candidats.find((m) => m.id === choix)?.nom ?? "ce médecin"}.`);
    setChoix("");
    apres();
  }

  return (
    <Fenetre
      titre="Partager un document" sousTitre={titreDocument(doc)} onFermer={onFermer} bloquee={enCours}
      pied={<BoutonFermer disabled={enCours}>Fermer</BoutonFermer>}
    >
      <div className="vt-pile">
        <section>
          <h3 className="vt-fort">Qui peut voir ce document</h3>
          <ul>
            {doc.medecinId && (
              <li className="vt-reglage">
                <div>
                  <p className="vt-fort">{doc.medecinNom}</p>
                  <p className="vt-meta">{doc.origine === "medecin" ? "Auteur du document" : "Destinataire"}</p>
                </div>
              </li>
            )}
            {doc.partages.map((p) => (
              <li key={p.medecinId} className="vt-reglage">
                <div><p className="vt-fort">{p.medecinNom}</p></div>
                <Bouton className="vt-texte-danger" aria-label={`Retirer l’accès de ${p.medecinNom}`} onClick={() => setARetirer(p)}>
                  Retirer l’accès
                </Bouton>
              </li>
            ))}
          </ul>
          {!doc.medecinId && doc.partages.length === 0 && <p className="vt-meta">Vous seul pour l’instant.</p>}
        </section>

        <section className="vt-pile">
          {lecture.medecins.length === 0 && lecture.chargement ? <Attente hauteur={48} />
            : lecture.medecins.length === 0 && lecture.erreur ? (
              <EtatErreur titre="La liste de vos médecins n’a pas pu être chargée" reessayer={lecture.recharger} />
            ) : candidats.length === 0 ? (
              <p className="vt-meta">Aucun autre médecin à qui donner accès : seuls ceux que vous avez déjà consultés sont proposés.</p>
            ) : (
              <>
                <Liste libelle="Donner accès à un autre médecin" value={choix} onChange={(e) => setChoix(e.target.value)}>
                  <option value="">Choisir un médecin…</option>
                  {candidats.map((m) => (
                    <option key={m.id} value={m.id}>{[m.nom, m.specialite].filter(Boolean).join(", ")}</option>
                  ))}
                </Liste>
                <div className="vt-rangee">
                  <Bouton niveau="principal" disabled={!choix} enCours={enCours} onClick={() => verrou(partager)}>Partager</Bouton>
                </div>
              </>
            )}
          {erreur && <Message ton="danger" annonce>{erreur}</Message>}
        </section>
      </div>
      {aRetirer && (
        <Confirmation
          destructif titre={`Retirer l’accès de ${aRetirer.medecinNom} ?`} action="Retirer l’accès" onFermer={() => setARetirer(null)}
          onConfirmer={async () => {
            const res = await retirerPartage(doc.id, aRetirer.medecinId);
            if (res.erreur) return lisible(res.erreur);
            notifier(`Accès retiré à ${aRetirer.medecinNom}.`);
            apres();
          }}
        >
          Ce médecin ne pourra plus ouvrir ce document. Vous pourrez lui redonner accès plus tard.
        </Confirmation>
      )}
    </Fenetre>
  );
}
