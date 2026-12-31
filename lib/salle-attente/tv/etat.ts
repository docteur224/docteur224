/*
 * Ce que la TV reçoit, et rien d'autre. Le tri se fait ICI, dans la page de
 * l'accueil, avant l'envoi : ni nom complet, ni motif, ni spécialité, ni heure
 * de rendez-vous, ni identifiant ne partent vers l'écran de la salle.
 */
import { etatsMedecins, heureDe, type Journee, type PatientSalle } from "../regles.ts";

export const LANGUES = ["fr", "sus", "ff", "man"] as const;
export type Langue = (typeof LANGUES)[number];

export interface AppelTv {
  /** Change à chaque appel et à chaque rappel : une annonce par clé. */
  cle: string;
  ticket: string | null;
  /** « Mariama C. », ou null si l'établissement n'affiche que le numéro. */
  nom: string | null;
  cabinet: number | null;
  medecin: string;
  /** Heure de l'appel. */
  heure: string;
  /** Premier appel : 1. */
  rang: number;
  /** Secondes depuis l'appel, au moment de l'envoi. */
  age: number;
}

export interface EtatTv {
  date: string;
  /** Du plus récent au plus ancien. L'écran en montre trois. */
  appels: AppelTv[];
  /** Quatre au plus, en commençant par le premier de chaque file. */
  suite: { ticket: string | null; nom: string | null; cabinet: number | null; medecin: string }[];
  /** Médecins absents. */
  absents: string[];
  langues: Langue[];
}

const mots = (texte: string) => texte.trim().split(/\s+/).filter(Boolean);

/** Prénom et initiale du nom. Un nom glissé dans la case du prénom est retiré. */
export function nomPourLaTv(p: Pick<PatientSalle, "prenom" | "nom">): string | null {
  const famille = mots(p.nom);
  const interdits = new Set(famille.map((m) => m.toLocaleLowerCase("fr")));
  const prenom = mots(p.prenom).filter((m) => !interdits.has(m.toLocaleLowerCase("fr"))).join(" ");
  // Sans prénom, tout ce qu'on connaît est le nom de famille : le ticket suffit.
  if (!prenom) return null;
  return famille.length ? `${prenom} ${famille[0].charAt(0).toLocaleUpperCase("fr")}.` : mots(prenom)[0];
}

/** En millisecondes : la base et l'appareil n'écrivent pas une même heure de la même façon. */
export const cleAppel = (p: Pick<PatientSalle, "ticket" | "appele_a" | "nb_appels">, medecin: string): string =>
  `${p.ticket ?? medecin}|${p.appele_a ? Date.parse(p.appele_a) : 0}|${p.nb_appels}`;

/** Les médecins qui utilisent cette TV, et que ce compte a le droit d'y montrer. */
export const medecinsSurTv = (j: Journee, salle: string) =>
  j.medecins.filter((m) => m.salle_id === salle && m.droits.tv && m.utilise_tv !== false);

/** L'écran complet, ou null si ce compte n'a rien à montrer pour cette salle. */
export function etatTv(j: Journee, salle: string, maintenant: number): EtatTv | null {
  const reglages = j.salles.find((s) => s.id === salle);
  const montres = new Set(medecinsSurTv(j, salle).map((m) => m.id));
  if (!reglages || montres.size === 0) return null;
  const etats = etatsMedecins(j).filter((e) => montres.has(e.medecin.id));
  const nom = (p: PatientSalle) => (reglages.tv_numero_seul ? null : nomPourLaTv(p));

  const appels = etats.flatMap(({ medecin, appel }): AppelTv[] => (appel?.appele_a ? [{
    cle: cleAppel(appel, medecin.nom),
    ticket: appel.ticket, nom: nom(appel), cabinet: medecin.cabinet, medecin: medecin.nom,
    heure: heureDe(appel.appele_a), rang: Math.max(appel.nb_appels, 1),
    age: Math.max(0, Math.round((maintenant - Date.parse(appel.appele_a)) / 1000)),
  }] : [])).sort((a, b) => a.age - b.age || a.cle.localeCompare(b.cle));

  // Le premier de chaque file, puis le deuxième… Au même rang, qui attend depuis le plus longtemps.
  const suite = etats.filter((e) => !e.medecin.absent)
    .flatMap(({ medecin, file }) => file.slice(0, 4).map((p, rang) => ({ medecin, p, rang })))
    .sort((a, b) => a.rang - b.rang || (a.p.arrive_a ?? "").localeCompare(b.p.arrive_a ?? "") || a.p.id.localeCompare(b.p.id))
    .slice(0, 4)
    .map(({ medecin, p }) => ({ ticket: p.ticket, nom: nom(p), cabinet: medecin.cabinet, medecin: medecin.nom }))
    .filter((x) => x.ticket || x.nom);

  const choisies = LANGUES.filter((l) => reglages.langues?.includes(l));
  return {
    date: j.date, appels, suite, absents: etats.filter((e) => e.medecin.absent).map((e) => e.medecin.nom),
    langues: choisies.length ? choisies : ["fr"],
  };
}
