"use client";

import { useState } from "react";
import { Bouton, Carte, Message, Statut } from "@/components/vitalis/base";
import { Confirmation } from "@/components/vitalis/fenetres";
import { Ban, Power } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { appeler, type LectureReglages } from "./communs";

export default function Activation({ reglages, cleIa, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const [demande, setDemande] = useState(false);
  const { actif } = reglages;

  async function basculer() {
    const { erreur } = await appeler("reglages", "PATCH", { actif: !actif });
    if (erreur) return erreur;
    notifier(actif ? "L’assistant est éteint." : "L’assistant est en ligne.");
    onEnregistre();
  }

  return (
    <>
      <Carte
        titre={actif ? "L’assistant est en ligne" : "L’assistant est éteint"}
        action={actif ? <Statut ton="succes">En ligne</Statut> : <Statut ton="neutre" icone={Ban}>Éteint</Statut>}
      >
        <div className="vt-pile">
          <p className="vt-texte-libre">
            {actif
              ? "La bulle s’affiche sur les pages publiques et dans l’espace patient."
              : "Aucune bulle n’apparaît sur le site et aucun message n’est traité."}{" "}
            Un changement prend effet en une minute environ, au prochain chargement de page.
          </p>
          {!cleIa && (
            <Message ton="danger">
              La clé ANTHROPIC_API_KEY n’est pas configurée sur le serveur. Ajoutez-la dans les variables d’environnement
              de Vercel, puis redéployez.
            </Message>
          )}
          <div className="vt-rangee">
            <Bouton niveau={actif ? "secondaire" : "principal"} icone={Power} disabled={!cleIa && !actif} onClick={() => setDemande(true)}>
              {actif ? "Éteindre l’assistant" : "Mettre l’assistant en ligne"}
            </Bouton>
          </div>
        </div>
      </Carte>
      {demande && (
        <Confirmation
          icone={Power} destructif={actif} onConfirmer={basculer} onFermer={() => setDemande(false)}
          titre={actif ? "Éteindre l’assistant ?" : "Mettre l’assistant en ligne ?"}
          action={actif ? "Éteindre l’assistant" : "Mettre en ligne"}
        >
          {actif
            ? "La bulle disparaît du site et les conversations en cours sont interrompues."
            : "La bulle s’affiche pour tous les visiteurs, et l’IA répond à leurs messages."}
        </Confirmation>
      )}
    </>
  );
}
