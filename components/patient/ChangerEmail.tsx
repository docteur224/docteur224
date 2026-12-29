"use client";

import { useState } from "react";
import { lisible } from "@/components/patient/communs";
import { Bouton, Message } from "@/components/vitalis/base";
import { Champ } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { useVerrou } from "@/components/vitalis/verrou";
import { changerEmail } from "@/lib/patient";

const VALIDE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Demande de changement de l'adresse de connexion. Un lien de confirmation fait
 * foi : l'écran annonce une demande, jamais un changement.
 */
export default function ChangerEmail({ emailActuel, onFermer }: { emailActuel: string; onFermer: () => void }) {
  const verrou = useVerrou();
  const [adresse, setAdresse] = useState("");
  const [tente, setTente] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const [ancien, setAncien] = useState<string | null>(null);

  async function envoyer() {
    if (!VALIDE.test(adresse.trim())) return setTente(true);
    setEnCours(true);
    setErreur("");
    const res = await changerEmail(adresse).catch((e: Error): { erreur?: string; ancien?: string } => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) return setErreur(lisible(res.erreur));
    setAncien(res.ancien ?? "");
  }

  if (ancien !== null) {
    return (
      <Fenetre titre="Confirmez votre nouvelle adresse" onFermer={onFermer} pied={<BoutonFermer>Fermer</BoutonFermer>}>
        <Message ton="info" annonce>
          Un lien de confirmation a été envoyé à <b>{adresse.trim().toLowerCase()}</b>. Votre adresse ne changera qu’une fois ce
          lien ouvert.{ancien && ` Vous pouvez aussi recevoir un message de vérification sur ${ancien}.`}
        </Message>
      </Fenetre>
    );
  }
  return (
    <Fenetre
      titre="Changer d’adresse e-mail" sousTitre={emailActuel ? `Adresse actuelle : ${emailActuel}` : undefined}
      onFermer={onFermer} bloquee={enCours} modifiee={!!adresse} onEnvoyer={() => verrou(envoyer)}
      pied={
        <>
          <BoutonFermer disabled={enCours} />
          <Bouton niveau="principal" type="submit" enCours={enCours}>{enCours ? "Envoi…" : "Envoyer le lien"}</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <Champ
          type="email" libelle="Nouvelle adresse e-mail" required autoComplete="email" placeholder="nouvelle@adresse.com" value={adresse}
          onChange={(e) => setAdresse(e.target.value)} aide="Un lien de confirmation y sera envoyé."
          erreur={tente && !VALIDE.test(adresse.trim()) ? "Saisissez une adresse complète, par exemple nom@exemple.com." : null}
        />
        {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      </div>
    </Fenetre>
  );
}
