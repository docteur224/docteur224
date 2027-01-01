"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import SlotPicker, { type SlotGroup } from "@/components/site/SlotPicker";
import DayPicker, { type Day } from "@/components/site/DayPicker";
import fm from "@/components/site/FicheMedecin.module.css";
import {
  MOIS_ABREGES,
  depuisISO,
  joursACharger,
  moisDeLHorizon,
  nbJoursAffichables,
  prochainsJours,
  formatDateRelative,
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
  const router = useRouter();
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

  // Jours pour DayPicker : id ISO (sert aussi à connaître le sens du glissement),
  // jour abrégé en haut, numéro, mois abrégé en bas.
  const joursPicker: Day[] = jours.map((j) => ({
    id: j.iso,
    top: j.labelJour,
    number: String(j.numero),
    bottom: `${MOIS_ABREGES[depuisISO(j.iso).getMonth()].toLowerCase()}.`,
    disabled: indisponible(j),
  }));

  const creneaux = chargement ? [] : creneauxJour(jourAffiche);
  const matin = creneaux.filter((c) => Number(c.heure.slice(0, 2)) < 13);
  const apresMidi = creneaux.filter((c) => Number(c.heure.slice(0, 2)) >= 13);

  // Créneaux réservés : affichés barrés et non cliquables (disabled), comme
  // avant. Un groupe vide (aucun créneau ce demi-jour) disparaît.
  const groupes: SlotGroup[] = [
    { title: "Matin", slots: matin },
    { title: "Après-midi", slots: apresMidi },
  ]
    .map((g) => ({
      title: g.title,
      slots: g.slots.map((c) => ({
        id: c.heure,
        label: c.heure,
        disabled: c.statut === "reserve",
      })),
    }))
    .filter((g) => g.slots.length > 0);

  return (
    <>
      <div className="pad" style={{ paddingTop: 6, paddingBottom: 110 }}>
        {/* .next : le bloc titre/mois arrive de la droite. DayPicker (qui
            contient la barre fixe du SlotPicker) reste HORS de ce bloc, sinon
            la barre cesserait d'être fixée. */}
        <div className={fm.next}>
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
        </div>
        {/* DayPicker : bande de jours (pastille qui glisse, flèches) + créneaux
            dans ses <section>. Seules les sections glissent à chaque changement
            de jour ; la barre fixe du SlotPicker est un <div> frère, pas une
            section, donc elle ne bouge pas. */}
        <DayPicker
          days={joursPicker}
          value={jourAffiche}
          onChange={(id) => {
            setJourISO(id);
            setHeure(null);
          }}
          onPrev={peutReculer ? () => setDecalage((d) => Math.max(0, d - JOURS_PAR_PAGE)) : undefined}
          onNext={
            peutAvancer
              ? () => setDecalage((d) => Math.min(d + JOURS_PAR_PAGE, Math.max(0, total - JOURS_PAR_PAGE)))
              : undefined
          }
        >
          <div className="section-t" style={{ marginTop: 14 }}>
            Choisissez un horaire
          </div>
          {chargement ? (
            <section className="slots">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className="ui-skeleton" style={{ height: 50 }} aria-hidden />
              ))}
            </section>
          ) : groupes.length === 0 ? (
            <section>
              <p className="muted" style={{ fontSize: 12, textAlign: "center", padding: "10px 0" }}>
                Aucun créneau — choisissez une autre date.
              </p>
            </section>
          ) : (
            <SlotPicker
              groups={groupes}
              value={heure}
              onChange={(id) => {
                // Figer le jour réellement affiché avant de retenir l'heure.
                setJourISO(jourAffiche);
                setHeure(id);
              }}
              onConfirm={() =>
                router.push(
                  `/reservation?medecin=${medecinId}&date=${jourAffiche}&heure=${encodeURIComponent(
                    heure ?? ""
                  )}`
                )
              }
              confirmLabel={`Continuer · ${formatDateRelative(jourAffiche)}${heure ? ` à ${heure}` : ""}`}
            />
          )}
        </DayPicker>
      </div>
    </>
  );
}