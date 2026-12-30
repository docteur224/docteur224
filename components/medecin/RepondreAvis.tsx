"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { ZoneTexte } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { notifier } from "@/components/vitalis/notifications";
import { repondreAvis, type AvisMedecin } from "@/lib/avis";

/** Répondre publiquement à un avis. Une réponse vidée disparaît de la fiche. */
export default function RepondreAvis({ avis, onFermer, apres }: { avis: AvisMedecin; onFermer: () => void; apres: () => void }) {
  const verrou = useVerrou();
  const [texte, setTexte] = useState(avis.reponseMedecin);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const retrait = !texte.trim() && !!avis.reponseMedecin;

  async function envoyer() {
    if (!texte.trim() && !retrait) return setErreur("Écrivez votre réponse avant de la publier.");
    setEnCours(true);
    setErreur("");
    const res = await repondreAvis(avis.id, texte).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    notifier(retrait ? "Réponse retirée." : "Réponse publiée.");
    apres();
    onFermer();
  }

  return (
    <Fenetre
      titre={avis.reponseMedecin ? "Modifier ma réponse" : "Répondre à cet avis"} sousTitre={`Avis de ${avis.auteur}, ${avis.note} sur 5`}
      onFermer={onFermer} bloquee={enCours} modifiee={texte !== avis.reponseMedecin} onEnvoyer={() => verrou(envoyer)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau="principal" type="submit" enCours={enCours}>
            {enCours ? "Envoi…" : retrait ? "Retirer ma réponse" : "Publier la réponse"}
          </Bouton>
        </>
      }
    >
      <div className="vt-pile">
        {avis.commentaire && <p className="vt-texte-libre">« {avis.commentaire} »</p>}
        <ZoneTexte
          libelle="Votre réponse publique" rows={5} maxLength={1000} value={texte} onChange={(e) => setTexte(e.target.value)}
          placeholder="Remerciez le patient, apportez une précision…"
          aide="Cette réponse sera visible sur votre fiche. N’y donnez aucune information médicale."
        />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
