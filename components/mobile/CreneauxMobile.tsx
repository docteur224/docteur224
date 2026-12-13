"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MOIS_ABREGES,
  depuisISO,
  joursACharger,
  moisDeLHorizon,
  nbJoursAffichables,
  prochainsJours,
} from "@/lib/dates";
import { useDisponibilites } from "@/lib/disponibilites";

const JOURS_PAR_PAGE = 6;

/**
 * Écran mobile « Choisir un créneau » — reproduit la scène « creneaux » de la
 * maquette mobile (bandeau de dates .daysel, grilles Matin / Après-midi,
 * CTA collant activé à la sélection). Même modèle de disponibilités que le
 * PanneauReservation web : ouverts réservables, réservés barrés, fermés absents.
 */
export default function CreneauxMobile({
  medecinId,
  joursFermes,
  horizonMois,
}: {
  medecinId: string;
  joursFermes: number[];
  /** Fenêtre de réservation du médecin, en mois (migration 0089). */
  horizonMois: number;
}) {
  const { chargement, creneauxJour, etendreFenetre, horizonJours } = useDisponibilites(medecinId, {
    horizonMois,
  });
  const [decalage, setDecalage] = useState(0);
  const jours = useMemo(
    () => prochainsJours(joursFermes, JOURS_PAR_PAGE, decalage, horizonJours),
    [joursFermes, decalage, horizonJours]
  );
  const total = useMemo(() => nbJoursAffichables(horizonJours), [horizonJours]);
  const mois = useMemo(() => moisDeLHorizon(horizonJours), [horizonJours]);

  // Chargement progressif : la fenêtre de disponibilités s'élargit seulement
  // quand la navigation dépasse ce qui est déjà chargé.
  useEffect(() => {
    etendreFenetre(joursACharger(decalage, JOURS_PAR_PAGE, horizonJours));
  }, [decalage, etendreFenetre, horizonJours]);
  const premiereSemaine = useMemo(
    () => prochainsJours(joursFermes, JOURS_PAR_PAGE, 0, horizonJours),
    [joursFermes, horizonJours]
  );
  const premierOuvert =
    premiereSemaine.find((j) => !j.ferme)?.iso ?? premiereSemaine[0]?.iso ?? "";
  const [jourISO, setJourISO] = useState(premierOuvert);
  const [heure, setHeure] = useState<string | null>(null);

  const peutReculer = decalage > 0;
  const peutAvancer = decalage + JOURS_PAR_PAGE < total;

  // Le sélecteur suit la navigation aux flèches.
  const moisCourant = useMemo(() => {
    let valeur = mois[0]?.decalage ?? 0;
    for (const m of mois) if (m.decalage <= decalage) valeur = m.decalage;
    return valeur;
  }, [mois, decalage]);

  /*
   * Le jour réellement affiché.
   *
   * En fin de journée, aucun créneau ne reste aujourd'hui : plutôt que
   * d'ouvrir sur une grille vide, on montre le premier jour de la page qui
   * a encore quelque chose à proposer. C'est DÉDUIT du jour retenu, et non
   * réécrit dans l'état par un effet — corriger un état depuis un effet
   * fait rendre deux fois, une première avec la grille vide.
   *
   * Dès que le patient a choisi une heure, on ne bouge plus sous ses yeux.
   */
  const jourAffiche = useMemo(() => {
    if (chargement || heure || creneauxJour(jourISO).length > 0) return jourISO;
    return jours.find((j) => !j.ferme && creneauxJour(j.iso).length > 0)?.iso ?? jourISO;
  }, [chargement, heure, jourISO, jours, creneauxJour]);

  /*
   * Un jour est grisé (non cliquable) s'il est fermé par le médecin, ou —
   * une fois les disponibilités lues — s'il ne reste plus aucun créneau à
   * proposer : journée du jour déjà écoulée, congé, ou jour entièrement fermé
   * par une exception. On ne grise JAMAIS pendant le chargement, sinon tout le
   * bandeau s'éteindrait le temps de lire les disponibilités. Un jour complet
   * (tout réservé) garde ses créneaux barrés et reste donc cliquable.
   */
  const indisponible = useCallback(
    (j: { iso: string; ferme: boolean }) =>
      j.ferme || (!chargement && creneauxJour(j.iso).length === 0),
    [chargement, creneauxJour]
  );

  const creneaux = chargement ? [] : creneauxJour(jourAffiche);
  const matin = creneaux.filter((c) => Number(c.heure.slice(0, 2)) < 13);
  const apresMidi = creneaux.filter((c) => Number(c.heure.slice(0, 2)) >= 13);

  const grille = (liste: typeof creneaux) => (
    <div className="slots">
      {liste.map((c) =>
        c.statut === "reserve" ? (
          <span key={c.heure} className="slot taken">
            {c.heure}
          </span>
        ) : (
          <button
            key={c.heure}
            type="button"
            className={`slot${heure === c.heure ? " sel" : ""}`}
            onClick={() => {
              // Figer le jour RÉELLEMENT affiché : aujourd'hui pouvait être
              // vide, auquel cas jourAffiche a glissé vers le premier jour
              // garni sans toucher jourISO. Sans ça, choisir une heure fait
              // retomber jourAffiche sur aujourd'hui (le garde `heure`), la
              // grille se vide et le lien part sur la mauvaise date.
              setJourISO(jourAffiche);
              setHeure(c.heure);
            }}
          >
            {c.heure}
          </button>
        )
      )}
      {/* Squelette pendant la lecture des disponibilités, plutôt qu'un
          « Aucun créneau » trompeur le temps du chargement. */}
      {chargement &&
        Array.from({ length: 3 }, (_, i) => (
          <span key={i} className="ui-skeleton" style={{ height: 44 }} aria-hidden />
        ))}
      {!chargement && liste.length === 0 && (
        <p className="muted" style={{ gridColumn: "1 / -1", fontSize: 12, textAlign: "center", padding: "6px 0" }}>
          Aucun créneau — choisissez une autre date.
        </p>
      )}
    </div>
  );

  return (
    <>
      <div className="pad" style={{ paddingTop: 6 }}>
        <div className="daytitle">
          <div className="section-t" style={{ marginTop: 6 }}>
            Choisissez une date
          </div>
          {/* Saut direct à un mois de l'horizon (un an). */}
          <select
            aria-label="Aller à un mois"
            className="moissel"
            value={moisCourant}
            onChange={(e) => setDecalage(Number(e.target.value))}
          >
            {mois.map((m) => (
              <option key={m.decalage} value={m.decalage}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="dayrow">
          <button
            type="button"
            className="daynav"
            aria-label="Jours précédents"
            disabled={!peutReculer}
            onClick={() => setDecalage((d) => Math.max(0, d - JOURS_PAR_PAGE))}
          >
            ‹
          </button>
          <div className="daysel">
          {jours.map((j) => {
            const inactif = indisponible(j);
            return (
            <button
              key={j.iso}
              type="button"
              disabled={inactif}
              className={`day${j.iso === jourAffiche ? " on" : ""}${inactif ? " off" : ""}`}
              onClick={() => {
                setJourISO(j.iso);
                setHeure(null);
              }}
            >
              <small>{j.labelJour}</small>
              <b>{j.numero}</b>
              {/* Mois abrégé (« déc. ») pour que 5 dates tiennent dans le
                  bandeau ; MOIS_ABREGES distingue juin/juil. contrairement à
                  un simple slice. Abrégé à l'affichage, le web garde le mois
                  complet. */}
              <span className="mois">
                {MOIS_ABREGES[depuisISO(j.iso).getMonth()].toLowerCase()}.
              </span>
            </button>
            );
          })}
          </div>
          <button
            type="button"
            className="daynav"
            aria-label="Jours suivants"
            disabled={!peutAvancer}
            onClick={() =>
              setDecalage((d) =>
                Math.min(d + JOURS_PAR_PAGE, Math.max(0, total - JOURS_PAR_PAGE))
              )
            }
          >
            ›
          </button>
        </div>
        <div className="section-t" style={{ marginTop: 14 }}>
          Choisissez un horaire
        </div>
        <div className="section-t">Matin</div>
        {grille(matin)}
        <div className="section-t">Après-midi</div>
        {grille(apresMidi)}
      </div>
      <div className="ctafoot">
        {heure ? (
          <Link
            href={`/reservation?medecin=${medecinId}&date=${jourAffiche}&heure=${encodeURIComponent(heure)}`}
            className="btn"
          >
            Continuer · {heure}
          </Link>
        ) : (
          <span className="btn" style={{ opacity: 0.5, pointerEvents: "none" }}>
            Sélectionnez un horaire
          </span>
        )}
      </div>
    </>
  );
}
