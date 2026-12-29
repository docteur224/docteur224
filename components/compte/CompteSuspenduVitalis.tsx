"use client";

import { useState } from "react";
import { Bouton, Carte, EtatVide, Message } from "@/components/vitalis/base";
import { Ban, Clock } from "@/components/vitalis/icones";
import { basculerSuspension } from "@/lib/compte";

/*
 * Compte suspendu, dans un espace passé à VITALIS : remplace tout le contenu.
 *
 * Une PAUSE volontaire se lève ici ; une SANCTION de l'administration, non :
 * la base refuse, l'écran ne le propose donc pas.
 */
export default function CompteSuspenduVitalis({ consequence, parAdmin }: {
  /** Ce que la suspension change pour ce rôle. */
  consequence: string;
  parAdmin: boolean;
}) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function reactiver() {
    setErreur(null);
    setEnCours(true);
    const res = await basculerSuspension(false);
    if (res.erreur) {
      setEnCours(false);
      return setErreur(res.erreur);
    }
    // Rechargement complet : le statut commande tout l'espace, et le cache du
    // profil vit au niveau du module.
    window.location.reload();
  }

  return (
    <>
      <h1 className="vt-cache">Compte suspendu</h1>
      <Carte corps={false}>
        {parAdmin ? (
          <EtatVide
            icone={Ban} titre="Votre compte est suspendu"
            action={
              <p>
                Pour comprendre la décision ou en demander la levée, écrivez à{" "}
                <a className="vt-lien" href="mailto:support@docteur224.com">support@docteur224.com</a> en indiquant l’adresse
                e-mail de votre compte.
              </p>
            }
          >
            {consequence} Cette suspension a été prononcée par l’administration de Docteur 224 : elle ne se lève pas depuis
            cet écran.
          </EtatVide>
        ) : (
          <EtatVide
            icone={Clock} titre="Votre compte est en pause"
            action={<Bouton niveau="principal" enCours={enCours} onClick={() => void reactiver()}>Réactiver mon compte</Bouton>}
          >
            {consequence} Rien n’a été effacé : vos données et votre historique vous attendent.
          </EtatVide>
        )}
      </Carte>
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
    </>
  );
}
