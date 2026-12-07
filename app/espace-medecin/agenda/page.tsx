"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import MedecinShell from "@/components/medecin/MedecinShell";
import DetailRdv from "@/components/medecin/DetailRdv";
import ExporterAgenda from "@/components/medecin/ExporterAgenda";
import {
  JOURS_COURTS,
  MOIS_LONGS,
  capitaliser,
  depuisISO,
  formatDateLongue,
  versISO,
} from "@/lib/dates";
import { useAgenda, useContextePro, type CreneauAgenda, type RdvAgenda } from "@/lib/pro";
import { HEURES_JOURNEE } from "@/lib/donnees";
import EnTeteMobile from "@/components/mobile/EnTeteMobile";
import Icone from "@/components/site/Icone";
import { Squelette } from "@/components/ui/Squelette";
import { classeStatut, libelleStatut, statutAffiche } from "@/lib/statuts-rdv";

/*
 * Mon agenda — la journée du praticien, heure par heure.
 *
 * Trois choses que l'écran doit permettre sans détour, et qui commandent sa
 * forme :
 *
 *   1. OUVRIR un rendez-vous. Un nom dans une case ne dit ni le numéro du
 *      patient, ni l'adresse de la visite, ni où en est la confirmation.
 *      Chaque rendez-vous est donc un bouton, qui ouvre le détail — et de là,
 *      le dossier complet en un clic.
 *   2. SE SITUER dans la semaine. La barre des sept jours porte le nombre de
 *      rendez-vous de chacun : c'est ce qui manque pour décider où caler une
 *      urgence, et cela évite d'ouvrir six jours l'un après l'autre.
 *   3. EMPORTER l'agenda — en classeur ou en PDF, pour l'imprimer le matin ou
 *      le transmettre à un remplaçant.
 *
 * Un créneau LIBRE est cliquable lui aussi : il mène à la prise de rendez-vous
 * déjà réglée sur ce jour et cette heure. C'est le geste le plus fréquent
 * après avoir regardé un trou dans la journée.
 */

/** Lundi de la semaine contenant `iso` — la semaine française commence lundi. */
function lundi(iso: string): Date {
  const d = depuisISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function decalerDate(d: Date, jours: number): Date {
  const copie = new Date(d);
  copie.setDate(copie.getDate() + jours);
  return copie;
}

/**
 * Fenêtre de lecture, arrondie par blocs de 45 jours : naviguer d'un jour ne
 * doit pas relancer une requête, mais partir à trois mois doit charger ce
 * qu'il y a là-bas — sinon la journée s'afficherait entièrement libre.
 */
const bloc = (jours: number) => Math.ceil(jours / 45) * 45;

/** « 9 – 15 novembre 2026 », ou « 30 nov. – 6 déc. 2026 » à cheval sur deux mois. */
function formatPlageSemaine(debut: Date): string {
  const fin = new Date(debut);
  fin.setDate(debut.getDate() + 6);
  const memeAnnee = debut.getFullYear() === fin.getFullYear();
  const memeMois = memeAnnee && debut.getMonth() === fin.getMonth();
  if (memeMois) {
    return `${debut.getDate()} – ${fin.getDate()} ${MOIS_LONGS[fin.getMonth()]} ${fin.getFullYear()}`;
  }
  const g = `${debut.getDate()} ${MOIS_LONGS[debut.getMonth()].slice(0, 4)}.`;
  const d = `${fin.getDate()} ${MOIS_LONGS[fin.getMonth()].slice(0, 4)}. ${fin.getFullYear()}`;
  return `${g} – ${d}`;
}

/** « HH:MM » → minutes depuis minuit. */
const minutesDe = (heure: string) => {
  const [h, m] = heure.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
};
const versHeure = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

const BTN_BARRE =
  "rounded-[9px] border-[1.5px] border-line bg-white px-[14px] py-2 text-[12.5px] font-bold text-blue transition-colors hover:bg-bg";

export default function AgendaMedecin() {
  const { medecin } = useContextePro();
  const [dateISO, setDateISO] = useState(() => versISO(new Date()));
  const [seulementRdv, setSeulementRdv] = useState(false);
  /* Vue « jour » (la liste heure par heure) ou « semaine » (la grille des sept
     jours). La bascule n'existe que sur grand écran : une grille à sept
     colonnes ne se lit pas sur un téléphone, où l'on reste sur la liste.
     On ouvre sur la semaine : c'est la vue d'ensemble qu'un praticien regarde
     en premier, la journée détaillée restant à un clic. */
  const [vue, setVue] = useState<"jour" | "semaine">("semaine");
  const [ouvert, setOuvert] = useState<RdvAgenda | null>(null);
  const [exporter, setExporter] = useState(false);
  /* Vue semaine : masquer le week-end (quand il est fermé) et heure courante
     pour la ligne « maintenant », rafraîchie chaque minute. Affiché par défaut
     — le praticien le masque d'un bouton s'il veut resserrer la grille. */
  const [masquerWeekend, setMasquerWeekend] = useState(false);
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setMaintenant(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const aujourdhui = versISO(new Date());
  const ecart = Math.round(
    (depuisISO(dateISO).getTime() - depuisISO(aujourdhui).getTime()) / 86400000
  );
  const { creneauxJour, rdvs, chargement, recharger } = useAgenda(
    medecin?.id,
    bloc(Math.max(45, ecart + 21)),
    bloc(Math.max(90, 21 - ecart))
  );

  const ouverts = creneauxJour(dateISO).filter((c) => c.statut !== "ferme");
  const creneaux = seulementRdv ? ouverts.filter((c) => c.statut === "reserve") : ouverts;

  const reserves = ouverts.filter((c) => c.statut === "reserve");
  const aConfirmer = reserves.filter((c) => c.statutRdv === "en_attente").length;
  const aDomicile = reserves.filter((c) => c.lieu === "domicile").length;
  const libres = ouverts.length - reserves.length;

  const debutSemaine = lundi(dateISO);
  const semaine = Array.from({ length: 7 }, (_, i) => versISO(decalerDate(debutSemaine, i)));
  const nbRdv = (iso: string) =>
    rdvs.filter((r) => r.date === iso && r.statut !== "annule").length;
  const totalSemaine = semaine.reduce((n, iso) => n + nbRdv(iso), 0);

  function decaler(jours: number) {
    setDateISO(versISO(decalerDate(depuisISO(dateISO), jours)));
  }

  /* ===== Géométrie de la grille semaine (version web) ===== */
  // Le week-end n'est masquable que s'il est fermé toute l'année (horaires-types) ;
  // on ne masque jamais un jour qui porte un rendez-vous.
  const weekendFerme =
    !!medecin && medecin.joursFermes.includes(0) && medecin.joursFermes.includes(6);
  const semaineGrille =
    masquerWeekend && weekendFerme
      ? semaine.filter((iso) => {
          const j = depuisISO(iso).getDay();
          return (j !== 0 && j !== 6) || nbRdv(iso) > 0;
        })
      : semaine;

  /* Heures affichées : resserrées aux horaires ouverts du médecin, élargies au
     besoin pour couvrir un rendez-vous hors plage, puis filtrées sur la grille
     connue (08:00–20:00) pour que chaque heure reste une clé valide. */
  const plagesMedecin = medecin?.plages ?? [];
  let debutMin = 8 * 60;
  let finMin = 20 * 60;
  if (plagesMedecin.length) {
    debutMin = Math.min(...plagesMedecin.map((p) => minutesDe(p.heure_debut)));
    finMin = Math.max(...plagesMedecin.map((p) => minutesDe(p.heure_fin)));
  }
  for (const iso of semaine) {
    for (const r of rdvs) {
      if (r.date === iso && r.statut !== "annule") {
        debutMin = Math.min(debutMin, minutesDe(r.heure));
        finMin = Math.max(finMin, minutesDe(r.heure) + 30);
      }
    }
  }
  debutMin = Math.min(Math.max(Math.floor(debutMin / 60) * 60, 8 * 60), 19 * 60);
  finMin = Math.min(Math.max(finMin, debutMin + 30), 20 * 60 + 30);
  let heuresSemaine = HEURES_JOURNEE.filter(
    (h) => minutesDe(h) >= debutMin && minutesDe(h) < finMin
  );
  if (!heuresSemaine.length) heuresSemaine = [...HEURES_JOURNEE];

  // Un accès (jour → (heure → créneau)) pour peindre la grille.
  const creneauxParJour = semaineGrille.map((iso) => ({
    iso,
    parHeure: new Map(creneauxJour(iso).map((c) => [c.heure, c])),
  }));

  // Ligne « maintenant » : position calculée sur une hauteur de rangée fixe.
  const RANGEE_H = 34; // px par créneau de 30 min
  const ENTETE_H = 54; // px de la rangée d'en-tête
  const idxAujourdhui = semaineGrille.findIndex((iso) => iso === aujourdhui);
  const nowMin = maintenant.getHours() * 60 + maintenant.getMinutes();
  const ligneNow =
    idxAujourdhui >= 0 && nowMin >= debutMin && nowMin <= finMin
      ? { idx: idxAujourdhui, top: ENTETE_H + ((nowMin - debutMin) / 30) * RANGEE_H }
      : null;

  // Au passage en vue semaine (ou en changeant de semaine), on fait défiler la
  // grille vers l'heure courante plutôt que de rester bloqué à l'aube.
  const grilleRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (vue !== "semaine") return;
    const el = grilleRef.current;
    if (!el || idxAujourdhui < 0) return;
    el.scrollTo({ top: Math.max(0, ligneNow ? ligneNow.top - 140 : 0), behavior: "smooth" });
    // On ne défile qu'à l'ouverture / au changement de semaine, pas chaque minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vue, semaine[0]]);

  /* La bande des jours défile horizontalement (swipe / glissement) ; on y
     ramène le jour choisi à chaque changement de date ou de semaine. */
  const bande = useRef<HTMLDivElement>(null);
  const jourChoisi = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = jourChoisi.current;
    if (el) el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [dateISO]);

  /** Lien de prise de rendez-vous préréglé sur un créneau libre d'un jour donné. */
  const lienCreneauJour = (iso: string, heure: string) =>
    `/espace-medecin/nouveau-rdv?date=${iso}&heure=${heure}`;
  /** Le même, sur le jour affiché — raccourci de la vue jour. */
  const lienCreneau = (heure: string) => lienCreneauJour(dateISO, heure);

  /** Fin d'un créneau de 30 min, pour afficher une plage « 10:00–10:30 ». */
  const finCreneau = (heure: string) => {
    const [h, m] = heure.split(":").map(Number);
    const t = h * 60 + m + 30;
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };

  /* ===== Barre des sept jours, partagée par les deux versions ===== */
  const barreSemaine = (
    <div className="flex items-stretch gap-1.5">
      <button
        type="button"
        onClick={() => decaler(-7)}
        aria-label="Semaine précédente"
        className="flex-none rounded-[10px] border-[1.5px] border-line bg-white px-2 text-[13px] font-bold text-blue transition-colors hover:bg-bg"
      >
        ‹
      </button>
      <div
        ref={bande}
        className="flex flex-1 snap-x gap-1.5 overflow-x-auto scroll-smooth pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {semaine.map((iso) => {
          const jour = depuisISO(iso);
          const choisi = iso === dateISO;
          const compte = nbRdv(iso);
          return (
            <button
              key={iso}
              ref={choisi ? jourChoisi : undefined}
              type="button"
              onClick={() => setDateISO(iso)}
              aria-current={choisi ? "date" : undefined}
              className={`flex min-w-[58px] flex-1 snap-center flex-col items-center rounded-[11px] border-[1.5px] px-1 py-2 text-center transition-colors ${
                choisi
                  ? "border-teal bg-teal text-white"
                  : iso === aujourdhui
                    ? "border-teal bg-teal-soft text-blue hover:bg-white"
                    : "border-line bg-white text-muted hover:bg-bg"
              }`}
            >
              <span className="block text-[10px] font-bold uppercase tracking-wide opacity-80">
                {JOURS_COURTS[jour.getDay()]}
              </span>
              <span className="block text-[15px] font-extrabold leading-tight">
                {jour.getDate()}
              </span>
              <span
                className={`mt-0.5 block whitespace-nowrap text-[10px] font-bold ${
                  compte === 0 ? "opacity-40" : choisi ? "" : "text-teal"
                }`}
              >
                {compte === 0 ? "—" : `${compte} RDV`}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => decaler(7)}
        aria-label="Semaine suivante"
        className="flex-none rounded-[10px] border-[1.5px] border-line bg-white px-2 text-[13px] font-bold text-blue transition-colors hover:bg-bg"
      >
        ›
      </button>
    </div>
  );

  /* ===== Une ligne de créneau (version web) ===== */
  const ligneWeb = (creneau: CreneauAgenda) => {
    // La vue jour porte toujours sur `dateISO` ; l'état « À qualifier » se
    // déduit de la date et de l'heure. Source unique (lib/statuts-rdv).
    const etat = statutAffiche({ date: dateISO, heure: creneau.heure, statut: creneau.statutRdv ?? "" });
    return (
    <div
      key={creneau.heure}
      className="grid grid-cols-[66px_1fr] border-t border-line first:border-t-0"
    >
      <div className="border-r border-line px-3 py-[14px] text-center text-xs font-bold text-muted">
        {creneau.heure}
      </div>
      <div className="px-[14px] py-[10px]">
        {creneau.statut === "reserve" && creneau.rdv ? (
          <button
            type="button"
            onClick={() => setOuvert(creneau.rdv!)}
            className={`flex w-full items-center gap-3 rounded-lg border-l-[3px] px-3 py-[9px] text-left text-[12.5px] transition-colors ${
              creneau.statutRdv === "en_attente"
                ? "border-amber bg-amber-soft hover:bg-amber-soft"
                : creneau.lieu === "domicile"
                  ? "border-green bg-green-soft hover:bg-green-soft"
                  : "border-teal bg-teal-soft hover:bg-teal-soft"
            }`}
          >
            <span className="min-w-0 flex-1">
              <b className="font-extrabold">{creneau.patient}</b>{" "}
              <small className="text-muted">· {creneau.motif}</small>
              <small className="block text-[11.5px] text-muted">
                {creneau.rdv.telephone || "Aucun numéro"}
                {creneau.lieu === "domicile" &&
                  ` · 🏠 ${creneau.rdv.adresseDomicile || "adresse non précisée"}`}
              </small>
            </span>
            <span
              className={`flex-none rounded-md px-2 py-1 text-[10.5px] font-extrabold uppercase tracking-[.03em] ${classeStatut(etat)}`}
            >
              {libelleStatut(etat)}
            </span>
            <span aria-hidden className="flex-none font-bold text-muted">
              ›
            </span>
          </button>
        ) : (
          <Link
            href={lienCreneau(creneau.heure)}
            className="group flex items-center gap-3 rounded-lg border-l-[3px] border-line bg-card px-3 py-[9px] text-[12.5px] italic text-muted transition-colors hover:border-teal hover:bg-teal-soft"
          >
            <span className="flex-1">Disponible</span>
            <span className="flex-none text-[11.5px] font-bold not-italic text-teal opacity-0 transition-opacity group-hover:opacity-100">
              + Poser un rendez-vous
            </span>
          </Link>
        )}
      </div>
    </div>
    );
  };

  /* ===== La semaine en grille (version web) =====
     Colonnes = jours affichés (sept, ou cinq si le week-end fermé est masqué),
     lignes = créneaux de 30 min resserrés aux horaires ouverts. Même source que
     la vue jour (`creneauxJour`) : congés, fermetures et rendez-vous s'y peignent
     à l'identique. En-têtes de jours et gouttière des heures restent collants au
     défilement ; une ligne « maintenant » marque l'heure courante. */
  const nbColonnes = semaineGrille.length;
  const largeurColonne = `((100% - 58px) / ${nbColonnes})`;
  const grilleSemaine = (
    <div
      ref={grilleRef}
      className="relative max-h-[72vh] overflow-auto rounded-2xl border border-line bg-white"
    >
      <div
        className="relative grid min-w-[680px]"
        style={{ gridTemplateColumns: `58px repeat(${nbColonnes}, minmax(0, 1fr))` }}
      >
        {/* Coin : collant en haut ET à gauche */}
        <div className="sticky left-0 top-0 z-30 h-[54px] border-b border-r border-line bg-white" />
        {/* En-têtes de jours (collants en haut) */}
        {semaineGrille.map((iso) => {
          const jour = depuisISO(iso);
          const estAuj = iso === aujourdhui;
          const choisi = iso === dateISO;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => setDateISO(iso)}
              aria-current={choisi ? "date" : undefined}
              title={choisi ? "Jour affiché dans le reste de l'écran" : "Afficher cette journée"}
              className={`sticky top-0 z-20 flex h-[54px] flex-col items-center justify-center border-b border-l border-line transition-colors ${
                choisi
                  ? "bg-teal hover:bg-teal-hover"
                  : estAuj
                    ? "bg-teal-soft hover:bg-bg"
                    : "bg-white hover:bg-bg"
              }`}
            >
              <span
                className={`text-[10px] font-bold uppercase tracking-wide ${
                  choisi ? "text-white/90" : estAuj ? "text-teal" : "text-muted"
                }`}
              >
                {JOURS_COURTS[jour.getDay()]}
              </span>
              <span
                className={`text-[15px] font-extrabold leading-tight ${
                  choisi ? "text-white" : estAuj ? "text-blue" : "text-ink"
                }`}
              >
                {jour.getDate()}
              </span>
              {estAuj && (
                <span
                  className={`text-[8.5px] font-bold uppercase tracking-wide ${
                    choisi ? "text-white/80" : "text-teal"
                  }`}
                >
                  Auj.
                </span>
              )}
            </button>
          );
        })}

        {/* Lignes horaires ; seules les heures pleines sont étiquetées.
           Trait teinté accent (plus foncé que `--line`) : sinon il se fond dans
           la teinte de la colonne sélectionnée, où `--line` ≈ `--teal-soft`. */}
        {heuresSemaine.map((heure) => {
          const pleine = heure.endsWith(":00");
          const bordure = pleine ? "border-t border-teal-line" : "";
          return (
            <Fragment key={heure}>
              <div
                className={`sticky left-0 z-10 h-[34px] bg-white px-1.5 pr-2 pt-0.5 text-right text-[10px] font-bold text-muted ${bordure}`}
              >
                {pleine ? heure : ""}
              </div>
              {creneauxParJour.map(({ iso, parHeure }) => {
                const creneau = parHeure.get(heure);
                // La colonne du jour affiché est teintée sur toute sa hauteur.
                // Lavis clair dédié (--teal-wash) et non --teal-soft : ce dernier
                // habille aussi les cartes de rendez-vous, la colonne les avalait.
                const choisi = iso === dateISO;
                const fond = choisi ? " bg-teal-wash" : "";
                const cellule = `h-[34px] border-l border-line p-[2px] ${bordure}${fond}`;

                if (creneau && creneau.statut === "reserve" && creneau.rdv) {
                  const couleur =
                    creneau.statutRdv === "en_attente"
                      ? "border-amber bg-amber-soft"
                      : creneau.lieu === "domicile"
                        ? "border-green bg-green-soft"
                        : "border-teal bg-teal-soft";
                  // Le statut réel affiché, « À qualifier » compris pour un
                  // rendez-vous passé que personne n'a encore tranché. Source
                  // unique (lib/statuts-rdv), comme la fiche et la modale.
                  const etat = statutAffiche({
                    date: iso,
                    heure: creneau.heure,
                    statut: creneau.statutRdv ?? "",
                  });
                  return (
                    <div key={iso} className={cellule}>
                      <button
                        type="button"
                        onClick={() => setOuvert(creneau.rdv!)}
                        title={`${creneau.heure} · ${creneau.patient} — ${creneau.motif} · ${libelleStatut(etat)}`}
                        className={`relative flex h-full w-full flex-col justify-center overflow-hidden rounded-[5px] border-l-[3px] px-1.5 py-[2px] text-left text-blue shadow-[0_1px_2px_rgba(0,0,0,0.07)] ring-1 ring-black/5 transition-[filter] hover:brightness-[0.97] ${couleur}`}
                      >
                        {/* Badge de statut, coin haut-droit. Le nom réserve sa
                            place à droite (pr-…) pour ne pas passer dessous. */}
                        <span
                          className={`absolute right-[2px] top-[2px] max-w-[70%] truncate rounded-[3px] px-1 text-[8px] font-bold leading-[1.35] ${classeStatut(etat)}`}
                        >
                          {libelleStatut(etat)}
                        </span>
                        <b className="block truncate pr-[52px] text-[11px] font-extrabold leading-tight">
                          {creneau.patient}
                          {creneau.lieu === "domicile" && " 🏠"}
                        </b>
                        <span className="block truncate text-[9px] font-semibold leading-tight opacity-75">
                          {creneau.heure}–{finCreneau(creneau.heure)}
                          {creneau.motif ? ` · ${creneau.motif}` : ""}
                        </span>
                      </button>
                    </div>
                  );
                }

                if (!creneau || creneau.statut === "ferme") {
                  // Congé, fermeture ou hors horaires : hachures, non cliquable.
                  const hachures = choisi
                    ? "bg-[repeating-linear-gradient(45deg,var(--teal-wash),var(--teal-wash)_5px,var(--line)_5px,var(--line)_6px)]"
                    : "bg-[repeating-linear-gradient(45deg,var(--bg),var(--bg)_5px,var(--line)_5px,var(--line)_6px)]";
                  return (
                    <div key={iso} className={`h-[34px] border-l border-line ${hachures} ${bordure}`} />
                  );
                }

                // Créneau libre : mène à la prise de rendez-vous préréglée.
                return (
                  <div key={iso} className={cellule}>
                    <Link
                      href={lienCreneauJour(iso, heure)}
                      title={`Poser un rendez-vous le ${JOURS_COURTS[depuisISO(iso).getDay()]} à ${heure}`}
                      className="group flex h-full w-full items-center justify-center rounded-[5px] transition-colors hover:bg-teal-soft"
                    >
                      <span className="text-[14px] font-bold text-teal opacity-0 transition-opacity group-hover:opacity-100">
                        +
                      </span>
                    </Link>
                  </div>
                );
              })}
            </Fragment>
          );
        })}

        {/* Ligne « maintenant » : trait d'accent + pastille, sur la colonne du jour. */}
        {ligneNow && (
          <div
            aria-hidden
            className="pointer-events-none absolute z-[5]"
            style={{
              top: ligneNow.top,
              left: `calc(58px + ${ligneNow.idx} * ${largeurColonne})`,
              width: `calc(${largeurColonne})`,
            }}
          >
            <div className="relative h-[2px] bg-red">
              <span className="absolute -left-[3px] -top-[3px] h-2 w-2 rounded-full bg-red" />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const tuile = (valeur: number, libelle: string, couleur: string) => (
    <div className="rounded-2xl border border-line bg-white p-[14px]">
      <b className={`block text-[24px] font-extrabold tracking-[-0.6px] ${couleur}`}>{valeur}</b>
      <small className="text-[11.5px] font-semibold text-muted">{libelle}</small>
    </div>
  );

  const messageVide = seulementRdv
    ? "Aucun rendez-vous ce jour."
    : "Aucun créneau ouvert ce jour (journée fermée).";

  return (
    <MedecinShell>
      {/* ===== Version mobile ===== */}
      <div className="md:hidden">
        <EnTeteMobile variante="marque" />
        <div className="appbar">
          <div>
            <h3 style={{ paddingLeft: 4 }}>Mon agenda</h3>
            <div className="sub" style={{ paddingLeft: 4 }}>
              {capitaliser(formatDateLongue(dateISO))}
            </div>
          </div>
          <label className="btnm gh relative" style={{ marginLeft: "auto" }} title="Choisir une date">
            <Icone nom="calendrier" taille={17} />
            <span className="sr-only">Choisir une date</span>
            {/* L'input natif couvre le bouton : un tap ouvre le calendrier du téléphone. */}
            <input
              type="date"
              value={dateISO}
              onChange={(e) => e.target.value && setDateISO(e.target.value)}
              aria-label="Choisir une date"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <Link href="/espace-medecin/nouveau-rdv" className="btnm">
            + RDV
          </Link>
        </div>
        <div className="pad" style={{ paddingTop: 8 }}>
          {barreSemaine}

          <div className="chips scroll" style={{ marginTop: 12 }}>
            <button
              type="button"
              className={`chip ${dateISO === aujourdhui ? "blue" : "grey"}`}
              onClick={() => setDateISO(aujourdhui)}
            >
              Aujourd’hui
            </button>
            <button
              type="button"
              className={`chip ${seulementRdv ? "blue" : "grey"}`}
              aria-pressed={seulementRdv}
              onClick={() => setSeulementRdv(!seulementRdv)}
            >
              RDV seulement
            </button>
            <button type="button" className="chip grey" onClick={() => setExporter(true)}>
              ⤓ Exporter
            </button>
          </div>

          <div className="statcards inpad" style={{ paddingTop: 12 }}>
            <div className="sc b1">
              <b>{reserves.length}</b>
              <small>RDV du jour</small>
            </div>
            <div className="sc b2">
              <b>{aConfirmer}</b>
              <small>En attente</small>
            </div>
            <div className="sc b3">
              <b>{libres}</b>
              <small>Créneaux libres</small>
            </div>
          </div>

          <div className="section-t">Journée</div>
          {creneaux.map((creneau) => {
            if (!(creneau.statut === "reserve" && creneau.rdv)) {
              return (
                <Link key={creneau.heure} href={lienCreneau(creneau.heure)} className="agm free">
                  <div className="t">{creneau.heure}</div>
                  <div className="who">
                    <b>Disponible</b>
                    <small>Toucher pour poser un rendez-vous</small>
                  </div>
                </Link>
              );
            }
            // Statut affiché (« À qualifier » compris) : source unique.
            const etat = statutAffiche({ date: dateISO, heure: creneau.heure, statut: creneau.statutRdv ?? "" });
            const classeBadge =
              etat === "en_attente" || etat === "a_qualifier"
                ? "wait"
                : etat === "absent"
                  ? "no"
                  : etat === "honore"
                    ? ""
                    : "ok";
            return (
              <button
                key={creneau.heure}
                type="button"
                className="agm"
                style={{ width: "100%", textAlign: "left" }}
                onClick={() => setOuvert(creneau.rdv!)}
              >
                <div className="t">{creneau.heure}</div>
                <div className="who">
                  <b>
                    {creneau.patient}
                    {creneau.lieu === "domicile" && " 🏠"}
                  </b>
                  <small>
                    {creneau.motif}
                    {creneau.lieu === "domicile" && ` · À domicile : ${creneau.adresseDomicile}`}
                  </small>
                </div>
                <span className={`badge ${classeBadge}`} style={{ marginLeft: "auto" }}>
                  {libelleStatut(etat)}
                </span>
              </button>
            );
          })}
          {chargement ? (
            <>
              <Squelette className="mt-2 h-[58px] rounded-xl" />
              <Squelette className="mt-2 h-[58px] rounded-xl" />
              <Squelette className="mt-2 h-[58px] rounded-xl" />
              <Squelette className="mt-2 h-[58px] rounded-xl" />
            </>
          ) : creneaux.length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              {messageVide}
            </p>
          ) : null}
        </div>
      </div>

      {/* ===== Version web ===== */}
      <div className="hidden md:block">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[21px] font-extrabold tracking-[-0.3px]">Mon agenda</h2>
            <small className="text-[13px] text-muted">
              {vue === "semaine" ? (
                <>
                  {capitaliser(formatPlageSemaine(debutSemaine))}
                  {" · "}
                  <b className="font-bold text-ink">{totalSemaine}</b> RDV cette semaine
                </>
              ) : (
                <>
                  {capitaliser(formatDateLongue(dateISO))}
                  {dateISO === aujourdhui && " · aujourd’hui"}
                </>
              )}
            </small>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/espace-medecin/nouveau-rdv"
              className="pointer-coarse:py-[13px] rounded-[9px] bg-teal px-[14px] py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-teal-hover"
            >
              + Nouveau RDV
            </Link>
            <button type="button" onClick={() => setExporter(true)} className={BTN_BARRE}>
              ⤓ Exporter
            </button>
          </div>
        </div>

        {/* ---- Le jour en un coup d'œil (au-dessus de la navigation) ---- */}
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tuile(reserves.length, "Rendez-vous du jour", "text-blue")}
          {tuile(aConfirmer, "En attente", "text-amber")}
          {tuile(aDomicile, "À domicile", "text-green")}
          {tuile(libres, "Créneaux libres", "text-teal")}
        </div>

        {/* ---- Navigation ---- */}
        <div className="mb-4 rounded-2xl border border-line bg-white p-[14px]">
          {barreSemaine}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => decaler(-1)} className={BTN_BARRE}>
              ‹ Hier
            </button>
            <button
              type="button"
              onClick={() => setDateISO(aujourdhui)}
              aria-current={dateISO === aujourdhui ? "date" : undefined}
              className={
                dateISO === aujourdhui
                  ? "rounded-[9px] border-[1.5px] border-teal bg-teal-soft px-[14px] py-2 text-[12.5px] font-bold text-blue"
                  : BTN_BARRE
              }
            >
              Aujourd’hui
            </button>
            <button type="button" onClick={() => decaler(1)} className={BTN_BARRE}>
              Demain ›
            </button>
            <label className="ml-auto flex items-center gap-2 text-[11.5px] font-bold text-muted">
              Aller au
              <input
                type="date"
                value={dateISO}
                onChange={(e) => e.target.value && setDateISO(e.target.value)}
                aria-label="Aller à une date"
                className="rounded-[9px] border-[1.5px] border-line bg-white px-2.5 py-1.5 text-[12.5px] font-bold text-blue outline-none focus:border-teal"
              />
            </label>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          {(
            [
              ["semaine", "Vue semaine", vue === "semaine"],
              ["jour-tout", "Toute la journée", vue === "jour" && !seulementRdv],
              ["jour-rdv", "Rendez-vous seulement", vue === "jour" && seulementRdv],
            ] as [string, string, boolean][]
          ).map(([cle, libelle, actif]) => (
            <button
              key={cle}
              type="button"
              aria-pressed={actif}
              onClick={() => {
                if (cle === "semaine") {
                  setVue("semaine");
                } else {
                  setVue("jour");
                  setSeulementRdv(cle === "jour-rdv");
                }
              }}
              className={`rounded-[9px] border-[1.5px] px-3 py-1.5 text-[12px] font-bold transition-colors ${
                actif
                  ? "border-teal bg-teal-soft text-blue"
                  : "border-line bg-white text-muted hover:bg-bg"
              }`}
            >
              {libelle}
            </button>
          ))}

          {/* Masquer le week-end — seulement s'il est fermé et en vue semaine. */}
          {vue === "semaine" && weekendFerme && (
            <button
              type="button"
              aria-pressed={masquerWeekend}
              onClick={() => setMasquerWeekend((v) => !v)}
              className={`rounded-[9px] border-[1.5px] px-3 py-1.5 text-[12px] font-bold transition-colors ${
                masquerWeekend
                  ? "border-teal bg-teal-soft text-blue"
                  : "border-line bg-white text-muted hover:bg-bg"
              }`}
            >
              {masquerWeekend ? "Afficher le week-end" : "Masquer le week-end"}
            </button>
          )}

          {/* Légende des couleurs (vue semaine) */}
          {vue === "semaine" ? (
            <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-[11px] w-[11px] rounded-[3px] border-l-[3px] border-teal bg-teal-soft" />
                Confirmé
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-[11px] w-[11px] rounded-[3px] border-l-[3px] border-amber bg-amber-soft" />
                En attente
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="inline-block h-[11px] w-[11px] rounded-[3px] border-l-[3px] border-green bg-green-soft" />
                À domicile 🏠
              </span>
            </div>
          ) : (
            <span className="ml-auto text-[11.5px] text-muted">
              Cliquez un rendez-vous pour son détail, un créneau libre pour en poser un.
            </span>
          )}
        </div>

        {vue === "semaine" ? (
          chargement ? (
            <div className="overflow-hidden rounded-2xl border border-line bg-white">
              <div className="grid gap-px">
                {Array.from({ length: 8 }, (_, i) => (
                  <Squelette key={i} className="h-[52px] rounded-none" />
                ))}
              </div>
            </div>
          ) : (
            grilleSemaine
          )
        ) : (
          <div className="overflow-hidden rounded-2xl border border-line bg-white">
            {!chargement && creneaux.map(ligneWeb)}
            {chargement ? (
              <div className="grid gap-px">
                {Array.from({ length: 6 }, (_, i) => (
                  <Squelette key={i} className="h-[56px] rounded-none" />
                ))}
              </div>
            ) : creneaux.length === 0 ? (
              <p className="px-5 py-[14px] text-[13px] text-muted">{messageVide}</p>
            ) : null}
          </div>
        )}
      </div>

      {ouvert && (
        <DetailRdv rdv={ouvert} onFermer={() => setOuvert(null)} apres={recharger} />
      )}
      {exporter && <ExporterAgenda dateISO={dateISO} onFermer={() => setExporter(false)} />}
    </MedecinShell>
  );
}
