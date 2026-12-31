/*
 * Salle d'attente : ce que l'écran calcule. Ordre de la file, attente, retard,
 * listes du jour. Pur TypeScript, testé par scripts/tests/salle-attente.test.mjs.
 *
 * Les gestes, eux, sont décidés par la base (migration 0114). Les heures sont en
 * UTC, qui est l'heure de Conakry toute l'année : jamais celle de l'appareil.
 */

export type StatutSalle =
  | "en_attente" | "confirme" | "present" | "appele" | "en_consultation" | "honore" | "absent" | "annule" | "parti";

export interface PatientSalle {
  id: string;
  medecin_id: string;
  date: string;
  /** « HH:MM ». Pour un patient sans rendez-vous, son heure d'arrivée. */
  heure: string;
  statut: StatutSalle;
  ticket: string | null;
  arrive_a: string | null;
  appele_a: string | null;
  entre_a: string | null;
  termine_a: string | null;
  nb_appels: number;
  renvoye_fin_a: string | null;
  position_manuelle: number | null;
  heure_initiale: string | null;
  occupe_creneau: boolean;
  sans_rendez_vous: boolean;
  version: number;
  prenom: string;
  nom: string;
  motif: string | null;
  /** Deux statuts finaux, l'un donné pendant une coupure : l'assistante tranche. */
  conflit?: { actuel: StatutSalle; propose: StatutSalle } | null;
}

export type OrdreFile = "rdv" | "arrivee";

export interface MedecinSalle {
  id: string;
  nom: string;
  salle_id: string;
  cabinet: number | null;
  ordre: OrdreFile;
  /** Faux : ses patients n'apparaissent pas sur la TV. */
  utilise_tv?: boolean;
  absent: boolean;
  retour: string | null;
  droits: { statuts: boolean; deplacer: boolean; ajouter: boolean; transferer: boolean; tv: boolean };
}

export interface Seuils {
  retard_min: number;
  attente_surveiller_min: number;
  attente_longue_min: number;
}

export interface Journee {
  maintenant: string;
  date: string;
  salles: (Seuils & { id: string; nom: string; tv_numero_seul?: boolean; langues?: string[] })[];
  medecins: MedecinSalle[];
  rdvs: PatientSalle[];
}

const MINUTE = 60_000;

/** Heure prévue, en millisecondes. */
export const heurePrevue = (p: Pick<PatientSalle, "date" | "heure">): number => Date.parse(`${p.date}T${p.heure}:00Z`);
/** Minutes entières écoulées, jamais négatives. */
export const minutesDepuis = (debut: string | number, maintenant: number): number =>
  Math.max(0, Math.floor((maintenant - (typeof debut === "number" ? debut : Date.parse(debut))) / MINUTE));
/** « 10:55 », à l'heure de Conakry quel que soit le réglage de l'appareil. */
export const heureDe = (instant: string | number): string => new Date(instant).toISOString().slice(11, 16);
/** « 47 min », « 1 h 05 ». */
export const duree = (minutes: number): string =>
  minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${`${minutes % 60}`.padStart(2, "0")}`;
/** « 1er appel », « 2e appel ». */
export const rangAppel = (n: number): string => (n <= 1 ? "1er appel" : `${n}e appel`);
export const nomComplet = (p: Pick<PatientSalle, "prenom" | "nom">): string => `${p.prenom} ${p.nom}`.trim() || "Patient";

/* ---- Ordre de la file ------------------------------------------------------ */

type Cle = [groupe: number, instant: number];

/*
 * 0 : à son tour. Par heure de rendez-vous ; en retard de 15 min ou plus, par
 *     heure d'arrivée. Ou tous par arrivée, si l'assistante l'a choisi.
 * 1 : sans rendez-vous, par heure d'arrivée.
 * 2 : n'a pas répondu à l'appel, dans l'ordre des renvois.
 */
function cle(p: PatientSalle, ordre: OrdreFile, retardMin: number): Cle {
  const arrivee = p.arrive_a ? Date.parse(p.arrive_a) : heurePrevue(p);
  if (p.renvoye_fin_a) return [2, Date.parse(p.renvoye_fin_a)];
  if (p.sans_rendez_vous) return [1, arrivee];
  if (ordre === "arrivee") return [0, arrivee];
  const prevue = heurePrevue(p);
  return [0, arrivee - prevue >= retardMin * MINUTE ? arrivee : prevue];
}

/** Les patients présents, dans l'ordre où les appeler. Celui qui est appelé n'y est plus. */
export function ordonnerFile(patients: PatientSalle[], ordre: OrdreFile, retardMin: number): PatientSalle[] {
  return patients
    .filter((p) => p.statut === "present")
    .map((p) => ({ p, c: cle(p, ordre, retardMin) }))
    .sort((a, b) =>
      a.c[0] - b.c[0] || a.c[1] - b.c[1]
      // À heure égale, celui qui occupe le créneau passe avant celui qu'on y a ajouté.
      || Number(b.p.occupe_creneau) - Number(a.p.occupe_creneau)
      || (a.p.arrive_a ?? "").localeCompare(b.p.arrive_a ?? "") || a.p.id.localeCompare(b.p.id))
    .map(({ p }) => p);
}

/* ---- Attente et retard ------------------------------------------------------- */

export type NiveauAttente = "normale" | "surveiller" | "longue";

export function niveauAttente(minutes: number, s: Seuils): NiveauAttente {
  return minutes >= s.attente_longue_min ? "longue" : minutes >= s.attente_surveiller_min ? "surveiller" : "normale";
}

/** Retard du patient à son arrivée, en minutes ; 0 s'il était à l'heure ou sans rendez-vous. */
export const retardArrivee = (p: PatientSalle): number =>
  p.sans_rendez_vous || !p.arrive_a ? 0 : minutesDepuis(heurePrevue(p), Date.parse(p.arrive_a));

/**
 * Retard du cabinet, lu sur le prochain patient à recevoir : depuis son heure de
 * rendez-vous ou son arrivée, la plus tardive des deux.
 */
export function retardCabinet(prochain: PatientSalle | undefined, maintenant: number): number {
  if (!prochain?.arrive_a || prochain.sans_rendez_vous) return 0;
  return minutesDepuis(Math.max(heurePrevue(prochain), Date.parse(prochain.arrive_a)), maintenant);
}

/* ---- Listes du jour ------------------------------------------------------------ */

/** Pas encore arrivé, et l'heure est dépassée du délai réglé. Déduit, jamais stocké. */
export const aQualifier = (p: PatientSalle, maintenant: number, retardMin: number): boolean =>
  (p.statut === "confirme" || p.statut === "en_attente") && maintenant - heurePrevue(p) >= retardMin * MINUTE;

const TERMINES: StatutSalle[] = ["honore", "absent", "annule", "parti"];

export function listesDuJour(patients: PatientSalle[], maintenant: number, retardDe: (medecin: string) => number) {
  const pasArrives = patients
    .filter((p) => p.statut === "confirme" || p.statut === "en_attente")
    .sort((a, b) => a.heure.localeCompare(b.heure) || a.id.localeCompare(b.id));
  const enRetard = (p: PatientSalle) => aQualifier(p, maintenant, retardDe(p.medecin_id));
  return {
    qualifier: pasArrives.filter(enRetard),
    attendus: pasArrives.filter((p) => !enRetard(p)),
    termines: patients.filter((p) => TERMINES.includes(p.statut)).sort((a, b) => b.heure.localeCompare(a.heure) || a.id.localeCompare(b.id)),
  };
}

export interface EtatMedecin {
  medecin: MedecinSalle;
  seuils: Seuils;
  appel: PatientSalle | undefined;
  consultation: PatientSalle | undefined;
  file: PatientSalle[];
  /** Présents pas encore entrés, l'appelé compris. */
  enAttente: number;
}

export function etatsMedecins(j: Journee): EtatMedecin[] {
  return j.medecins.map((medecin) => {
    const seuils = j.salles.find((s) => s.id === medecin.salle_id) ?? { retard_min: 15, attente_surveiller_min: 20, attente_longue_min: 40 };
    const siens = j.rdvs.filter((p) => p.medecin_id === medecin.id);
    const appel = siens.find((p) => p.statut === "appele");
    const file = ordonnerFile(siens, medecin.ordre, seuils.retard_min);
    return {
      medecin, seuils, appel, file, consultation: siens.find((p) => p.statut === "en_consultation"),
      enAttente: file.length + (appel ? 1 : 0),
    };
  });
}

/** Remplace les lignes que le serveur vient de rendre, sans perdre le nom ni le motif. */
export function fusionner(j: Journee, lignes: (Partial<PatientSalle> & { id: string })[]): Journee {
  const parId = new Map(lignes.map((l) => [l.id, l]));
  return { ...j, rdvs: j.rdvs.map((p) => (parId.has(p.id) ? { ...p, ...parId.get(p.id) } : p)) };
}
