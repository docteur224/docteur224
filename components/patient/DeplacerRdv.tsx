"use client";

import { useEffect, useState } from "react";
import { lisible, quandRdv } from "@/components/patient/communs";
import { Attente, Bouton, EtatErreur, EtatVide, Message } from "@/components/vitalis/base";
import { Liste, Valeur } from "@/components/vitalis/champs";
import { BoutonFermer, Fenetre } from "@/components/vitalis/fenetres";
import { CalendarX } from "@/components/vitalis/icones";
import { notifier } from "@/components/vitalis/notifications";
import { useVerrou } from "@/components/vitalis/verrou";
import { capitaliser, formatDateLongue, versISO } from "@/lib/dates";
import { useDisponibilites } from "@/lib/disponibilites";
import { chargerHorizonReservation } from "@/lib/donnees";
import { rdvActifMemeJour, reprogrammerRendezVous, type RendezVousPatient } from "@/lib/patient";

interface Proprietes {
  rdv: RendezVousPatient;
  onFermer: () => void;
  apres: () => void;
}

/**
 * Déplacer un rendez-vous chez le même médecin. Mêmes créneaux que la
 * réservation : ouverts, assez loin, et dans la fenêtre choisie par le médecin.
 */
export default function DeplacerRdv(props: Proprietes) {
  const { medecinId } = props.rdv;
  const [version, setVersion] = useState(0);
  const [horizon, setHorizon] = useState<number | "erreur" | null>(null);

  useEffect(() => {
    let actif = true;
    chargerHorizonReservation(medecinId).catch(() => "erreur" as const).then((h) => {
      if (actif) setHorizon(h);
    });
    return () => {
      actif = false;
    };
  }, [medecinId, version]);

  if (typeof horizon === "number") return <Choix {...props} horizon={horizon} />;
  return (
    <Fenetre titre="Modifier le rendez-vous" sousTitre={props.rdv.medecinNom} onFermer={props.onFermer} pied={<BoutonFermer>Fermer</BoutonFermer>}>
      {horizon === null ? <Attente hauteur={160} />
        : <EtatErreur titre="Les disponibilités n’ont pas pu être chargées" reessayer={() => setVersion((v) => v + 1)} />}
    </Fenetre>
  );
}

function Choix({ rdv, onFermer, apres, horizon }: Proprietes & { horizon: number }) {
  const { chargement, erreur, creneauxJour, fenetreJours, horizonJours, etendreFenetre, recharger } =
    useDisponibilites(rdv.medecinId, { horizonMois: horizon, joursAvance: 62 });
  const verrou = useVerrou();
  const [jourChoisi, setJourChoisi] = useState("");
  const [heure, setHeure] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [refus, setRefus] = useState("");

  // Seuls les jours où il reste une place, dans ce qui est déjà chargé.
  const jours = chargement ? [] : Array.from({ length: Math.min(fenetreJours, horizonJours) + 1 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return versISO(d);
  }).filter((j) => creneauxJour(j).some((c) => c.statut === "ouvert"));
  const jour = jours.includes(jourChoisi) ? jourChoisi : jours[0] ?? "";
  const creneaux = jour ? creneauxJour(jour) : [];
  const libre = creneaux.some((c) => c.heure === heure && c.statut === "ouvert");
  const resteDesDates = !chargement && fenetreJours < horizonJours;

  async function deplacer() {
    if (!libre) return;
    setEnCours(true);
    setRefus("");
    const res = await (async () => {
      const autre = await rdvActifMemeJour({
        medecinId: rdv.medecinId, date: jour, procheId: rdv.procheId ?? undefined, sauf: rdv.id,
      });
      if (autre) {
        return { erreur: `Un autre rendez-vous est déjà prévu ce jour-là avec ce médecin, à ${autre.heure}. Choisissez une autre date.` };
      }
      return reprogrammerRendezVous(rdv.id, jour, heure);
    })().catch((e: Error) => ({ erreur: e.message }));
    setEnCours(false);
    if (res.erreur) {
      setRefus(lisible(res.erreur));
      if ("pris" in res && res.pris) {
        setJourChoisi(jour);
        setHeure("");
        recharger();
      }
      return;
    }
    notifier(`Rendez-vous déplacé : ${quandRdv({ date: jour, heure })}. Le cabinet doit confirmer ce nouvel horaire.`);
    apres();
    onFermer();
  }

  const heures = (libelle: string, liste: typeof creneaux) => liste.length > 0 && (
    <div role="group" aria-label={`Horaires, ${libelle.toLowerCase()}`}>
      <p className="vt-legende">{libelle}</p>
      <div className="vt-valeurs vt-bloc-suivant">
        {liste.map((c) => {
          const pris = c.statut === "reserve";
          return (
            <Valeur
              key={c.heure} actif={heure === c.heure} disabled={pris || enCours} className={pris ? "vt-pris" : undefined}
              aria-label={pris ? `${c.heure}, déjà réservé` : undefined}
              onClick={() => {
                // Le jour affiché par défaut devient un choix, pour ne plus glisser.
                setJourChoisi(jour);
                setHeure(c.heure);
              }}
            >
              {c.heure}
            </Valeur>
          );
        })}
      </div>
    </div>
  );

  return (
    <Fenetre
      titre="Modifier le rendez-vous" sousTitre={rdv.medecinNom} onFermer={onFermer} bloquee={enCours} modifiee={!!heure}
      onEnvoyer={() => verrou(deplacer)}
      pied={
        <>
          <BoutonFermer disabled={enCours}>Fermer</BoutonFermer>
          <Bouton niveau="principal" type="submit" disabled={!libre} enCours={enCours}>Déplacer le rendez-vous</Bouton>
        </>
      }
    >
      <div className="vt-pile">
        <p>
          Actuellement : <b className="vt-fort">{quandRdv(rdv)}</b>{rdv.procheId && `, pour ${rdv.pourQui}`}. Le cabinet sera
          prévenu et devra confirmer le nouvel horaire.
        </p>
        {refus && <Message ton="danger" annonce>{refus}</Message>}
        {erreur ? <EtatErreur titre="Les disponibilités n’ont pas pu être chargées" reessayer={recharger} />
          : chargement ? <Attente hauteur={160} />
          : jours.length === 0 ? (
            <EtatVide icone={CalendarX} titre="Aucun créneau libre">
              {resteDesDates ? "Regardez les dates suivantes." : "Ce médecin n’a plus de place pour l’instant. Votre rendez-vous actuel est conservé."}
            </EtatVide>
          ) : (
            <>
              <Liste
                libelle="Nouvelle date" value={jour} disabled={enCours}
                onChange={(e) => {
                  setJourChoisi(e.target.value);
                  setHeure("");
                }}
              >
                {jours.map((j) => <option key={j} value={j}>{capitaliser(formatDateLongue(j))}</option>)}
              </Liste>
              {heures("Matin", creneaux.filter((c) => c.heure < "13:00"))}
              {heures("Après-midi", creneaux.filter((c) => c.heure >= "13:00"))}
            </>
          )}
        {resteDesDates && (
          <div className="vt-rangee">
            <Bouton disabled={enCours} onClick={() => etendreFenetre(Math.min(horizonJours, fenetreJours + 60))}>Voir plus de dates</Bouton>
          </div>
        )}
      </div>
    </Fenetre>
  );
}
