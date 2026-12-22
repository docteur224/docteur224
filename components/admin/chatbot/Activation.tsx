"use client";

import { Carte, Erreur, Interrupteur, useEnregistrement, type LectureReglages } from "./communs";

export default function Activation({ reglages, cleIa, onEnregistre }: LectureReglages & { onEnregistre: () => void }) {
  const etat = useEnregistrement();
  const { actif } = reglages;
  return (
    <div className="max-w-[760px]">
      <Carte>
        <div className="flex items-start gap-4">
          <div className="flex-1">
            <h3 className="text-[15px] font-extrabold">{actif ? "L’assistant est en ligne" : "L’assistant est éteint"}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">
              {actif
                ? "La bulle s’affiche sur les pages publiques et dans l’espace patient."
                : "Aucune bulle n’apparaît sur le site et aucun message n’est traité."}{" "}
              Un changement prend effet en une minute environ, au prochain chargement de page.
            </p>
          </div>
          <Interrupteur
            actif={actif}
            libelle="Activer l’assistant"
            disabled={etat.enCours || (!cleIa && !actif)}
            onChange={async (v) => {
              const question = v
                ? "Mettre l’assistant en ligne pour tous les visiteurs ?"
                : "Éteindre l’assistant ? Les conversations en cours seront interrompues.";
              if (window.confirm(question) && (await etat.enregistrer({ actif: v }))) onEnregistre();
            }}
          />
        </div>
        <Erreur texte={etat.erreur} />
        {!cleIa && (
          <Erreur texte="La clé ANTHROPIC_API_KEY n’est pas configurée sur le serveur. Ajoutez-la dans les variables d’environnement de Vercel, puis redéployez." />
        )}
      </Carte>
    </div>
  );
}
