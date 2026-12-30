"use client";

import { useState } from "react";
import { lisible, useVerrou } from "@/components/assistant/communs";
import {
  depuisPlages, JOURS_DEFAUT, JOURS_EDITEUR, premiereErreurHoraires, versPlages, type JourEdition,
} from "@/components/pro/HorairesHebdo";
import { Bouton, Message } from "@/components/vitalis/base";
import { Interrupteur } from "@/components/vitalis/champs";
import { notifier } from "@/components/vitalis/notifications";
import type { PlageHoraire } from "@/lib/horaires";
import { enregistrerHorairesHebdo } from "@/lib/inscription-pro";
import { relireContextePro } from "@/lib/pro";

/*
 * Horaires types de la semaine. Un bouton, et non un enregistrement à la sortie
 * du champ : un jour ouvert sans heures cohérentes ne doit pas partir à
 * mi-saisie. Cet écran ne tient qu'une plage par jour.
 */
export default function Horaires({ plages, onModifie }: {
  plages: PlageHoraire[];
  /** Vrai tant qu'il reste quelque chose à enregistrer. */
  onModifie: (modifie: boolean) => void;
}) {
  const verrou = useVerrou();
  const [reference, setReference] = useState(() => (plages.length ? depuisPlages(plages) : JOURS_DEFAUT));
  const [jours, setJours] = useState(reference);
  const [enregistres, setEnregistres] = useState(plages);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const doubles = JOURS_EDITEUR.filter(({ jour }) => enregistres.filter((p) => p.jour_semaine === jour).length > 1);
  const modifie = JSON.stringify(jours) !== JSON.stringify(reference);

  function changer(jour: number, maj: Partial<JourEdition>) {
    const suite = { ...jours, [jour]: { ...jours[jour], ...maj } };
    setErreur(null);
    setJours(suite);
    onModifie(JSON.stringify(suite) !== JSON.stringify(reference));
  }

  async function enregistrer() {
    const faute = premiereErreurHoraires(jours);
    setErreur(faute);
    if (faute) return;
    setEnCours(true);
    const res = await enregistrerHorairesHebdo(versPlages(jours)).catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) {
      onModifie(true);
      // L'enregistrement retire les anciens horaires avant d'écrire les nouveaux.
      return setErreur(`Vos horaires n’ont pas été enregistrés, et les anciens ont pu être retirés : réessayez avant de quitter la page. ${lisible(res.erreur)}`);
    }
    setReference(jours);
    setEnregistres(versPlages(jours).map((p) => ({ jour_semaine: p.jour, heure_debut: p.debut, heure_fin: p.fin })));
    onModifie(false);
    notifier("Horaires enregistrés.");
    relireContextePro();
  }

  return (
    <div className="vt-pile">
      {enregistres.length === 0 && (
        <Message ton="attente">Aucun horaire n’est enregistré. Voici une proposition : ajustez-la, puis enregistrez.</Message>
      )}
      {doubles.length > 0 && (
        <Message ton="attente" titre={`Plusieurs plages le même jour : ${doubles.map((d) => d.nom.toLowerCase()).join(", ")}`}>
          Cet écran n’en montre qu’une par jour. Si vous enregistrez, seule la plage affichée sera gardée.
        </Message>
      )}
      <div>
        {JOURS_EDITEUR.map(({ jour, nom }) => {
          const j = jours[jour];
          return (
            <div key={jour} className="vt-horaire">
              <Interrupteur libelle={`Ouvert : ${nom.toLowerCase()}`} actif={j.ouvert} disabled={enCours} onChange={(ouvert) => changer(jour, { ouvert })} />
              <span className="vt-fort">{nom}</span>
              {j.ouvert ? (
                <span className="vt-bornes">
                  <input type="time" className="vt-saisie" value={j.debut} disabled={enCours} aria-label={`${nom}, heure de début`} onChange={(e) => changer(jour, { debut: e.target.value })} />
                  à
                  <input type="time" className="vt-saisie" value={j.fin} disabled={enCours} aria-label={`${nom}, heure de fin`} onChange={(e) => changer(jour, { fin: e.target.value })} />
                </span>
              ) : <span className="vt-meta">Fermé</span>}
            </div>
          );
        })}
      </div>
      {erreur && <Message ton="danger" annonce>{erreur}</Message>}
      <div className="vt-rangee">
        <Bouton niveau="principal" enCours={enCours} onClick={() => verrou(enregistrer)}>{enCours ? "Enregistrement…" : "Enregistrer les horaires"}</Bouton>
        {modifie && !enCours && <span className="vt-meta">Modifications à enregistrer</span>}
      </div>
    </div>
  );
}
