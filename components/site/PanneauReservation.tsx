"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  joursACharger,
  moisDeLHorizon,
  nbJoursAffichables,
  prochainsJours,
} from "@/lib/dates";
import { useDisponibilites } from "@/lib/disponibilites";

const JOURS_PAR_PAGE = 5;

/**
 * Panneau « Réserver un rendez-vous » de la fiche médecin — reproduit la
 * .bookcard de la maquette web : bandeau de dates, grille d'horaires
 * (barrés si réservés), bouton qui s'active à la sélection d'un horaire.
 *
 * Les créneaux viennent du modèle de disponibilités PARTAGÉ avec l'espace
 * médecin : seuls les créneaux « ouverts » sont réservables, les « fermés »
 * n'apparaissent pas (spec C.4.2), et une fermeture côté médecin se reflète
 * immédiatement ici.
 */
export default function PanneauReservation({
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

  // Chargement progressif : on n'élargit la fenêtre de disponibilités que
  // lorsque la navigation dépasse ce qui est déjà chargé.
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

  // Le sélecteur suit la navigation aux flèches : dernier mois dont le début
  // est déjà atteint par le décalage courant.
  const moisCourant = useMemo(() => {
    let valeur = mois[0]?.decalage ?? 0;
    for (const m of mois) if (m.decalage <= decalage) valeur = m.decalage;
    return valeur;
  }, [mois, decalage]);

  /*
   * Le jour réellement affiché.
   *
   * En fin de journée, tous les créneaux d'aujourd'hui sont écoulés : plutôt
   * que d'ouvrir sur une grille vide, on montre le premier jour de la page
   * qui a encore quelque chose à proposer. C'est DÉDUIT du jour retenu, et
   * non réécrit dans l'état par un effet — corriger un état depuis un effet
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

  // Grille d'une demi-journée : créneaux ouverts (cliquables) et réservés
  // (barrés), même rendu que la grille unique d'avant la scission matin /
  // après-midi.
  const grille = (liste: typeof creneaux) => (
    <div className="mt-2 grid grid-cols-3 gap-2">
      {liste.map((c) =>
        c.statut === "reserve" ? (
          <span
            key={c.heure}
            className="rounded-[10px] border-[1.5px] border-line bg-white py-[11px] text-center text-[13px] font-bold text-blue line-through opacity-30"
          >
            {c.heure}
          </span>
        ) : (
          <button
            key={c.heure}
            type="button"
            onClick={() => {
              // Figer le jour RÉELLEMENT affiché : aujourd'hui pouvait être
              // vide, auquel cas jourAffiche a glissé vers le premier jour
              // garni sans toucher jourISO. Sans ça, choisir une heure fait
              // retomber jourAffiche sur aujourd'hui (le garde `heure`), la
              // grille se vide et le lien part sur la mauvaise date.
              setJourISO(jourAffiche);
              setHeure(c.heure);
            }}
            className={`ui-slot rounded-[10px] border-[1.5px] py-[11px] text-center text-[13px] font-bold ${
              heure === c.heure
                ? "ui-slot-sel border-blue bg-blue text-white"
                : "border-line bg-white text-blue hover:border-teal"
            }`}
          >
            {c.heure}
          </button>
        )
      )}
    </div>
  );

  return (
    <div className="rounded-[18px] border border-line bg-white p-[22px] shadow-[0_8px_22px_rgba(16,59,80,.06)] lg:sticky lg:top-[86px]">
      {/* Aucun montant dans ce panneau : à côté du titre il laissait croire
          que la réservation est payante, et en bas de carte il annonçait le
          prix de la consultation alors que le patient n'a pas encore choisi
          son soin. Le prix s'affiche avec le soin retenu, à l'étape
          suivante. */}
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <b className="text-[15px] font-extrabold">Réserver un rendez-vous</b>
        <span className="flex-none rounded-lg bg-green-soft px-[9px] py-1 text-[11px] font-extrabold text-green">
          Réservation gratuite
        </span>
      </div>
      <p className="mb-3 text-xs text-muted">Choisissez une date et un horaire disponibles.</p>

      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[13px] font-extrabold">Choisissez une date</span>
        {/* Saut direct à un mois : évite d'enchaîner les clics sur « › ». */}
        <select
          aria-label="Aller à un mois"
          value={moisCourant}
          onChange={(e) => setDecalage(Number(e.target.value))}
          className="flex-none rounded-lg border border-line bg-white px-2 py-1 text-xs font-bold text-blue pointer-coarse:min-h-11"
        >
          {mois.map((m) => (
            <option key={m.decalage} value={m.decalage}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Bandeau de dates, navigable au-delà des 5 premiers jours */}
      <div className="flex items-center gap-2 pb-2">
        <button
          type="button"
          onClick={() => setDecalage((d) => Math.max(0, d - JOURS_PAR_PAGE))}
          disabled={!peutReculer}
          aria-label="Jours précédents"
          className={`flex-none rounded-full border border-line bg-white px-2 py-3 text-sm font-bold text-blue transition ${
            peutReculer ? "hover:border-teal" : "cursor-not-allowed opacity-30"
          }`}
        >
          ‹
        </button>
        <div className="flex flex-1 gap-2 overflow-auto">
        {jours.map((j) => {
          const selectionne = j.iso === jourAffiche;
          const inactif = indisponible(j);
          return (
            <button
              key={j.iso}
              type="button"
              disabled={inactif}
              onClick={() => {
                setJourISO(j.iso);
                setHeure(null);
              }}
              className={`ui-slot w-[58px] flex-none rounded-xl border py-[10px] text-center ${
                selectionne
                  ? "border-blue bg-blue"
                  : "border-line bg-white hover:border-teal"
              } ${inactif ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}
            >
              <small
                className={`block text-[10.5px] font-bold uppercase ${
                  selectionne ? "text-white" : "text-muted"
                }`}
              >
                {j.labelJour}
              </small>
              <b className={`block text-base font-extrabold ${selectionne ? "text-white" : ""}`}>
                {j.numero}
              </b>
              <span
                className={`block text-[9.5px] ${selectionne ? "text-white" : "text-muted"}`}
              >
                {j.mois}
              </span>
            </button>
          );
        })}
        </div>
        <button
          type="button"
          onClick={() =>
            setDecalage((d) => Math.min(d + JOURS_PAR_PAGE, Math.max(0, total - JOURS_PAR_PAGE)))
          }
          disabled={!peutAvancer}
          aria-label="Jours suivants"
          className={`flex-none rounded-full border border-line bg-white px-2 py-3 text-sm font-bold text-blue transition ${
            peutAvancer ? "hover:border-teal" : "cursor-not-allowed opacity-30"
          }`}
        >
          ›
        </button>
      </div>

      {/* Horaires du jour sélectionné, scindés matin / après-midi (ouverts +
          réservés barrés). Une demi-journée sans créneau n'affiche pas son
          titre ; le message « Aucun créneau » n'apparaît que si la journée
          entière est vide. */}
      <div className="mt-[14px] text-[13px] font-extrabold">Choisissez un horaire</div>
      {chargement ? (
        // Squelette le temps de lire les disponibilités, plutôt qu'un
        // « Aucun créneau » trompeur pendant le chargement.
        <div className="mt-2 grid grid-cols-3 gap-2">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className="ui-skeleton h-[42px]" aria-hidden />
          ))}
        </div>
      ) : creneaux.length === 0 ? (
        <p className="mt-2 py-2 text-center text-xs text-muted">
          Aucun créneau ce jour — choisissez une autre date.
        </p>
      ) : (
        <>
          {matin.length > 0 && (
            <>
              <div className="mt-3 text-[13px] font-extrabold">Matin</div>
              {grille(matin)}
            </>
          )}
          {apresMidi.length > 0 && (
            <>
              <div className="mt-3 text-[13px] font-extrabold">Après-midi</div>
              {grille(apresMidi)}
            </>
          )}
        </>
      )}

      {/* Bouton d'action : inactif tant qu'aucun horaire n'est choisi */}
      {heure ? (
        <Link
          href={`/reservation?medecin=${medecinId}&date=${jourAffiche}&heure=${encodeURIComponent(heure)}`}
          className="ui-btn mt-[18px] block w-full rounded-[11px] bg-teal py-[14px] text-center text-[15px] font-bold text-white hover:bg-teal-hover"
        >
          Continuer · {heure}
        </Link>
      ) : (
        <span className="mt-[18px] block w-full cursor-not-allowed rounded-[11px] bg-teal py-[14px] text-center text-[15px] font-bold text-white opacity-50">
          Sélectionnez un horaire
        </span>
      )}

      {/* Pas de montant ici : le patient n'a pas encore choisi son soin, et
          chaque acte a son prix. Annoncer celui de la consultation à ce
          stade laisserait croire que c'est ce qu'il va payer, quel que soit
          le motif retenu à l'étape suivante. Le prix s'affiche avec le soin,
          dans le formulaire de réservation. */}
      <p className="mt-[10px] text-center text-[11.5px] leading-relaxed text-muted">
        Réservation gratuite. Le soin est réglé sur place, chez le médecin.
      </p>
    </div>
  );
}
