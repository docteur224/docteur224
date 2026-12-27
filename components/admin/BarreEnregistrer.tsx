"use client";

import { Bouton, Message } from "@/components/vitalis/base";
import { Save } from "@/components/vitalis/icones";

/** Dernier enfant direct d'une `.vt-pile` : modifiée, la barre suit le bas de l'écran. */
export default function BarreEnregistrer({ formulaire: f, objet = "" }: {
  formulaire: { modifie: boolean; enCours: boolean; erreur: string | null; enregistrer: () => Promise<void> };
  /** Quand l'écran a aussi d'autres boutons « Enregistrer ». */
  objet?: string;
}) {
  const etat = f.modifie ? "modifications à enregistrer" : "aucune modification";
  return (
    <>
      {f.erreur && <Message ton="danger" annonce>{f.erreur}</Message>}
      <div className={`vt-barre-enregistrer vt-barre-fixe${f.modifie ? "" : " vt-md"}`}>
        <p aria-live="polite">{objet ? `${objet} : ${etat}` : etat.charAt(0).toUpperCase() + etat.slice(1)}</p>
        <Bouton niveau="principal" icone={Save} enCours={f.enCours} disabled={!f.modifie} onClick={() => void f.enregistrer()}>
          Enregistrer
        </Bouton>
      </div>
    </>
  );
}
