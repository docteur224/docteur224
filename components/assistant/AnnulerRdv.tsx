"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ, Choix } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import { capitaliser, formatDateLongue } from "@/lib/dates";
import { annulerRdvMedecin, type RdvAgenda } from "@/lib/pro";
import { motifsAnnulationRdv } from "@/lib/statuts-rdv";

/**
 * Annuler un rendez-vous, ou refuser une demande : la même écriture, avec un
 * motif que la base exige (migration 0096). Commun aux espaces médecin et
 * assistant(e).
 */
export default function AnnulerRdv({ rdv, refus, parLePraticien = false, annuler: ecrire = annulerRdvMedecin, onFermer, apres }: {
  rdv: Pick<RdvAgenda, "id" | "beneficiaire" | "date" | "heure">;
  /** Autre chemin d'écriture : second médecin d'une assistante, salle d'attente (qui annonce elle-même le résultat). */
  annuler?: (rdvId: string, motif: string) => Promise<{ erreur?: string; annonce?: boolean }>;
  /** Le médecin dit « je suis indisponible », son secrétariat « le praticien ». */
  parLePraticien?: boolean;
  /** La demande n'était pas encore confirmée. */
  refus?: boolean;
  onFermer: () => void;
  /** Rechargement de la liste, une fois l'annulation faite. */
  apres: () => void;
}) {
  const verrou = useVerrou();
  const [motif, setMotif] = useState("");
  const [autre, setAutre] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const retenu = motif === "autre" ? autre.trim() : motif;

  async function annuler() {
    if (!retenu) return;
    setEnCours(true);
    setErreur("");
    const res: { erreur?: string; annonce?: boolean } = await ecrire(rdv.id, retenu).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    if (!res.annonce) notifier(refus ? "Demande refusée." : "Rendez-vous annulé.");
    apres();
    onFermer();
  }

  return (
    <Fenetre
      titre={refus ? `Refuser la demande de ${rdv.beneficiaire} ?` : `Annuler le rendez-vous de ${rdv.beneficiaire} ?`}
      sousTitre={capitaliser(`${formatDateLongue(rdv.date)} à ${rdv.heure}`)}
      onFermer={onFermer} bloquee={enCours} onEnvoyer={() => verrou(annuler)}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Revenir</BoutonFermer>
          <Bouton niveau="destructif" type="submit" disabled={!retenu} enCours={enCours}>
            {enCours ? "Envoi…" : refus ? "Refuser et prévenir le patient" : "Annuler et prévenir le patient"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>
          {parLePraticien && (
            <>
              Dans une semaine, le motif sera la seule chose qui dira si le patient s’était décommandé ou s’il s’agissait
              d’une erreur.{" "}
            </>
          )}
          Le patient est prévenu et le créneau est libéré. Le rendez-vous reste au dossier, marqué annulé, avec ce motif.
        </p>
        <fieldset className="vt-pile-serree">
          <legend className="vt-legende">Motif obligatoire</legend>
          {[...motifsAnnulationRdv(parLePraticien), "autre"].map((m) => (
            <Choix key={m} type="radio" name="motif-annulation-rdv" checked={motif === m} onChange={() => setMotif(m)}>
              {m === "autre" ? "Autre motif" : m}
            </Choix>
          ))}
        </fieldset>
        {motif === "autre" && (
          <Champ libelle="Précisez le motif" required value={autre} onChange={(e) => setAutre(e.target.value)} />
        )}
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
