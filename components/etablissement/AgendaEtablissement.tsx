"use client";

import { useMemo, useState } from "react";
import { Attente, Bouton, BoutonIcone, Carte, EtatErreur, EtatVide, Message, Statut, type Ton } from "@/components/vitalis/base";
import { Fenetre } from "@/components/vitalis/fenetres";
import { Popover } from "@/components/vitalis/flottants";
import {
  Calendar, CalendarCheck, CalendarX, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleHelp, Clock, LogOut, Megaphone, Stethoscope, UserCheck, UserX, type Icone,
} from "@/components/vitalis/icones";
import {
  JOURS_COURTS, MOIS_COURTS, capitaliser, depuisISO, formatDateLongue, versISO,
} from "@/lib/dates";
import { type MedecinRattache, type RdvAgendaEtablissement, useAgendaEtablissement } from "@/lib/etablissement";

/*
 * Agenda de l'établissement : la semaine (lundi → dimanche) de TOUS ses
 * médecins, sur un seul écran.
 *
 *   1. ANONYME. L'établissement voit la charge, pas la patientèle : aucun nom
 *      de patient n'apparaît (RLS de `rendez_vous`, RPC 0100). Un bloc dit
 *      QUI (le médecin), QUAND et DANS QUEL ÉTAT, jamais avec qui.
 *   2. PLUSIEURS MÉDECINS À LA MÊME HEURE. Les rendez-vous qui se chevauchent
 *      se partagent la largeur du jour en sous-colonnes.
 *   3. UNE COULEUR PAR MÉDECIN (`--serie-1` à `--serie-8`), qui sert aussi de
 *      FILTRE : la légende est cliquable.
 *
 * À partir de 768 px, une grille horaire. En dessous, sept colonnes seraient
 * illisibles : la journée choisie s'affiche en liste.
 */

/** Durée d'affichage d'un rendez-vous : la base ne porte pas de durée. */
const DUREE_MIN = 30;
/** Hauteur de 30 minutes dans la grille : deux lignes de texte. */
const RANGEE_H = 44;
const NB_COULEURS = 8;

type StatutRdv = RdvAgendaEtablissement["statut"];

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

interface Apparence { mot: string; ton: Ton; icone: Icone }
const STATUTS: Record<StatutRdv, Apparence> = {
  confirme: { mot: "Confirmé", ton: "succes", icone: CircleCheck },
  en_attente: { mot: "En attente", ton: "attente", icone: Clock },
  present: { mot: "Présent", ton: "info", icone: UserCheck },
  honore: { mot: "Honoré", ton: "succes", icone: CalendarCheck },
  absent: { mot: "Non honoré", ton: "danger", icone: UserX },
  expiree: { mot: "Expirée", ton: "neutre", icone: CalendarX },
  appele: { mot: "Appelé", ton: "info", icone: Megaphone },
  en_consultation: { mot: "En consultation", ton: "info", icone: Stethoscope },
  parti: { mot: "Parti", ton: "neutre", icone: LogOut },
};
/** Un statut que cette version ne connaît pas ne doit jamais fermer l'agenda. */
const apparence = (s: StatutRdv): Apparence => STATUTS[s] ?? { mot: "Autre", ton: "neutre", icone: CircleHelp };
/** Ceux-là ne se montrent en filtre que s'ils existent dans la semaine. */
const OCCASIONNELS: StatutRdv[] = ["expiree", "appele", "en_consultation", "parti"];
const ORDRE_STATUTS = Object.keys(STATUTS) as StatutRdv[];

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
  erreurMedecins,
}: {
  etabId: string;
  medecins: MedecinRattache[];
  chargementMedecins: boolean;
  erreurMedecins: boolean;
}) {
  const aujourdhui = versISO(new Date());
  const [dateISO, setDateISO] = useState(aujourdhui);
  const [medecinsCaches, setMedecinsCaches] = useState<ReadonlySet<string>>(new Set());
  const [statutsCaches, setStatutsCaches] = useState<ReadonlySet<string>>(new Set());
  const [ouvert, setOuvert] = useState<RdvAgendaEtablissement | null>(null);

  const debutSemaine = lundi(dateISO);
  /* La liste des sept jours se recrée à chaque rendu, mais `du`/`au` passés au
     hook sont des chaînes comparées par valeur : la requête ne repart qu'au
     vrai changement de semaine. */
  const semaine = Array.from({ length: 7 }, (_, i) => versISO(decalerDate(debutSemaine, i)));
  const { rdvs, chargement, erreur, recharger } = useAgendaEtablissement(etabId, semaine[0], semaine[6]);

  const medecinDe = (id: string) => medecins.find((m) => m.id === id);
  /** Rang de couleur, par ordre des médecins rattachés. */
  const couleurDe = (id: string) => (Math.max(0, medecins.findIndex((m) => m.id === id)) % NB_COULEURS) + 1;
  const nomDe = (id: string) => medecinDe(id)?.nom ?? "Médecin";
  /** « Dr Mamadou Diallo » → « Dr Diallo » : le nom de famille suffit en colonne. */
  const nomCourt = (id: string) => {
    const mots = nomDe(id).split(/\s+/);
    return mots.length >= 3 ? `${mots[0]} ${mots[mots.length - 1]}` : nomDe(id);
  };

  const rdvsVisibles = rdvs.filter((r) => !medecinsCaches.has(r.medecinId) && !statutsCaches.has(r.statut));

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

  const decaler = (jours: number) => setDateISO(versISO(decalerDate(depuisISO(dateISO), jours)));
  const basculer = (set: ReadonlySet<string>, cle: string) => {
    const copie = new Set(set);
    if (!copie.delete(cle)) copie.add(cle);
    return copie;
  };

  // « Expirée » reste rare : son filtre n'apparaît que si la semaine en compte.
  const statuts = ORDRE_STATUTS.filter((s) => !OCCASIONNELS.includes(s) || rdvs.some((r) => r.statut === s));

  const filtreMedecins = medecins.map((m) => (
    <button
      key={m.id} type="button" className="vt-puce" aria-pressed={!medecinsCaches.has(m.id)} data-serie={couleurDe(m.id)}
      onClick={() => setMedecinsCaches(basculer(medecinsCaches, m.id))}
    >
      <i aria-hidden="true" />
      {nomCourt(m.id)}
    </button>
  ));
  const filtreStatuts = statuts.map((s) => {
    const { mot, icone: Pictogramme } = apparence(s);
    return (
      <button
        key={s} type="button" className="vt-puce" aria-pressed={!statutsCaches.has(s)}
        onClick={() => setStatutsCaches(basculer(statutsCaches, s))}
      >
        <Pictogramme taille={14} />
        {mot}
      </button>
    );
  });
  const filtres = [
    { nom: "Médecins", contenu: filtreMedecins, total: medecins.length, caches: medecins.filter((m) => medecinsCaches.has(m.id)).length },
    { nom: "Statuts", contenu: filtreStatuts, total: statuts.length, caches: statuts.filter((s) => statutsCaches.has(s)).length },
  ].filter((f) => f.total > 0);

  const bloc = ({ rdv, debut, col, cols }: Place) => {
    const { mot, icone: Pictogramme } = apparence(rdv.statut);
    return (
      <button
        key={rdv.id} type="button" className="vt-agenda-rdv" data-serie={couleurDe(rdv.medecinId)} onClick={() => setOuvert(rdv)}
        aria-label={`${nomDe(rdv.medecinId)}, ${versHeure(debut)}, ${mot}`}
        data-infobulle={`${nomDe(rdv.medecinId)} · ${versHeure(debut)} · ${mot}`}
        style={{
          top: ((debut - debutMin) / 30) * RANGEE_H + 1,
          height: (DUREE_MIN / 30) * RANGEE_H - 2,
          left: `${(col / cols) * 100}%`,
          width: `calc(${100 / cols}% - 2px)`,
        }}
      >
        {cols === 1 ? (
          <>
            <span><b>{versHeure(debut)}</b> {nomCourt(rdv.medecinId)}</span>
            <span><Pictogramme taille={12} trait={2} />{mot}</span>
          </>
        ) : cols === 2 ? (
          <>
            <span><Pictogramme taille={12} trait={2} /><b>{versHeure(debut)}</b></span>
            <span>{nomCourt(rdv.medecinId)}</span>
          </>
        ) : (
          // Trop étroit pour l'heure, que la position donne déjà.
          <>
            <b>{medecinDe(rdv.medecinId)?.initiales ?? "?"}</b>
            <Pictogramme taille={12} trait={2} />
          </>
        )}
      </button>
    );
  };

  const grille = (
    <div className="vt-agenda" tabIndex={0} role="region" aria-label="Grille de la semaine">
      <div className="vt-agenda-heures" aria-hidden="true">
        <div className="vt-agenda-tete" />
        {lignes.map((m) => <div key={m} style={{ height: RANGEE_H }}>{m % 60 === 0 && versHeure(m)}</div>)}
      </div>
      {semaine.map((iso) => {
        const jour = depuisISO(iso);
        return (
          <section key={iso} className="vt-agenda-jour" aria-label={capitaliser(formatDateLongue(iso))}>
            <div className="vt-agenda-tete" aria-current={iso === aujourdhui ? "date" : undefined}>
              <span>{JOURS_COURTS[jour.getDay()]}</span>
              <b>{jour.getDate()}</b>
            </div>
            <div className="vt-agenda-piste" style={{ height: lignes.length * RANGEE_H, backgroundSize: `100% ${RANGEE_H * 2}px` }}>
              {agencer(rdvsVisibles.filter((r) => r.date === iso)).map(bloc)}
            </div>
          </section>
        );
      })}
    </div>
  );

  const rdvsDuJour = rdvsVisibles
    .filter((r) => r.date === dateISO)
    .sort((a, b) => minutesDe(a.heure) - minutesDe(b.heure));

  const bandeJours = (
    <div className="vt-agenda-bande" role="group" aria-label="Jour affiché">
      {semaine.map((iso) => {
        const jour = depuisISO(iso);
        const nombre = rdvs.filter((r) => r.date === iso).length;
        return (
          <button
            key={iso} type="button" className="vt-valeur" aria-pressed={iso === dateISO} onClick={() => setDateISO(iso)}
            aria-label={`${capitaliser(formatDateLongue(iso))}${chargement || erreur ? "" : `, ${nombre} rendez-vous`}`}
          >
            <small>{JOURS_COURTS[jour.getDay()]}</small>
            <b>{jour.getDate()}</b>
            <small className="vt-num">{chargement || nombre === 0 ? "—" : nombre}</small>
          </button>
        );
      })}
    </div>
  );

  const listeJour = rdvsDuJour.length === 0 ? (
    <EtatVide icone={Calendar} titre={`Aucun rendez-vous ${dateISO === aujourdhui ? "aujourd’hui" : "ce jour-là"}`} />
  ) : (
    <ul className="vt-agenda-liste">
      {rdvsDuJour.map((r) => (
        <li key={r.id}>
          <button type="button" data-serie={couleurDe(r.medecinId)} onClick={() => setOuvert(r)}>
            <b className="vt-num">{r.heure.slice(0, 5)}</b>
            <span className="vt-ligne-texte">
              <span className="vt-fort">{nomDe(r.medecinId)}</span>
              <span className="vt-meta vt-bloc">{medecinDe(r.medecinId)?.specialite}</span>
            </span>
            <Statut ton={apparence(r.statut).ton} icone={apparence(r.statut).icone}>{apparence(r.statut).mot}</Statut>
          </button>
        </li>
      ))}
    </ul>
  );

  const enAttente = chargement || chargementMedecins;
  const total = rdvsVisibles.length;

  return (
    <Carte
      titre="Agenda de l’établissement"
      description="Tous les médecins, du lundi au dimanche. Les noms des patients ne sont pas visibles : un rendez-vous appartient au médecin et à son patient."
      action={<p className="vt-fort" aria-live="polite">{enAttente ? "Chargement…" : erreur ? "" : `${total} rendez-vous cette semaine`}</p>}
    >
      <div className="vt-pile">
        <div className="vt-rangee vt-entre">
          <div className="vt-rangee">
            <BoutonIcone libelle="Semaine précédente" icone={ChevronLeft} onClick={() => decaler(-7)} />
            <Bouton onClick={() => setDateISO(aujourdhui)}>Aujourd’hui</Bouton>
            <BoutonIcone libelle="Semaine suivante" icone={ChevronRight} onClick={() => decaler(7)} />
            <p className="vt-fort" aria-live="polite">{formatPlageSemaine(debutSemaine)}</p>
          </div>
          <label className="vt-agenda-aller">
            Aller au
            <input type="date" className="vt-saisie" value={dateISO} onChange={(e) => e.target.value && setDateISO(e.target.value)} />
          </label>
        </div>

        {/* Grand écran : les filtres en clair, qui servent aussi de légende.
            En dessous, deux boutons, pour ne pas empiler dix pastilles. */}
        <div className="vt-large vt-pile-serree">
          {filtres.map((f) => <div key={f.nom} className="vt-rangee" role="group" aria-label={f.nom}>{f.contenu}</div>)}
        </div>
        <div className="vt-pas-large vt-rangee">
          {filtres.map((f) => (
            <Popover
              key={f.nom} libelle={`Filtrer : ${f.nom.toLowerCase()}`}
              declencheur={(props) => (
                <Bouton {...props}>{f.nom} <span className="vt-num">{f.total - f.caches}/{f.total}</span><ChevronDown taille={16} /></Bouton>
              )}
            >
              {() => <div className="vt-agenda-filtres">{f.contenu}</div>}
            </Popover>
          ))}
        </div>

        <div className="vt-pas-md">{bandeJours}</div>

        {erreurMedecins && (
          <Message ton="attente">La liste des médecins n’a pas pu être chargée : leurs noms et leurs couleurs manquent.</Message>
        )}
        {enAttente ? (
          <Attente hauteur={320} />
        ) : erreur ? (
          <EtatErreur titre="L’agenda n’a pas pu être chargé" reessayer={recharger} />
        ) : rdvs.length === 0 ? (
          <EtatVide icone={Calendar} titre="Aucun rendez-vous cette semaine">
            {medecins.length === 0 && !erreurMedecins
              ? "Aucun médecin n’est rattaché : l’agenda se remplira dès qu’un médecin rejoindra l’établissement."
              : undefined}
          </EtatVide>
        ) : (
          <>
            <div className="vt-md">{grille}</div>
            <div className="vt-pas-md">{listeJour}</div>
          </>
        )}
      </div>

      {ouvert && (
        <Fenetre titre={nomDe(ouvert.medecinId)} sousTitre={medecinDe(ouvert.medecinId)?.specialite} onFermer={() => setOuvert(null)}>
          <div className="vt-pile">
            <dl className="vt-fiche">
              <div><dt>Date</dt><dd className="vt-fort">{capitaliser(formatDateLongue(ouvert.date))}</dd></div>
              <div><dt>Heure</dt><dd className="vt-fort">{ouvert.heure.slice(0, 5)}</dd></div>
              <div>
                <dt>Statut</dt>
                <dd><Statut ton={apparence(ouvert.statut).ton} icone={apparence(ouvert.statut).icone}>{apparence(ouvert.statut).mot}</Statut></dd>
              </div>
            </dl>
            <Message>
              L’identité du patient n’est pas visible depuis l’espace établissement : le rendez-vous appartient au médecin
              et à son patient.
            </Message>
          </div>
        </Fenetre>
      )}
    </Carte>
  );
}
