"use client";

import { useMemo, useState } from "react";
import Dialogue from "@/components/site/Dialogue";
import {
  JOURS_COURTS,
  MOIS_COURTS,
  capitaliser,
  depuisISO,
  formatDateLongue,
  versISO,
} from "@/lib/dates";
import {
  type MedecinRattache,
  type RdvAgendaEtablissement,
  useAgendaEtablissement,
} from "@/lib/etablissement";
import { Squelette } from "@/components/ui/Squelette";

/*
 * Agenda de l'établissement — la semaine (lundi → dimanche) de TOUS ses
 * médecins, sur un seul écran.
 *
 * Trois partis pris qui commandent la forme :
 *
 *   1. ANONYME. L'établissement voit la charge, pas la patientèle : aucun
 *      nom de patient n'apparaît (c'est la RLS de `rendez_vous`, et la RPC
 *      0100 ne les rend pas). Un bloc dit QUI (le médecin), QUAND et DANS
 *      QUEL ÉTAT — jamais avec qui.
 *   2. PLUSIEURS MÉDECINS À LA MÊME HEURE. Les rendez-vous qui se
 *      chevauchent un même jour se partagent la largeur de la colonne en
 *      sous-colonnes côte à côte (algorithme d'intervalles), chacune gardant
 *      la couleur de son médecin. On distingue donc quatre rendez-vous
 *      simultanés d'un coup d'œil.
 *   3. UNE COULEUR PAR MÉDECIN, qui sert aussi de FILTRE. La légende est
 *      cliquable ; décocher un médecin le retire de la grille. Filtres de
 *      statut et navigation de semaine complètent.
 *
 * Web : grille horaire à blocs positionnés à l'heure réelle. Mobile : la
 * grille sept colonnes est illisible sur un téléphone, on bascule sur la
 * JOURNÉE choisie (sélecteur de jours + liste).
 */

/** Durée d'affichage d'un rendez-vous : la base ne porte pas de durée. */
const DUREE_MIN = 30;
/** Hauteur d'un pas de 30 min dans la grille web. */
const RANGEE_H = 42;

/** « HH:MM(:SS) » → minutes depuis minuit. */
const minutesDe = (heure: string) => {
  const [h, m] = heure.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
};
const versHeure = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Lundi de la semaine contenant `iso`. */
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
/** « 22 – 28 déc. 2026 », ou « 30 nov. – 6 déc. 2026 » à cheval sur deux mois. */
function formatPlageSemaine(debut: Date): string {
  const fin = decalerDate(debut, 6);
  const memeMois =
    debut.getFullYear() === fin.getFullYear() && debut.getMonth() === fin.getMonth();
  if (memeMois) {
    return `${debut.getDate()} – ${fin.getDate()} ${MOIS_COURTS[fin.getMonth()]}. ${fin.getFullYear()}`;
  }
  const g = `${debut.getDate()} ${MOIS_COURTS[debut.getMonth()]}.`;
  const d = `${fin.getDate()} ${MOIS_COURTS[fin.getMonth()]}. ${fin.getFullYear()}`;
  return `${g} – ${d}`;
}

/** Palette solide, assignée par ordre des médecins rattachés (stable). */
const COULEURS_MEDECIN = [
  { bord: "#2E9CCA", fond: "#E8F4FA", texte: "#15506B" },
  { bord: "#6C5CE7", fond: "#ECEAFB", texte: "#39269C" },
  { bord: "#E08E45", fond: "#FBF0E3", texte: "#8A4B12" },
  { bord: "#16A085", fond: "#E3F3EF", texte: "#0E6655" },
  { bord: "#C0392B", fond: "#FBE8E6", texte: "#7B241C" },
  { bord: "#2D76C9", fond: "#E7F0FB", texte: "#1B4C87" },
  { bord: "#B4458E", fond: "#FAE8F4", texte: "#7A2E60" },
  { bord: "#5B8C2A", fond: "#EFF5E4", texte: "#3C5C1B" },
] as const;

/** Libellé + couleurs des statuts affichés dans l'agenda. */
const STATUTS: Record<
  RdvAgendaEtablissement["statut"],
  { t: string; pastille: string; point: string }
> = {
  en_attente: { t: "En attente", pastille: "bg-amber-soft text-amber", point: "#D98A1F" },
  confirme: { t: "Confirmé", pastille: "bg-green-soft text-green", point: "#16A085" },
  present: { t: "Présent", pastille: "bg-teal-soft text-teal", point: "#2E9CCA" },
  honore: { t: "Honoré", pastille: "bg-green-soft text-green", point: "#0E6655" },
  absent: { t: "Non honoré", pastille: "bg-red-soft text-red", point: "#C0392B" },
  expiree: { t: "Expirée", pastille: "bg-bg text-muted", point: "#9AA8B2" },
};
const ORDRE_STATUTS: RdvAgendaEtablissement["statut"][] = [
  "confirme",
  "en_attente",
  "present",
  "honore",
  "absent",
  "expiree",
];

/** Un rendez-vous enrichi de sa géométrie dans une colonne-jour. */
interface Place {
  rdv: RdvAgendaEtablissement;
  debut: number;
  col: number;
  cols: number;
}

/**
 * Agence les rendez-vous d'une journée en sous-colonnes : deux rendez-vous
 * qui se chevauchent ne partagent jamais la même colonne, et un amas de N
 * rendez-vous simultanés se partage N colonnes de largeur égale.
 */
function agencer(rdvs: RdvAgendaEtablissement[]): Place[] {
  const tries = [...rdvs]
    .map((rdv) => ({ rdv, debut: minutesDe(rdv.heure), fin: minutesDe(rdv.heure) + DUREE_MIN }))
    .sort((a, b) => a.debut - b.debut || a.fin - b.fin);

  const out: Place[] = [];
  let amas: { rdv: RdvAgendaEtablissement; debut: number; fin: number; col: number }[] = [];
  let finsColonnes: number[] = [];
  let finAmas = -Infinity;

  const vider = () => {
    const cols = finsColonnes.length;
    for (const e of amas) out.push({ rdv: e.rdv, debut: e.debut, col: e.col, cols });
    amas = [];
    finsColonnes = [];
    finAmas = -Infinity;
  };

  for (const it of tries) {
    if (amas.length && it.debut >= finAmas) vider();
    let col = finsColonnes.findIndex((f) => f <= it.debut);
    if (col === -1) {
      col = finsColonnes.length;
      finsColonnes.push(it.fin);
    } else {
      finsColonnes[col] = it.fin;
    }
    amas.push({ rdv: it.rdv, debut: it.debut, fin: it.fin, col });
    finAmas = Math.max(finAmas, it.fin);
  }
  if (amas.length) vider();
  return out;
}

export default function AgendaEtablissement({
  etabId,
  medecins,
  chargementMedecins,
}: {
  etabId: string | undefined;
  medecins: MedecinRattache[];
  chargementMedecins: boolean;
}) {
  const aujourdhui = versISO(new Date());
  const [dateISO, setDateISO] = useState(aujourdhui);
  const [medecinsCaches, setMedecinsCaches] = useState<Set<string>>(new Set());
  const [statutsCaches, setStatutsCaches] = useState<Set<string>>(new Set());
  const [ouvert, setOuvert] = useState<RdvAgendaEtablissement | null>(null);

  const debutSemaine = lundi(dateISO);
  /* La liste des sept jours se recrée à chaque rendu, mais `du`/`au` passés au
     hook sont des chaînes comparées par valeur : la requête ne repart qu'au
     vrai changement de semaine. */
  const semaine = Array.from({ length: 7 }, (_, i) => versISO(decalerDate(debutSemaine, i)));
  const { rdvs, chargement } = useAgendaEtablissement(etabId, semaine[0], semaine[6]);

  const couleur = useMemo(() => {
    const map = new Map<string, (typeof COULEURS_MEDECIN)[number]>();
    medecins.forEach((m, i) => map.set(m.id, COULEURS_MEDECIN[i % COULEURS_MEDECIN.length]));
    return map;
  }, [medecins]);
  const couleurDe = (id: string) => couleur.get(id) ?? COULEURS_MEDECIN[0];
  const medecinDe = (id: string) => medecins.find((m) => m.id === id);
  const nomCourt = (id: string) => {
    const m = medecinDe(id);
    if (!m) return "Médecin";
    // « Dr Mamadou Diallo » → « Dr Diallo » : le nom de famille suffit en colonne.
    const mots = m.nom.split(/\s+/);
    return mots.length >= 3 ? `${mots[0]} ${mots[mots.length - 1]}` : m.nom;
  };

  const visible = (r: RdvAgendaEtablissement) =>
    !medecinsCaches.has(r.medecinId) && !statutsCaches.has(r.statut);
  const rdvsVisibles = rdvs.filter(visible);

  /* Fenêtre horaire : calée sur les rendez-vous de la semaine (tous, pas
     seulement les visibles, pour que la grille ne saute pas quand on filtre),
     bornée à 6h–22h, avec un repli 8h–18h quand la semaine est vide. */
  const { debutMin, lignes } = useMemo(() => {
    let dbut = 8 * 60;
    let fin = 18 * 60;
    if (rdvs.length) {
      dbut = Math.min(...rdvs.map((r) => minutesDe(r.heure)));
      fin = Math.max(...rdvs.map((r) => minutesDe(r.heure) + DUREE_MIN));
    }
    dbut = Math.max(Math.floor(dbut / 60) * 60, 6 * 60);
    fin = Math.min(Math.ceil(fin / 30) * 30, 22 * 60);
    if (fin <= dbut) fin = dbut + 60;
    const l: number[] = [];
    for (let m = dbut; m < fin; m += 30) l.push(m);
    return { debutMin: dbut, lignes: l };
  }, [rdvs]);

  const nbRdvJour = (iso: string) => rdvs.filter((r) => r.date === iso).length;
  const totalSemaine = rdvsVisibles.length;

  function decaler(jours: number) {
    setDateISO(versISO(decalerDate(depuisISO(dateISO), jours)));
  }
  const toggle = (set: Set<string>, cle: string, maj: (s: Set<string>) => void) => {
    const copie = new Set(set);
    if (copie.has(cle)) copie.delete(cle);
    else copie.add(cle);
    maj(copie);
  };

  /* ===== Barre de navigation de semaine (partagée) ===== */
  const barreNav = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => decaler(-7)}
          aria-label="Semaine précédente"
          className="rounded-[9px] border-[1.5px] border-line bg-white px-2.5 py-1.5 text-[13px] font-bold text-blue transition-colors hover:bg-bg"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => setDateISO(aujourdhui)}
          className="rounded-[9px] border-[1.5px] border-line bg-white px-3 py-1.5 text-[12px] font-bold text-blue transition-colors hover:bg-bg"
        >
          Aujourd’hui
        </button>
        <button
          type="button"
          onClick={() => decaler(7)}
          aria-label="Semaine suivante"
          className="rounded-[9px] border-[1.5px] border-line bg-white px-2.5 py-1.5 text-[13px] font-bold text-blue transition-colors hover:bg-bg"
        >
          ›
        </button>
        <span className="ml-1 text-[13px] font-extrabold capitalize">
          {formatPlageSemaine(debutSemaine)}
        </span>
      </div>
      <label className="flex items-center gap-1.5 text-[11.5px] font-semibold text-muted">
        Aller au
        <input
          type="date"
          value={dateISO}
          onChange={(e) => e.target.value && setDateISO(e.target.value)}
          className="rounded-[9px] border-[1.5px] border-line bg-white px-2 py-1 text-[12px] font-bold text-ink"
        />
      </label>
    </div>
  );

  /* ===== Légende-filtre des médecins ===== */
  const legendeMedecins =
    medecins.length === 0 ? null : (
      <div className="flex flex-wrap items-center gap-1.5">
        {medecins.map((m) => {
          const c = couleurDe(m.id);
          const actif = !medecinsCaches.has(m.id);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => toggle(medecinsCaches, m.id, setMedecinsCaches)}
              aria-pressed={actif}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-bold transition-colors ${
                actif ? "border-line bg-white text-ink" : "border-line bg-bg text-muted line-through"
              }`}
            >
              <span
                aria-hidden
                className="h-2.5 w-2.5 flex-none rounded-full"
                style={{ background: actif ? c.bord : "transparent", border: `1.5px solid ${c.bord}` }}
              />
              {nomCourt(m.id)}
            </button>
          );
        })}
      </div>
    );

  /* ===== Chips de statut ===== */
  const chipsStatut = (
    <div className="flex flex-wrap items-center gap-1.5">
      {ORDRE_STATUTS.map((s) => {
        const actif = !statutsCaches.has(s);
        return (
          <button
            key={s}
            type="button"
            onClick={() => toggle(statutsCaches, s, setStatutsCaches)}
            aria-pressed={actif}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-bold transition-colors ${
              actif ? "border-line bg-white text-ink" : "border-line bg-bg text-muted line-through"
            }`}
          >
            <span
              aria-hidden
              className="h-2 w-2 flex-none rounded-full"
              style={{ background: STATUTS[s].point }}
            />
            {STATUTS[s].t}
          </button>
        );
      })}
    </div>
  );

  /* ===== Un bloc de rendez-vous (grille web) ===== */
  const blocWeb = (p: Place) => {
    const c = couleurDe(p.rdv.medecinId);
    const st = STATUTS[p.rdv.statut];
    const compact = p.cols >= 3;
    const larg = `calc(${100 / p.cols}% - 3px)`;
    const gauche = `calc(${(p.col / p.cols) * 100}%)`;
    return (
      <button
        key={p.rdv.id}
        type="button"
        onClick={() => setOuvert(p.rdv)}
        title={`${medecinDe(p.rdv.medecinId)?.nom ?? "Médecin"} · ${versHeure(p.debut)} · ${st.t}`}
        className="absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-left transition-transform hover:z-10 hover:scale-[1.02]"
        style={{
          top: ((p.debut - debutMin) / 30) * RANGEE_H + 1,
          height: (DUREE_MIN / 30) * RANGEE_H - 2,
          left: gauche,
          width: larg,
          background: c.fond,
          borderLeftColor: c.bord,
          color: c.texte,
        }}
      >
        <span className="flex items-center gap-1 text-[10.5px] font-extrabold leading-tight">
          <span
            aria-hidden
            className="h-1.5 w-1.5 flex-none rounded-full"
            style={{ background: st.point }}
          />
          <span className="truncate">
            {versHeure(p.debut)}
            {!compact && ` · ${nomCourt(p.rdv.medecinId)}`}
          </span>
        </span>
        {!compact ? (
          <span className="block truncate text-[9.5px] font-semibold leading-tight opacity-80">
            {st.t}
          </span>
        ) : (
          <span className="block truncate text-[9px] font-bold leading-tight">
            {medecinDe(p.rdv.medecinId)?.initiales}
          </span>
        )}
      </button>
    );
  };

  /* ===== Grille semaine (web) ===== */
  const grilleWeb = (
    <div className="hidden overflow-auto rounded-xl border border-line md:block" style={{ maxHeight: "68vh" }}>
      <div className="flex min-w-[720px]">
        {/* Gouttière des heures (collante à gauche) */}
        <div className="sticky left-0 z-20 w-12 flex-none bg-white">
          <div className="h-[46px] border-b border-r border-line" />
          {lignes.map((m) => (
            <div
              key={m}
              style={{ height: RANGEE_H }}
              className="border-r border-line pr-1.5 pt-0.5 text-right text-[10px] font-bold text-muted"
            >
              {m % 60 === 0 ? versHeure(m) : ""}
            </div>
          ))}
        </div>
        {/* Sept colonnes-jours */}
        {semaine.map((iso) => {
          const jour = depuisISO(iso);
          const estAuj = iso === aujourdhui;
          const places = agencer(rdvsVisibles.filter((r) => r.date === iso));
          return (
            <div key={iso} className="min-w-[92px] flex-1 border-l border-line">
              <div
                className={`sticky top-0 z-10 flex h-[46px] flex-col items-center justify-center border-b border-line ${
                  estAuj ? "bg-teal-soft" : "bg-white"
                }`}
              >
                <span
                  className={`text-[10px] font-bold uppercase tracking-wide ${estAuj ? "text-teal" : "text-muted"}`}
                >
                  {JOURS_COURTS[jour.getDay()]}
                </span>
                <span className={`text-[15px] font-extrabold leading-tight ${estAuj ? "text-blue" : "text-ink"}`}>
                  {jour.getDate()}
                </span>
              </div>
              <div className="relative" style={{ height: lignes.length * RANGEE_H }}>
                {lignes.map((m, i) => (
                  <div
                    key={m}
                    style={{ top: i * RANGEE_H, height: RANGEE_H }}
                    className={`absolute inset-x-0 ${m % 60 === 0 ? "border-t border-line" : "border-t border-line/40"}`}
                  />
                ))}
                {places.map(blocWeb)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  /* ===== Vue jour (mobile) ===== */
  const bandeJours = (
    <div className="flex snap-x gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {semaine.map((iso) => {
        const jour = depuisISO(iso);
        const choisi = iso === dateISO;
        const estAuj = iso === aujourdhui;
        const n = nbRdvJour(iso);
        return (
          <button
            key={iso}
            type="button"
            onClick={() => setDateISO(iso)}
            aria-current={choisi ? "date" : undefined}
            className={`flex min-w-[52px] flex-1 snap-center flex-col items-center rounded-[11px] border-[1.5px] px-1 py-1.5 text-center transition-colors ${
              choisi
                ? "border-teal bg-teal text-white"
                : estAuj
                  ? "border-teal bg-teal-soft text-blue"
                  : "border-line bg-white text-muted"
            }`}
          >
            <span className="text-[9.5px] font-bold uppercase tracking-wide opacity-80">
              {JOURS_COURTS[jour.getDay()]}
            </span>
            <span className="text-[15px] font-extrabold leading-tight">{jour.getDate()}</span>
            <span className={`text-[9.5px] font-bold ${n === 0 ? "opacity-40" : choisi ? "" : "text-teal"}`}>
              {n === 0 ? "—" : `${n}`}
            </span>
          </button>
        );
      })}
    </div>
  );

  const rdvsDuJour = rdvsVisibles
    .filter((r) => r.date === dateISO)
    .sort((a, b) => minutesDe(a.heure) - minutesDe(b.heure));

  const listeJour = (
    <div className="mt-3 md:hidden">
      {chargement ? (
        <div className="space-y-2">
          <Squelette className="h-14 rounded-xl" />
          <Squelette className="h-14 rounded-xl" />
        </div>
      ) : rdvsDuJour.length === 0 ? (
        <p className="rounded-xl border border-line bg-white px-4 py-6 text-center text-[13px] text-muted">
          Aucun rendez-vous {dateISO === aujourdhui ? "aujourd’hui" : "ce jour-là"}.
        </p>
      ) : (
        <div className="space-y-2">
          {rdvsDuJour.map((r) => {
            const c = couleurDe(r.medecinId);
            const st = STATUTS[r.statut];
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setOuvert(r)}
                className="flex w-full items-center gap-3 rounded-xl border border-line bg-white p-[11px] text-left"
                style={{ borderLeft: `4px solid ${c.bord}` }}
              >
                <span
                  className="flex-none rounded-[9px] px-[10px] py-[7px] text-[12.5px] font-extrabold"
                  style={{ background: c.fond, color: c.texte }}
                >
                  {r.heure.slice(0, 5)}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13.5px]">{medecinDe(r.medecinId)?.nom ?? "Médecin"}</b>
                  <small className="text-xs text-muted">{medecinDe(r.medecinId)?.specialite}</small>
                </span>
                <span className={`flex-none rounded-lg px-[9px] py-1 text-[11px] font-bold ${st.pastille}`}>
                  {st.t}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const vide = !chargement && !chargementMedecins && rdvs.length === 0;

  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-extrabold">Agenda de l’établissement</h3>
        <span className="text-[11.5px] font-semibold text-muted">
          {chargement ? "…" : `${totalSemaine} rendez-vous cette semaine`}
        </span>
      </div>
      <p className="mb-3 text-[11.5px] text-muted">
        Tous les médecins, lundi au dimanche. Les noms des patients ne sont pas visibles : un
        rendez-vous appartient au médecin et à son patient.
      </p>

      <div className="space-y-2.5">
        {barreNav}
        {/* Grand écran : les filtres en clair, à plat. */}
        <div className="hidden space-y-2.5 lg:block">
          {chargementMedecins ? <Squelette className="h-7 w-64 rounded-full" /> : legendeMedecins}
          {chipsStatut}
        </div>
        {/* Mobile / tablette : deux listes déroulantes compactes, pour ne pas
            empiler une dizaine de pastilles au-dessus de l'agenda. */}
        <div className="flex flex-wrap gap-2 lg:hidden">
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[12px] font-bold text-ink [&::-webkit-details-marker]:hidden">
              Médecins
              <span className="text-muted">
                {medecins.length - medecinsCaches.size}/{medecins.length}
              </span>
              <span aria-hidden className="text-muted">▾</span>
            </summary>
            <div className="absolute left-0 z-20 mt-1 max-w-[82vw] rounded-xl border border-line bg-white p-2.5 shadow-lg">
              {chargementMedecins ? <Squelette className="h-7 w-40 rounded-full" /> : legendeMedecins}
            </div>
          </details>
          <details className="relative">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[12px] font-bold text-ink [&::-webkit-details-marker]:hidden">
              Statuts
              <span className="text-muted">
                {ORDRE_STATUTS.length - statutsCaches.size}/{ORDRE_STATUTS.length}
              </span>
              <span aria-hidden className="text-muted">▾</span>
            </summary>
            <div className="absolute left-0 z-20 mt-1 max-w-[82vw] rounded-xl border border-line bg-white p-2.5 shadow-lg">
              {chipsStatut}
            </div>
          </details>
        </div>
      </div>

      <div className="mt-3">
        {chargement ? (
          <Squelette className="hidden h-64 rounded-xl md:block" />
        ) : vide ? (
          <p className="rounded-xl border border-line bg-bg px-4 py-8 text-center text-[13px] text-muted">
            {medecins.length === 0
              ? "Aucun médecin rattaché : l’agenda se remplira dès qu’un médecin rejoindra l’établissement."
              : "Aucun rendez-vous cette semaine pour vos médecins."}
          </p>
        ) : (
          grilleWeb
        )}
      </div>

      {/* Mobile : le sélecteur de jour reste utile même vide. */}
      <div className="mt-3 md:hidden">{bandeJours}</div>
      {listeJour}

      {ouvert && (
        <Dialogue
          titre={medecinDe(ouvert.medecinId)?.nom ?? "Rendez-vous"}
          sousTitre={medecinDe(ouvert.medecinId)?.specialite}
          icone={
            <span
              aria-hidden
              className="inline-block h-3.5 w-3.5 rounded-full"
              style={{ background: couleurDe(ouvert.medecinId).bord }}
            />
          }
          onFermer={() => setOuvert(null)}
        >
          <div className="space-y-3 p-4 text-[13.5px]">
            <div className="flex items-center justify-between">
              <span className="text-muted">Date</span>
              <b>{capitaliser(formatDateLongue(ouvert.date))}</b>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Heure</span>
              <b>{ouvert.heure.slice(0, 5)}</b>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted">Statut</span>
              <span className={`rounded-lg px-[10px] py-1 text-[11.5px] font-bold ${STATUTS[ouvert.statut].pastille}`}>
                {STATUTS[ouvert.statut].t}
              </span>
            </div>
            <p className="rounded-xl bg-bg px-3 py-2.5 text-[12px] leading-relaxed text-muted">
              L’identité du patient n’est pas visible depuis l’espace établissement : le
              rendez-vous appartient au médecin et à son patient.
            </p>
          </div>
        </Dialogue>
      )}
    </div>
  );
}
