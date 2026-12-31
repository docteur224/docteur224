"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Bouton, BoutonIcone } from "@/components/vitalis/base";
import { CircleCheck, CircleX, X } from "@/components/vitalis/icones";

/*
 * Confirmation brève d'une action, en haut à droite de l'écran.
 * Un succès s'efface après 5 secondes ; une erreur attend d'être fermée.
 * Jamais de donnée de santé ici.
 */

interface Avis {
  id: number;
  ton: "succes" | "erreur";
  texte: string;
  /** « Annuler », le temps que l'avis reste affiché. */
  action?: Action;
}

interface Action {
  libelle: string;
  faire: () => void;
  /** Durée d'affichage, en ms : 10 s par défaut. */
  duree?: number;
}

const DUREE_SUCCES = 5000;
const DUREE_ACTION = 10000;
const AUCUN: Avis[] = [];
let avis = AUCUN;
let suivant = 0;
const ecouteurs = new Set<() => void>();

function publier(liste: Avis[]) {
  avis = liste;
  ecouteurs.forEach((e) => e());
}

const retirer = (id: number) => publier(avis.filter((a) => a.id !== id));

export function notifier(texte: string, ton: Avis["ton"] = "succes", action?: Action) {
  publier([...avis.filter((a) => a.texte !== texte), { id: ++suivant, ton, texte, action }].slice(-3));
}

/** Montée une fois, par la coquille. */
export function ZoneNotifications() {
  const liste = useSyncExternalStore(
    (rappel) => {
      ecouteurs.add(rappel);
      return () => ecouteurs.delete(rappel);
    },
    () => avis,
    () => AUCUN,
  );
  return (
    <div className="vt-notifications" role="region" aria-label="Messages de la console" aria-live="polite">
      {liste.map((a) => <Notification key={a.id} {...a} />)}
    </div>
  );
}

function Notification({ id, ton, texte, action }: Avis) {
  const duree = action ? action.duree ?? DUREE_ACTION : DUREE_SUCCES;
  useEffect(() => {
    if (ton !== "succes") return;
    const minuteur = setTimeout(() => retirer(id), duree);
    return () => clearTimeout(minuteur);
  }, [id, ton, duree]);
  const Pictogramme = ton === "succes" ? CircleCheck : CircleX;
  return (
    <div className={`vt-notification vt-notification-${ton}`}>
      <Pictogramme />
      <p>{texte}</p>
      {action && <Bouton petit niveau="tertiaire" onClick={() => { retirer(id); action.faire(); }}>{action.libelle}</Bouton>}
      <BoutonIcone petit libelle="Fermer le message" icone={X} onClick={() => retirer(id)} />
    </div>
  );
}
