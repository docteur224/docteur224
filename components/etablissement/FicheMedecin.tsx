"use client";

import { useEffect, useState } from "react";
import { Attente, Avatar, Bouton, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { UserX } from "@/components/vitalis/icones";
import { formatNote } from "@/lib/format";
import { chargerDetailMedecin, type DetailMedecin } from "@/lib/etablissement";
import { formaterTelephoneGN, INDICATIF_GN } from "@/lib/telephone";

/*
 * Fiche professionnelle d'un médecin, vue par l'établissement : ce qui figure
 * sur sa fiche publique, jamais ses coordonnées personnelles ni son activité.
 */
export default function FicheMedecin({ medecinId, onFermer, onInviter }: {
  medecinId: string;
  onFermer: () => void;
  /** Absent si le médecin est déjà rattaché. Rend le message d'erreur éventuel. */
  onInviter?: (nom: string) => Promise<string | undefined>;
}) {
  const [reponse, setReponse] = useState<{ essai: number; detail: DetailMedecin | null; erreur: boolean } | null>(null);
  const [essai, setEssai] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const [echec, setEchec] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    chargerDetailMedecin(medecinId).then((r) => {
      if (actif) setReponse({ essai, ...r });
    });
    return () => {
      actif = false;
    };
  }, [medecinId, essai]);

  const chargement = reponse?.essai !== essai;
  const d = chargement ? null : reponse.detail;

  async function inviter() {
    if (!onInviter || !d) return;
    setEchec(null);
    setEnCours(true);
    const erreur = await onInviter(d.nom);
    setEnCours(false);
    if (erreur) setEchec(erreur);
    else onFermer();
  }

  return (
    <Fenetre
      titre={d?.nom ?? "Fiche du médecin"} sousTitre={d ? d.specialite || "Spécialité non renseignée" : undefined}
      onFermer={onFermer} bloquee={enCours}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Fermer</BoutonFermer>
          {onInviter && d && <Bouton niveau="principal" enCours={enCours} onClick={() => void inviter()}>Inviter ce médecin</Bouton>}
        </>
      }
    >
      {chargement ? (
        <div className="vt-pile"><Attente hauteur={72} /><Attente hauteur={160} /></div>
      ) : reponse.erreur ? (
        <EtatErreur titre="La fiche n’a pas pu être chargée" reessayer={() => setEssai((n) => n + 1)} />
      ) : !d ? (
        <EtatVide icone={UserX} titre="Fiche introuvable">Le compte a peut-être été fermé entre-temps.</EtatVide>
      ) : (
        <div className="vt-pile">
          {echec && <Message ton="danger" annonce>{echec}</Message>}
          <span className="vt-portrait"><Avatar nom={d.nom.replace(/^(Dr|Pr) /, "")} photo={d.photoUrl} /></span>
          <dl className="vt-recap">
            <div>
              <dt>Numéro d’ordre</dt>
              <dd>{d.numeroOrdre || <span className="vt-texte-attente">Non renseigné</span>}</dd>
            </div>
            <div><dt>Lieu d’exercice</dt><dd>{d.lieu || "Non renseigné"}</dd></div>
            <div>
              <dt>Expérience</dt>
              <dd>{d.anneesExperience === null ? "Non renseignée" : `${d.anneesExperience} an${d.anneesExperience > 1 ? "s" : ""}`}</dd>
            </div>
            <div><dt>Langues</dt><dd>{d.langues.length ? d.langues.join(", ") : "Non renseignées"}</dd></div>
            <div>
              <dt>Secrétariat</dt>
              <dd>{d.telephoneSecretariat ? `${INDICATIF_GN} ${formaterTelephoneGN(d.telephoneSecretariat)}` : "Non renseigné"}</dd>
            </div>
            <div>
              <dt>Avis</dt>
              <dd>{d.nbAvis > 0 ? `${formatNote(d.note)} · ${d.nbAvis} avis` : "Aucun avis pour l’instant"}</dd>
            </div>
          </dl>
          {d.presentation && (
            <div>
              <p className="vt-legende">Présentation</p>
              <p className="vt-texte-libre">{d.presentation}</p>
            </div>
          )}
          <p className="vt-meta">
            Agenda, patients et rendez-vous restent propres au praticien : l’établissement gère le rattachement, pas son
            exercice.
          </p>
        </div>
      )}
    </Fenetre>
  );
}
